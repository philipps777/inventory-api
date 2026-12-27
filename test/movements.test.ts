import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import {
  createDbWithAdmin,
  createEmployee,
  expectError,
  login,
  sessionCookie,
  STOREKEEPER_INPUT,
  UNKNOWN_IDS,
} from "./support/auth.js";
import {
  createProduct,
  PRODUCT_INPUT,
  recordMovement,
  stockOf,
} from "./support/products.js";

let db: Db;
let app: Express;
let admin: string;
/** Measured in kilograms. */
let coffee: number;

beforeEach(async () => {
  db = await createDbWithAdmin();
  app = createApp({ db });
  admin = sessionCookie(await login(app));
  coffee = (await createProduct(app, admin)).body.id;
});

afterEach(() => {
  db.$client.close();
});

describe("POST /products/:id/movements", () => {
  it("records a receipt, which adds to the stock", async () => {
    const res = await recordMovement(app, admin, coffee, {
      type: "receipt",
      quantity: 1.5,
      note: "First delivery",
    });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: 1,
      productId: coffee,
      type: "receipt",
      quantity: 1.5,
      note: "First delivery",
      stockAfter: 1.5,
      employee: { id: 1, name: "Olena K." },
      createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
    });
    expect(await stockOf(app, admin, coffee)).toBe(1.5);
  });

  it("records an issue, down to exactly zero", async () => {
    await recordMovement(app, admin, coffee, { type: "receipt", quantity: 5 });

    const part = await recordMovement(app, admin, coffee, {
      type: "issue",
      quantity: 1.5,
    });
    expect(part.status).toBe(201);
    expect(part.body).toMatchObject({
      type: "issue",
      quantity: 1.5,
      stockAfter: 3.5,
    });

    const rest = await recordMovement(app, admin, coffee, {
      type: "issue",
      quantity: 3.5,
    });
    expect(rest.status).toBe(201);
    expect(rest.body.stockAfter).toBe(0);
    expect(await stockOf(app, admin, coffee)).toBe(0);
  });

  it("refuses an issue that exceeds the stock and changes nothing", async () => {
    const issue = (quantity: number) =>
      recordMovement(app, admin, coffee, { type: "issue", quantity });
    expectError(await issue(0.001), 409, "insufficient_stock");

    await recordMovement(app, admin, coffee, { type: "receipt", quantity: 2 });
    expectError(await issue(2.001), 409, "insufficient_stock");

    expect(await stockOf(app, admin, coffee)).toBe(2);
    expect((await issue(2)).body.stockAfter).toBe(0);
  });

  it("does not let simultaneous issues exceed the stock", async () => {
    await recordMovement(app, admin, coffee, { type: "receipt", quantity: 10 });

    const responses = await Promise.all(
      Array.from({ length: 8 }, () =>
        recordMovement(app, admin, coffee, { type: "issue", quantity: 3 }),
      ),
    );

    const succeeded = responses.filter(({ status }) => status === 201);
    const refused = responses.filter(({ status }) => status !== 201);
    expect(
      succeeded.map(({ body }) => body.stockAfter).sort((a, b) => b - a),
    ).toEqual([7, 4, 1]);
    expect(refused).toHaveLength(5);
    for (const res of refused) expectError(res, 409, "insufficient_stock");
    expect(await stockOf(app, admin, coffee)).toBe(1);
  });

  it("keeps the stock of each product separate", async () => {
    const tea = (
      await createProduct(app, admin, { ...PRODUCT_INPUT, sku: "TEA-1" })
    ).body.id;
    await recordMovement(app, admin, coffee, { type: "receipt", quantity: 5 });

    expectError(
      await recordMovement(app, admin, tea, { type: "issue", quantity: 1 }),
      409,
      "insufficient_stock",
    );
    const res = await recordMovement(app, admin, tea, {
      type: "receipt",
      quantity: 2,
    });

    expect(res.body.stockAfter).toBe(2);
    expect(await stockOf(app, admin, coffee)).toBe(5);
    expect(await stockOf(app, admin, tea)).toBe(2);
  });

  it.each(UNKNOWN_IDS)(
    "returns 404 for the unknown product id %s",
    async (id) => {
      expectError(
        await recordMovement(app, admin, id, { type: "receipt", quantity: 1 }),
        404,
        "not_found",
      );
    },
  );

  it("adds up fractions exactly", async () => {
    for (const quantity of [0.1, 0.2]) {
      await recordMovement(app, admin, coffee, { type: "receipt", quantity });
    }
    expect(await stockOf(app, admin, coffee)).toBe(0.3);

    const res = await recordMovement(app, admin, coffee, {
      type: "issue",
      quantity: 0.3,
    });
    expect(res.status).toBe(201);
    expect(res.body.stockAfter).toBe(0);
  });

  it.each([
    ["kg", 0.001],
    ["kg", 1.005],
    ["kg", 999_999.999],
    ["kg", 1_000_000],
    ["pcs", 1],
    ["pcs", 1_000_000],
  ])("accepts a quantity in %s of %d", async (unit, quantity) => {
    const product = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "NEW-1",
      unit,
    });

    const res = await recordMovement(app, admin, product.body.id, {
      type: "receipt",
      quantity,
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ quantity, stockAfter: quantity });
  });

  it.each([
    ["kg", undefined],
    ["kg", null],
    ["kg", "1"],
    ["kg", 0],
    ["kg", -1],
    ["kg", 0.0001],
    ["kg", 1.0005],
    ["kg", 999_999.9999],
    ["kg", 1_000_000.001],
    ["pcs", 0.5],
    ["pcs", 1.001],
    ["pcs", 1_000_001],
  ])("rejects a quantity in %s of %s", async (unit, quantity) => {
    const product = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "NEW-1",
      unit,
    });

    const res = await recordMovement(app, admin, product.body.id, {
      type: "receipt",
      quantity,
    });

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain("quantity");
    expect(await stockOf(app, admin, product.body.id)).toBe(0);
  });

  it.each([
    ["a missing type", { type: undefined }, "type"],
    ["an unknown type", { type: "correction" }, "type"],
    ["a note that is not text", { note: 1 }, "note"],
    ["a note that is too long", { note: "n".repeat(501) }, "note"],
  ])("rejects %s", async (_name, invalid, field) => {
    const res = await recordMovement(app, admin, coffee, {
      type: "receipt",
      quantity: 1,
      ...invalid,
    });

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain(field);
  });

  it("rejects a missing body", async () => {
    const res = await request(app)
      .post(`/products/${coffee}/movements`)
      .set("Cookie", admin);

    expectError(res, 400, "validation_error");
  });

  it.each([
    ["trims a note", "  Damaged in transit ", "Damaged in transit"],
    ["accepts the longest note", ` ${"n".repeat(500)} `, "n".repeat(500)],
    ["returns a missing note as null", undefined, null],
    ["returns an empty note as null", "", null],
    ["returns a blank note as null", "   ", null],
  ])("%s", async (_name, note, expected) => {
    const res = await recordMovement(app, admin, coffee, {
      type: "receipt",
      quantity: 1,
      note,
    });

    expect(res.status).toBe(201);
    expect(res.body.note).toBe(expected);
  });

  it("ignores an employee and a time in the body", async () => {
    const other = await createEmployee(app, admin, STOREKEEPER_INPUT);
    const before = Date.now();

    const res = await recordMovement(app, admin, coffee, {
      type: "receipt",
      quantity: 1,
      employee: { id: other.body.id, name: "Taras S." },
      employeeId: other.body.id,
      createdAt: "2020-01-01T00:00:00.000Z",
    });

    expect(res.status).toBe(201);
    expect(res.body.employee).toEqual({ id: 1, name: "Olena K." });
    const createdAt = Date.parse(res.body.createdAt);
    expect(createdAt).toBeGreaterThanOrEqual(before);
    expect(createdAt).toBeLessThanOrEqual(Date.now());
  });
});

describe("access control", () => {
  it("lets a storekeeper record movements under their own name", async () => {
    const employee = await createEmployee(app, admin, STOREKEEPER_INPUT);
    const storekeeper = sessionCookie(await login(app, STOREKEEPER_INPUT));

    for (const type of ["receipt", "issue"]) {
      const res = await recordMovement(app, storekeeper, coffee, {
        type,
        quantity: 1,
      });
      expect(res.status).toBe(201);
      expect(res.body.employee).toEqual({
        id: employee.body.id,
        name: "Taras S.",
      });
    }
  });

  it("refuses a request without a session", async () => {
    const res = await request(app)
      .post(`/products/${coffee}/movements`)
      .send({ type: "receipt", quantity: 1 });

    expectError(res, 401, "unauthenticated");
    expect(await stockOf(app, admin, coffee)).toBe(0);
  });
});
