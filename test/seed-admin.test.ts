import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createDb, type Db } from "../src/db/client.js";
import { employees } from "../src/db/schema.js";
import { seedAdmin } from "../src/employees/seed-admin.js";
import { ADMIN, createDbWithAdmin, login, PASSWORD } from "./support/auth.js";

const INPUT = {
  ADMIN_USERNAME: "Olena",
  ADMIN_PASSWORD: PASSWORD,
  ADMIN_NAME: "  Olena K. ",
};

const SECOND_ADMIN = { ...INPUT, ADMIN_USERNAME: "petro" };

describe("seedAdmin", () => {
  let db: Db;

  beforeEach(() => {
    db = createDb(":memory:");
  });

  afterEach(() => {
    db.$client.close();
  });

  it("migrates an empty database and creates an admin who can log in", async () => {
    expect(await seedAdmin(db, INPUT)).toBe("created");

    const res = await login(createApp({ db }));
    expect(res.status).toBe(200);
    expect(res.body).toEqual(ADMIN);
  });

  it("changes nothing when an admin exists, even without input", async () => {
    db.$client.close();
    db = await createDbWithAdmin();

    expect(await seedAdmin(db, {})).toBe("admin-exists");
    expect(await seedAdmin(db, SECOND_ADMIN)).toBe("admin-exists");

    const app = createApp({ db });
    expect((await login(app)).status).toBe(200);
    const second = { username: "petro", password: PASSWORD };
    expect((await login(app, second)).status).toBe(401);
  });

  it("changes nothing when the only admin is deactivated", async () => {
    db.$client.close();
    db = await createDbWithAdmin();
    db.update(employees).set({ active: false }).run();

    expect(await seedAdmin(db, SECOND_ADMIN)).toBe("admin-exists");

    expect((await login(createApp({ db }))).status).toBe(401);
  });

  it("names every missing variable", async () => {
    await expect(seedAdmin(db, {})).rejects.toThrow(
      /ADMIN_USERNAME.*ADMIN_PASSWORD.*ADMIN_NAME/s,
    );
  });

  it.each([
    ["ADMIN_USERNAME", "ab"],
    ["ADMIN_USERNAME", "a".repeat(33)],
    ["ADMIN_USERNAME", "olena k"],
    ["ADMIN_PASSWORD", "short-passw"],
    ["ADMIN_PASSWORD", "p".repeat(129)],
    ["ADMIN_NAME", "   "],
    ["ADMIN_NAME", "n".repeat(101)],
  ])("rejects %s=%j without echoing the password", async (name, value) => {
    const input: Record<string, string> = { ...INPUT, [name]: value };

    const error = await seedAdmin(db, input).then(
      () => undefined,
      (reason: Error) => reason,
    );

    expect(error?.message).toMatch(new RegExp(`^Invalid input.*${name}`, "s"));
    expect(error?.message).not.toContain(input.ADMIN_PASSWORD);
  });

  it("rejects a username that belongs to a storekeeper", async () => {
    db.$client.close();
    db = await createDbWithAdmin();
    db.update(employees).set({ role: "storekeeper" }).run();

    await expect(seedAdmin(db, INPUT)).rejects.toThrow(/olena.*storekeeper/i);

    const res = await login(createApp({ db }));
    expect(res.body.role).toBe("storekeeper");
  });
});
