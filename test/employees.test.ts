import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { setTimeout } from "node:timers/promises";
import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import { verifyPassword } from "../src/auth/password.js";
import type { Db } from "../src/db/client.js";
import {
  ADMIN,
  createDbWithAdmin,
  createEmployee,
  deactivateEmployee,
  expectError,
  listEmployees,
  login,
  me,
  NEW_PASSWORD,
  reactivateEmployee,
  resetPassword,
  sessionCookie,
  STOREKEEPER_INPUT,
} from "./support/auth.js";

// "1e0" and "0x1" would be the admin's id if parsed loosely.
const UNKNOWN_IDS = ["999", "0", "-1", "1.5", "abc", "1e0", "0x1"];

// Keeps the real implementation, but lets a test delay a password check.
vi.mock("../src/auth/password.js", { spy: true });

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
    await deactivateEmployee(app, admin, zoe.body.id);

    const res = await listEmployees(app, admin);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([
      ADMIN,
      { ...zoe.body, active: false },
      bohdan.body,
    ]);
  });
});

describe("POST /employees/:id/deactivate", () => {
  it("ends all of the employee's sessions and no others", async () => {
    const { id } = (await createEmployee(app, admin, STOREKEEPER_INPUT)).body;
    const phone = sessionCookie(await login(app, STOREKEEPER_INPUT));
    const laptop = sessionCookie(await login(app, STOREKEEPER_INPUT));

    const res = await deactivateEmployee(app, admin, id);

    expect(res.status).toBe(204);
    expectError(await me(app, phone), 401, "unauthenticated");
    expectError(await me(app, laptop), 401, "unauthenticated");
    expect((await me(app, admin)).status).toBe(200);
  });

  it("keeps the employee in the list and their username taken", async () => {
    const created = await createEmployee(app, admin, STOREKEEPER_INPUT);

    await deactivateEmployee(app, admin, created.body.id);

    expect((await listEmployees(app, admin)).body).toEqual([
      ADMIN,
      { ...created.body, active: false },
    ]);
    expectError(
      await createEmployee(app, admin, STOREKEEPER_INPUT),
      409,
      "username_taken",
    );
  });

  it("refuses the employee's login like a wrong password", async () => {
    const { id } = (await createEmployee(app, admin, STOREKEEPER_INPUT)).body;
    const { username } = STOREKEEPER_INPUT;
    const wrong = await login(app, { username, password: "wrong" });

    await deactivateEmployee(app, admin, id);

    const res = await login(app, STOREKEEPER_INPUT);
    expectError(res, 401, "invalid_credentials");
    expect(res.body).toEqual(wrong.body);
    expect(res.get("Set-Cookie")).toBeUndefined();
  });

  it("refuses a login that is being verified during the deactivation", async () => {
    const { id } = (await createEmployee(app, admin, STOREKEEPER_INPUT)).body;
    const finished: string[] = [];
    const pendingLogin = login(app, STOREKEEPER_INPUT).then((res) => {
      finished.push("login");
      return res;
    });
    // Long enough for the login to start verifying the password, and much
    // shorter than the verification itself.
    await setTimeout(30);

    const res = await deactivateEmployee(app, admin, id);
    finished.push("deactivation");

    expect(res.status).toBe(204);
    const loggedIn = await pendingLogin;
    expect(finished).toEqual(["deactivation", "login"]);
    expectError(loggedIn, 401, "invalid_credentials");
    expect(loggedIn.get("Set-Cookie")).toBeUndefined();
  });

  it("changes nothing when repeated", async () => {
    const { id } = (await createEmployee(app, admin, STOREKEEPER_INPUT)).body;
    await deactivateEmployee(app, admin, id);

    expect((await deactivateEmployee(app, admin, id)).status).toBe(204);

    expect((await listEmployees(app, admin)).body[1].active).toBe(false);
  });

  it("refuses an admin who deactivates themselves, and keeps them logged in", async () => {
    const res = await deactivateEmployee(app, admin, ADMIN.id);

    expectError(res, 409, "cannot_deactivate_self");
    const own = await me(app, admin);
    expect(own.status).toBe(200);
    expect(own.body.active).toBe(true);
  });

  it("deactivates another admin, who loses access at once", async () => {
    const other = { ...STOREKEEPER_INPUT, role: "admin" };
    const { id } = (await createEmployee(app, admin, other)).body;
    const otherAdmin = sessionCookie(await login(app, other));

    expect((await deactivateEmployee(app, admin, id)).status).toBe(204);

    expectError(
      await deactivateEmployee(app, otherAdmin, ADMIN.id),
      401,
      "unauthenticated",
    );
  });

  it.each(UNKNOWN_IDS)("returns 404 for the unknown id %s", async (id) => {
    expectError(await deactivateEmployee(app, admin, id), 404, "not_found");
  });
});

describe("POST /employees/:id/reactivate", () => {
  it("lets the employee log in again, without restoring old sessions", async () => {
    const created = await createEmployee(app, admin, STOREKEEPER_INPUT);
    const { id } = created.body;
    const old = sessionCookie(await login(app, STOREKEEPER_INPUT));
    await deactivateEmployee(app, admin, id);

    const res = await reactivateEmployee(app, admin, id);

    expect(res.status).toBe(204);
    expectError(await me(app, old), 401, "unauthenticated");
    const loggedIn = await login(app, STOREKEEPER_INPUT);
    expect(loggedIn.status).toBe(200);
    expect(loggedIn.body).toEqual(created.body);
    expect((await me(app, sessionCookie(loggedIn))).status).toBe(200);
  });

  it("changes nothing for an active employee, who stays logged in", async () => {
    const { id } = (await createEmployee(app, admin, STOREKEEPER_INPUT)).body;
    const storekeeper = sessionCookie(await login(app, STOREKEEPER_INPUT));

    expect((await reactivateEmployee(app, admin, id)).status).toBe(204);

    expect((await me(app, storekeeper)).status).toBe(200);
  });

  it.each(UNKNOWN_IDS)("returns 404 for the unknown id %s", async (id) => {
    expectError(await reactivateEmployee(app, admin, id), 404, "not_found");
  });
});

describe("PUT /employees/:id/password", () => {
  it("replaces the password", async () => {
    const created = await createEmployee(app, admin, STOREKEEPER_INPUT);
    const { username, password } = STOREKEEPER_INPUT;

    const res = await resetPassword(app, admin, created.body.id);

    expect(res.status).toBe(204);
    expectError(
      await login(app, { username, password }),
      401,
      "invalid_credentials",
    );
    const loggedIn = await login(app, { username, password: NEW_PASSWORD });
    expect(loggedIn.status).toBe(200);
    expect(loggedIn.body).toEqual(created.body);
  });

  it("ends all of the employee's sessions and no others", async () => {
    const { id } = (await createEmployee(app, admin, STOREKEEPER_INPUT)).body;
    const phone = sessionCookie(await login(app, STOREKEEPER_INPUT));
    const laptop = sessionCookie(await login(app, STOREKEEPER_INPUT));

    expect((await resetPassword(app, admin, id)).status).toBe(204);

    expectError(await me(app, phone), 401, "unauthenticated");
    expectError(await me(app, laptop), 401, "unauthenticated");
    expect((await me(app, admin)).status).toBe(200);
  });

  it("lifts a login block, so the employee can log in right away", async () => {
    const { id } = (await createEmployee(app, admin, STOREKEEPER_INPUT)).body;
    const { username } = STOREKEEPER_INPUT;
    for (let i = 0; i < 5; i++) {
      await login(app, { username, password: "wrong" });
    }
    expectError(await login(app, STOREKEEPER_INPUT), 429, "too_many_attempts");

    expect((await resetPassword(app, admin, id)).status).toBe(204);

    const res = await login(app, { username, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
  }, 15_000);

  it("refuses a login with the old password that is being verified during the reset", async () => {
    const { id } = (await createEmployee(app, admin, STOREKEEPER_INPUT)).body;
    // Hold the login's password check until the reset is done. Both take
    // equally long, so timing alone would not decide which finishes first.
    const verification = Promise.withResolvers<void>();
    const verifying = Promise.withResolvers<void>();
    vi.mocked(verifyPassword).mockImplementationOnce(async (...args) => {
      const matches = await verifyPassword(...args);
      verifying.resolve();
      await verification.promise;
      return matches;
    });
    const pendingLogin = login(app, STOREKEEPER_INPUT).then((res) => res);
    await verifying.promise;

    expect((await resetPassword(app, admin, id)).status).toBe(204);
    verification.resolve();

    const loggedIn = await pendingLogin;
    expectError(loggedIn, 401, "invalid_credentials");
    expect(loggedIn.get("Set-Cookie")).toBeUndefined();
  });

  it("lets an admin reset their own password, which logs them out", async () => {
    const otherDevice = sessionCookie(await login(app));

    expect((await resetPassword(app, admin, ADMIN.id)).status).toBe(204);

    expectError(await me(app, admin), 401, "unauthenticated");
    expectError(await me(app, otherDevice), 401, "unauthenticated");
    const { username } = ADMIN;
    const res = await login(app, { username, password: NEW_PASSWORD });
    expect(res.status).toBe(200);
  });

  it("keeps a deactivated employee deactivated", async () => {
    const { id } = (await createEmployee(app, admin, STOREKEEPER_INPUT)).body;
    const credentials = {
      username: STOREKEEPER_INPUT.username,
      password: NEW_PASSWORD,
    };
    await deactivateEmployee(app, admin, id);

    expect((await resetPassword(app, admin, id)).status).toBe(204);

    expect((await listEmployees(app, admin)).body[1].active).toBe(false);
    expectError(await login(app, credentials), 401, "invalid_credentials");
    await reactivateEmployee(app, admin, id);
    expect((await login(app, credentials)).status).toBe(200);
  });

  it.each([
    ["a missing password", {}],
    ["a password that is too short", { password: "p".repeat(11) }],
    ["a password that is too long", { password: "p".repeat(129) }],
  ])("rejects %s and changes nothing", async (_name, body) => {
    const res = await resetPassword(app, admin, ADMIN.id, body);

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain("password");
    expect((await me(app, admin)).status).toBe(200);
    expect((await login(app)).status).toBe(200);
  });

  it.each(UNKNOWN_IDS)("returns 404 for the unknown id %s", async (id) => {
    expectError(await resetPassword(app, admin, id), 404, "not_found");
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
    for (const id of [ADMIN.id, created.body.id, 999]) {
      expectError(
        await deactivateEmployee(app, storekeeper, id),
        403,
        "forbidden",
      );
      expectError(
        await reactivateEmployee(app, storekeeper, id),
        403,
        "forbidden",
      );
      expectError(await resetPassword(app, storekeeper, id), 403, "forbidden");
    }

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
