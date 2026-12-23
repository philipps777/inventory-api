import { afterEach, beforeEach, describe, expect, it } from "vitest";
import request from "supertest";
import { createApp } from "../src/app.js";
import { createDb, type Db } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrate.js";

describe("GET /health", () => {
  let db: Db;

  beforeEach(() => {
    db = createDb(":memory:");
    runMigrations(db);
  });

  afterEach(() => {
    if (db.$client.open) db.$client.close();
  });

  it("responds 200 with status ok when the database is reachable", async () => {
    const res = await request(createApp({ db })).get("/health");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: "ok" });
  });

  it("responds 503 with status error when the database is unreachable", async () => {
    const app = createApp({ db });
    db.$client.close();

    const res = await request(app).get("/health");

    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: "error" });
  });
});
