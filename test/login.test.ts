import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import { employees } from "../src/db/schema.js";
import {
  ADMIN,
  createDbWithAdmin,
  expectError,
  login,
  PASSWORD,
  sessionCookie,
  setCookie,
} from "./support/auth.js";

let db: Db;
let app: Express;

beforeEach(async () => {
  db = await createDbWithAdmin();
  app = createApp({ db });
});

afterEach(() => {
  if (db.$client.open) db.$client.close();
});

describe("POST /auth/login", () => {
  it("logs in the seeded admin and returns the employee", async () => {
    const res = await login(app);

    expect(res.status).toBe(200);
    expect(res.body).toEqual(ADMIN);
  });

  it("accepts the username in any letter case", async () => {
    const res = await login(app, { username: "OLENA", password: PASSWORD });

    expect(res.status).toBe(200);
    expect(res.body.username).toBe("olena");
  });

  it("sets a secure session cookie that lasts 7 days", async () => {
    const attributes = setCookie(await login(app)).split("; ");

    // 256 bits need at least 43 characters in base64url.
    expect(attributes[0]).toMatch(/^session=[\w-]{43,}$/);
    expect(attributes).toEqual(
      expect.arrayContaining([
        "Max-Age=604800",
        "Path=/",
        "HttpOnly",
        "Secure",
        "SameSite=Lax",
      ]),
    );
  });

  it("omits Secure from the cookie when it is turned off", async () => {
    app = createApp({ db, cookieSecure: false });

    const cookie = setCookie(await login(app));

    expect(cookie).toContain("HttpOnly");
    expect(cookie).not.toMatch(/secure/i);
  });

  it("gives the same error for an unknown username, a wrong password and a deactivated employee", async () => {
    const unknown = await login(app, {
      username: "nobody",
      password: PASSWORD,
    });
    const wrong = await login(app, { username: "olena", password: "wrong" });
    db.update(employees)
      .set({ active: false })
      .where(eq(employees.username, "olena"))
      .run();
    const deactivated = await login(app);

    for (const res of [unknown, wrong, deactivated]) {
      expectError(res, 401, "invalid_credentials");
      expect(res.body).toEqual(wrong.body);
      expect(res.get("Set-Cookie")).toBeUndefined();
    }
  });

  it("spends as long on an unknown username as on a wrong password", async () => {
    const time = async (username: string) => {
      const start = performance.now();
      await login(app, { username, password: "wrong" });
      return performance.now() - start;
    };
    // The faster of two, so that a warm-up or load spike does not count.
    const wrongPassword = Math.min(await time("olena"), await time("olena"));
    const unknownUsername = await time("nobody");

    // Without a password verification it would be a tiny fraction of this.
    expect(unknownUsername).toBeGreaterThan(wrongPassword / 4);
  });

  it.each([
    ["a missing password", { username: "olena" }],
    ["an empty username", { username: "", password: PASSWORD }],
    ["an empty password", { username: "olena", password: "" }],
    ["a non-string username", { username: 1, password: PASSWORD }],
    ["an array", []],
  ])("rejects %s", async (_name, body) => {
    expectError(await login(app, body), 400, "validation_error");
  });

  it("rejects a missing or malformed body", async () => {
    const post = () => request(app).post("/auth/login");

    expectError(await post(), 400, "validation_error");
    expectError(
      await post().type("json").send('{"username":'),
      400,
      "validation_error",
    );
  });

  it("rejects a body that cannot be decompressed", async () => {
    const res = await request(app)
      .post("/auth/login")
      .type("json")
      .set("Content-Encoding", "gzip")
      .send("not gzip");

    expectError(res, 400, "validation_error");
  });

  it("stores only hashes of the password and the session token", async () => {
    const token = sessionCookie(await login(app)).replace("session=", "");

    const stored = db.$client.serialize().toString("latin1");

    expect(stored).not.toContain(PASSWORD);
    expect(stored).not.toContain(token);
    expect(stored).toContain(createHash("sha256").update(token).digest("hex"));
    expect(stored).toMatch(/scrypt\$/);
  });
});
