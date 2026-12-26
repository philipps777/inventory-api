import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import { sessions } from "../src/db/schema.js";
import {
  ADMIN,
  createDbWithAdmin,
  expectError,
  login,
  loginAgain,
  logout,
  me,
  sessionCookie,
  setCookie,
} from "./support/auth.js";

const DAY_MS = 24 * 60 * 60 * 1000;

let db: Db;
let app: Express;

beforeEach(async () => {
  db = await createDbWithAdmin();
  app = createApp({ db });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  if (db.$client.open) db.$client.close();
});

describe("GET /auth/me", () => {
  it("returns the current employee", async () => {
    const res = await me(app, sessionCookie(await login(app)));

    expect(res.status).toBe(200);
    expect(res.body).toEqual(ADMIN);
  });

  it("finds the session among other cookies", async () => {
    const cookie = sessionCookie(await login(app));

    expect((await me(app, `theme=dark; ${cookie}; lang=uk`)).status).toBe(200);
  });

  it("keeps an employee logged in on several devices", async () => {
    const phone = sessionCookie(await login(app));
    const laptop = sessionCookie(await login(app));

    expect(phone).not.toBe(laptop);
    expect((await me(app, phone)).status).toBe(200);
    expect((await me(app, laptop)).status).toBe(200);
  });

  it("ends the session 7 days after login, regardless of activity", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const loggedInAt = Date.now();
    const cookie = sessionCookie(await login(app));

    vi.setSystemTime(loggedInAt + 6 * DAY_MS);
    const active = await me(app, cookie);
    expect(active.status).toBe(200);
    expect(active.get("Set-Cookie")).toBeUndefined();

    vi.setSystemTime(loggedInAt + 7 * DAY_MS - 1000);
    expect((await me(app, cookie)).status).toBe(200);

    vi.setSystemTime(loggedInAt + 7 * DAY_MS);
    expectError(await me(app, cookie), 401, "unauthenticated");
  });
});

describe("POST /auth/logout", () => {
  it("ends the current session and clears the cookie", async () => {
    const cookie = sessionCookie(await login(app));

    const res = await logout(app, cookie);

    expect(res.status).toBe(204);
    const attributes = setCookie(res).split("; ");
    expect(attributes).toEqual(
      expect.arrayContaining([
        "session=",
        "Path=/",
        "Expires=Thu, 01 Jan 1970 00:00:00 GMT",
      ]),
    );
    expectError(await me(app, cookie), 401, "unauthenticated");
  });

  it.each([true, false])(
    "clears the cookie with the Secure setting it was set with (%s)",
    async (cookieSecure) => {
      app = createApp({ db, cookieSecure });
      const cookie = sessionCookie(await login(app));

      const cleared = setCookie(await logout(app, cookie)).split("; ");

      expect(cleared.includes("Secure")).toBe(cookieSecure);
    },
  );

  it("keeps the employee's other sessions", async () => {
    const phone = sessionCookie(await login(app));
    const laptop = sessionCookie(await login(app));

    await logout(app, phone);

    expectError(await me(app, phone), 401, "unauthenticated");
    expect((await me(app, laptop)).status).toBe(200);
  });

  it("refuses a request without a valid session", async () => {
    const cookie = sessionCookie(await login(app));
    await logout(app, cookie);

    expectError(
      await request(app).post("/auth/logout"),
      401,
      "unauthenticated",
    );
    expectError(await logout(app, cookie), 401, "unauthenticated");
  });
});

describe("logging in again", () => {
  it("replaces the session the browser presents, and no other", async () => {
    const otherDevice = sessionCookie(await login(app));
    const old = sessionCookie(await login(app));

    const current = sessionCookie(await loginAgain(app, old));

    expectError(await me(app, old), 401, "unauthenticated");
    expect((await me(app, current)).status).toBe(200);
    expect((await me(app, otherDevice)).status).toBe(200);
  });

  it("keeps the presented session when the login fails", async () => {
    const cookie = sessionCookie(await login(app));

    const res = await loginAgain(app, cookie, {
      username: "olena",
      password: "wrong",
    });

    expectError(res, 401, "invalid_credentials");
    expect(res.get("Set-Cookie")).toBeUndefined();
    expect((await me(app, cookie)).status).toBe(200);
  });

  it("deletes all expired sessions from the database", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const start = Date.now();
    await login(app);
    await login(app);
    vi.setSystemTime(start + DAY_MS);
    const unexpired = sessionCookie(await login(app));

    vi.setSystemTime(start + 7 * DAY_MS);
    await login(app);

    // Expired sessions are refused either way, so only the table shows this.
    expect(db.select().from(sessions).all()).toHaveLength(2);
    expect((await me(app, unexpired)).status).toBe(200);
  });
});

describe("access control", () => {
  it.each(["/auth/me", "/no-such-route"])(
    "refuses %s without a valid session",
    async (path) => {
      expectError(await request(app).get(path), 401, "unauthenticated");
      expectError(
        await request(app).get(path).set("Cookie", "session=forged"),
        401,
        "unauthenticated",
      );
    },
  );

  it("checks the session before the body", async () => {
    const res = await request(app)
      .post("/no-such-route")
      .type("json")
      .send("{");

    expectError(res, 401, "unauthenticated");
  });

  it("returns 404 for an unknown route with a session", async () => {
    const cookie = sessionCookie(await login(app));

    const res = await request(app).get("/no-such-route").set("Cookie", cookie);

    expectError(res, 404, "not_found");
  });
});

describe("unexpected failures", () => {
  it("returns 500 without internal details", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const cookie = sessionCookie(await login(app));
    db.$client.close();

    const res = await me(app, cookie);

    expectError(res, 500, "internal_error");
    expect(res.text).not.toMatch(/database|sqlite|select/i);
  });
});
