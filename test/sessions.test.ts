import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import {
  ADMIN,
  createDbWithAdmin,
  expectError,
  login,
  me,
  sessionCookie,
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
