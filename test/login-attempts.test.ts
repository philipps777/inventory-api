import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import {
  createDbWithAdmin,
  expectError,
  login,
  me,
  PASSWORD,
  sessionCookie,
} from "./support/auth.js";

const START = new Date("2026-12-26T09:00:00.000Z").getTime();
const MINUTE_MS = 60 * 1000;

let db: Db;
let app: Express;

beforeEach(async () => {
  db = await createDbWithAdmin();
  app = createApp({ db });
  vi.useFakeTimers({ toFake: ["Date"], now: START });
});

afterEach(() => {
  vi.useRealTimers();
  db.$client.close();
});

async function failLogins(times: number, username = "olena") {
  for (let i = 0; i < times; i++) {
    const res = await login(app, { username, password: "wrong" });
    expectError(res, 401, "invalid_credentials");
  }
}

// Every password check is slow on purpose, and these tests need many of them.
describe("login attempt limit", { timeout: 30_000 }, () => {
  it("blocks a username after 5 failed logins, even with the right password", async () => {
    await failLogins(5);
    vi.setSystemTime(START + 5 * MINUTE_MS);

    const res = await login(app);

    expectError(res, 429, "too_many_attempts");
    expect(res.get("Retry-After")).toBe("600");
    expect(res.get("Set-Cookie")).toBeUndefined();
  });

  it("allows logging in again 15 minutes after the first failure", async () => {
    await failLogins(1);
    vi.setSystemTime(START + 10 * MINUTE_MS);
    await failLogins(4);

    // An attempt during the block does not extend it.
    vi.setSystemTime(START + 15 * MINUTE_MS - 1);
    const blocked = await login(app);
    expectError(blocked, 429, "too_many_attempts");
    expect(blocked.get("Retry-After")).toBe("1");

    vi.setSystemTime(START + 15 * MINUTE_MS);
    expect((await login(app)).status).toBe(200);
  });

  it("starts a new count when the window ends", async () => {
    await failLogins(4);

    vi.setSystemTime(START + 15 * MINUTE_MS);
    await failLogins(5);

    expectError(await login(app), 429, "too_many_attempts");
  });

  it("clears the count after a successful login", async () => {
    await failLogins(4);
    expect((await login(app)).status).toBe(200);

    await failLogins(4);
    expect((await login(app)).status).toBe(200);
  });

  it("blocks an unknown username in the same way", async () => {
    await failLogins(5, "olena");
    await failLogins(5, "nobody");

    const known = await login(app);
    const unknown = await login(app, {
      username: "nobody",
      password: PASSWORD,
    });

    expectError(unknown, 429, "too_many_attempts");
    expect(unknown.body).toEqual(known.body);
    expect(unknown.get("Retry-After")).toBe(known.get("Retry-After"));
  });

  it("counts a username in any letter case together", async () => {
    await failLogins(3, "olena");
    await failLogins(2, "OLENA");

    const res = await login(app, { username: "Olena", password: PASSWORD });

    expectError(res, 429, "too_many_attempts");
  });

  it("does not block other usernames", async () => {
    await failLogins(5, "nobody");

    expect((await login(app)).status).toBe(200);
  });

  it("checks at most 5 passwords when requests arrive in parallel", async () => {
    const responses = await Promise.all(
      Array.from({ length: 12 }, () =>
        login(app, { username: "olena", password: "wrong" }),
      ),
    );

    const statuses = responses.map((res) => res.status);
    expect(statuses.filter((status) => status === 401)).toHaveLength(5);
    expect(statuses.filter((status) => status === 429)).toHaveLength(7);
  });

  it("keeps an employee's existing sessions when their username is blocked", async () => {
    const cookie = sessionCookie(await login(app));

    await failLogins(5);

    expectError(await login(app), 429, "too_many_attempts");
    expect((await me(app, cookie)).status).toBe(200);
  });
});
