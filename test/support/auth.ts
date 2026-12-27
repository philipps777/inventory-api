import type { Express } from "express";
import request, { type Response } from "supertest";
import { expect } from "vitest";
import { createDb, type Db } from "../../src/db/client.js";
import { runMigrations } from "../../src/db/migrate.js";
import { employees } from "../../src/db/schema.js";
import { seedAdmin } from "../../src/employees/seed-admin.js";

export const PASSWORD = "correct horse battery";
export const NEW_PASSWORD = "a brand new password";

/** The seeded admin as the API returns it. */
export const ADMIN = {
  id: 1,
  username: "olena",
  name: "Olena K.",
  role: "admin",
  active: true,
  createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
};

let seededAdmin: Promise<typeof employees.$inferSelect> | undefined;

async function seedOnce() {
  const db = createDb(":memory:");
  await seedAdmin(db, {
    ADMIN_USERNAME: "Olena",
    ADMIN_PASSWORD: PASSWORD,
    ADMIN_NAME: "Olena K.",
  });
  const admin = db.select().from(employees).get()!;
  db.$client.close();
  return admin;
}

/**
 * A fresh, migrated database with one seeded admin. Password hashing is slow
 * on purpose, so the seeding runs once per test file and its row is reused.
 */
export async function createDbWithAdmin(): Promise<Db> {
  const admin = await (seededAdmin ??= seedOnce());
  const db = createDb(":memory:");
  runMigrations(db);
  db.insert(employees).values(admin).run();
  return db;
}

export function login(
  app: Express,
  credentials: object = { username: "olena", password: PASSWORD },
) {
  return request(app).post("/auth/login").send(credentials);
}

/** Logs in from a browser that already has a session cookie. */
export function loginAgain(app: Express, cookie: string, credentials?: object) {
  return login(app, credentials).set("Cookie", cookie);
}

export function me(app: Express, cookie: string) {
  return request(app).get("/auth/me").set("Cookie", cookie);
}

export function logout(app: Express, cookie: string) {
  return request(app).post("/auth/logout").set("Cookie", cookie);
}

export const STOREKEEPER_INPUT = {
  username: "taras",
  name: "Taras S.",
  role: "storekeeper",
  password: "taras has a password",
};

export function createEmployee(app: Express, cookie: string, body: object) {
  return request(app).post("/employees").set("Cookie", cookie).send(body);
}

export function listEmployees(app: Express, cookie: string) {
  return request(app).get("/employees").set("Cookie", cookie);
}

export function deactivateEmployee(
  app: Express,
  cookie: string,
  id: number | string,
) {
  return request(app).post(`/employees/${id}/deactivate`).set("Cookie", cookie);
}

export function reactivateEmployee(
  app: Express,
  cookie: string,
  id: number | string,
) {
  return request(app).post(`/employees/${id}/reactivate`).set("Cookie", cookie);
}

export function resetPassword(
  app: Express,
  cookie: string,
  id: number | string,
  body: object = { password: NEW_PASSWORD },
) {
  return request(app)
    .put(`/employees/${id}/password`)
    .set("Cookie", cookie)
    .send(body);
}

/**
 * Ids that belong to no record. "1e0" and "0x1" would be the id 1 if parsed
 * loosely.
 */
export const UNKNOWN_IDS = ["999", "0", "-1", "1.5", "abc", "1e0", "0x1"];

export function setCookie(res: Response): string {
  const cookies = res.get("Set-Cookie") ?? [];
  expect(cookies).toHaveLength(1);
  return cookies[0]!;
}

/** The `name=value` part of the session cookie, as a browser sends it back. */
export function sessionCookie(res: Response): string {
  return setCookie(res).split(";")[0]!;
}

export function expectError(res: Response, status: number, code: string) {
  expect(res.status).toBe(status);
  expect(res.body).toEqual({ error: { code, message: expect.any(String) } });
}
