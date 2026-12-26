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
  createEmployee,
  expectError,
  listEmployees,
  login,
  me,
  sessionCookie,
  STOREKEEPER_INPUT,
} from "./support/auth.js";

let db: Db;
let app: Express;
let admin: string;

beforeEach(async () => {
  db = await createDbWithAdmin();
  app = createApp({ db });
  admin = sessionCookie(await login(app));
});

afterEach(() => {
  db.$client.close();
});

describe("POST /employees", () => {
  it.each(["storekeeper", "admin"])(
    "creates an employee with the role %s, who can log in",
    async (role) => {
      const { username, name, password } = STOREKEEPER_INPUT;

      const res = await createEmployee(app, admin, {
        username,
        name,
        role,
        password,
      });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: 2,
        username: "taras",
        name: "Taras S.",
        role,
        active: true,
        createdAt: ADMIN.createdAt,
      });
      const loggedIn = await login(app, { username, password });
      expect(loggedIn.status).toBe(200);
      expect(loggedIn.body).toEqual(res.body);
    },
  );

  it("stores the username in lowercase and the name trimmed", async () => {
    const res = await createEmployee(app, admin, {
      ...STOREKEEPER_INPUT,
      username: "Taras.S_1-A",
      name: "  Taras S. ",
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      username: "taras.s_1-a",
      name: "Taras S.",
    });
  });

  it("keeps the password exactly as given", async () => {
    const password = "  Spaces Around  ";
    await createEmployee(app, admin, { ...STOREKEEPER_INPUT, password });

    const exact = await login(app, { username: "taras", password });
    const trimmed = await login(app, {
      username: "taras",
      password: password.trim(),
    });

    expect(exact.status).toBe(200);
    expectError(trimmed, 401, "invalid_credentials");
  });

  it.each([
    ["shortest", 3, 1, 12],
    ["longest", 32, 100, 128],
  ])(
    "accepts the %s allowed values",
    async (_name, username, name, password) => {
      const res = await createEmployee(app, admin, {
        username: "u".repeat(username),
        name: "n".repeat(name),
        role: "storekeeper",
        password: "p".repeat(password),
      });

      expect(res.status).toBe(201);
    },
  );

  it.each([
    ["a missing username", { username: undefined }],
    ["a username that is too short", { username: "ab" }],
    ["a username that is too long", { username: "a".repeat(33) }],
    ["a username with other characters", { username: "taras s" }],
    ["a missing name", { name: undefined }],
    ["a blank name", { name: "   " }],
    ["a name that is too long", { name: "n".repeat(101) }],
    ["a missing role", { role: undefined }],
    ["an unknown role", { role: "owner" }],
    ["a missing password", { password: undefined }],
    ["a password that is too short", { password: "p".repeat(11) }],
    ["a password that is too long", { password: "p".repeat(129) }],
  ])("rejects %s", async (_name, invalid) => {
    const res = await createEmployee(app, admin, {
      ...STOREKEEPER_INPUT,
      ...invalid,
    });

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain(Object.keys(invalid)[0]);
  });

  it("rejects a missing or malformed body", async () => {
    const post = () =>
      request(app).post("/employees").set("Cookie", admin).type("json");

    expectError(await post(), 400, "validation_error");
    expectError(await post().send("{"), 400, "validation_error");
  });

  it("refuses a username that is taken, in any letter case", async () => {
    await createEmployee(app, admin, STOREKEEPER_INPUT);

    for (const username of ["taras", "TARAS", "Olena"]) {
      const res = await createEmployee(app, admin, {
        ...STOREKEEPER_INPUT,
        username,
      });
      expectError(res, 409, "username_taken");
    }
  });

  it("creates only one employee when requests compete for a username", async () => {
    const responses = await Promise.all([
      createEmployee(app, admin, STOREKEEPER_INPUT),
      createEmployee(app, admin, STOREKEEPER_INPUT),
    ]);

    expect(responses.map((res) => res.status).sort()).toEqual([201, 409]);
  });
});

describe("GET /employees", () => {
  it("lists all employees by id, including deactivated ones", async () => {
    const zoe = await createEmployee(app, admin, {
      ...STOREKEEPER_INPUT,
      username: "zoe",
    });
    const bohdan = await createEmployee(app, admin, {
      ...STOREKEEPER_INPUT,
      username: "bohdan",
    });
    db.update(employees)
      .set({ active: false })
      .where(eq(employees.username, "zoe"))
      .run();

    const res = await listEmployees(app, admin);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      ADMIN,
      { ...zoe.body, active: false },
      bohdan.body,
    ]);
  });
});

describe("access control", () => {
  it("refuses a storekeeper, who can still use other endpoints", async () => {
    const created = await createEmployee(app, admin, STOREKEEPER_INPUT);
    const storekeeper = sessionCookie(await login(app, STOREKEEPER_INPUT));

    const create = await createEmployee(app, storekeeper, {
      ...STOREKEEPER_INPUT,
      username: "accomplice",
    });
    expectError(create, 403, "forbidden");
    // The role is checked before the body.
    expectError(await createEmployee(app, storekeeper, {}), 403, "forbidden");
    expectError(await listEmployees(app, storekeeper), 403, "forbidden");

    const own = await me(app, storekeeper);
    expect(own.status).toBe(200);
    expect(own.body).toEqual(created.body);
    expect((await listEmployees(app, admin)).body).toHaveLength(2);
  });

  it("refuses a request without a session", async () => {
    expectError(
      await request(app).post("/employees").send(STOREKEEPER_INPUT),
      401,
      "unauthenticated",
    );
    expectError(await request(app).get("/employees"), 401, "unauthenticated");
  });
});
