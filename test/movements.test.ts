import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import request from "supertest";
import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import {
  createDbWithAdmin,
  createEmployee,
  deactivateEmployee,
  expectError,
  login,
  sessionCookie,
  STOREKEEPER_INPUT,
  UNKNOWN_IDS,
} from "./support/auth.js";
import {
  createProduct,
  listMovements,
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

describe("GET /products/:id/movements", () => {
  it("lists movements newest first, as they were when recorded", async () => {
    const receipt = await recordMovement(app, admin, coffee, {
      type: "receipt",
      quantity: 5,
      note: "First delivery",
    });
    const issue = await recordMovement(app, admin, coffee, {
      type: "issue",
      quantity: 1.5,
    });

    const res = await listMovements(app, admin, coffee);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([issue.body, receipt.body]);
    expect(
      res.body.map(({ stockAfter }: { stockAfter: number }) => stockAfter),
    ).toEqual([3.5, 5]);
  });

  it("pages through every movement exactly once with `before`", async () => {
    const tea = (
      await createProduct(app, admin, { ...PRODUCT_INPUT, sku: "TEA-1" })
    ).body.id;
    // Movements of another product in between leave gaps in the ids.
    for (const [type, quantity] of [
      ["receipt", 10],
      ["issue", 0.1],
      ["issue", 0.2],
      ["receipt", 4],
      ["issue", 13.7],
    ]) {
      await recordMovement(app, admin, coffee, { type, quantity });
      await recordMovement(app, admin, tea, { type: "receipt", quantity: 100 });
    }

    const pages: { id: number; stockAfter: number }[][] = [];
    let before: number | undefined;
    do {
      const res = await listMovements(app, admin, coffee, { limit: 2, before });
      expect(res.status).toBe(200);
      pages.push(res.body);
      before = res.body.at(-1)?.id;
    } while (before !== undefined && pages.length < 10);

    expect(
      pages.map((page) => page.map(({ stockAfter }) => stockAfter)),
    ).toEqual([[0, 13.7], [9.7, 9.9], [10], []]);
  });

  it("returns 50 movements by default and up to 200 on request", async () => {
    for (let n = 1; n <= 201; n++) {
      await recordMovement(app, admin, coffee, {
        type: "receipt",
        quantity: 1,
      });
    }

    const byDefault = await listMovements(app, admin, coffee);
    expect(byDefault.body).toHaveLength(50);
    expect(byDefault.body[0].stockAfter).toBe(201);
    expect(byDefault.body[49].stockAfter).toBe(152);

    const longest = await listMovements(app, admin, coffee, { limit: 200 });
    expect(longest.status).toBe(200);
    expect(longest.body).toHaveLength(200);

    const shortest = await listMovements(app, admin, coffee, { limit: 1 });
    expect(shortest.status).toBe(200);
    expect(shortest.body).toHaveLength(1);
  });

  it.each([
    ["limit", "0"],
    ["limit", "201"],
    ["limit", "-1"],
    ["limit", "1.5"],
    ["limit", "1e1"],
    ["limit", "ten"],
    ["limit", ""],
    ["limit", ["1", "2"]],
    ["before", "0"],
    ["before", "-1"],
    ["before", "1.5"],
    ["before", "0x1"],
    ["before", "abc"],
    ["before", ""],
    ["before", ["1", "2"]],
  ])("rejects the query parameter %s=%j", async (parameter, value) => {
    const res = await listMovements(app, admin, coffee, { [parameter]: value });

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain(parameter);
  });

  it("lists only the product's own movements", async () => {
    const tea = (
      await createProduct(app, admin, { ...PRODUCT_INPUT, sku: "TEA-1" })
    ).body.id;
    await recordMovement(app, admin, coffee, { type: "receipt", quantity: 5 });

    const res = await listMovements(app, admin, tea);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("does not list a refused issue", async () => {
    const receipt = await recordMovement(app, admin, coffee, {
      type: "receipt",
      quantity: 2,
    });
    expectError(
      await recordMovement(app, admin, coffee, { type: "issue", quantity: 3 }),
      409,
      "insufficient_stock",
    );

    const res = await listMovements(app, admin, coffee);

    expect(res.body).toEqual([receipt.body]);
  });

  it("agrees with the stock after simultaneous issues", async () => {
    await recordMovement(app, admin, coffee, { type: "receipt", quantity: 10 });
    await Promise.all(
      Array.from({ length: 8 }, () =>
        recordMovement(app, admin, coffee, { type: "issue", quantity: 3 }),
      ),
    );

    const res = await listMovements(app, admin, coffee);

    expect(
      res.body.map(({ stockAfter }: { stockAfter: number }) => stockAfter),
    ).toEqual([1, 4, 7, 10]);
    expect(await stockOf(app, admin, coffee)).toBe(1);
  });

  it("keeps showing the employee who recorded it after they are deactivated", async () => {
    const { id } = (await createEmployee(app, admin, STOREKEEPER_INPUT)).body;
    const storekeeper = sessionCookie(await login(app, STOREKEEPER_INPUT));
    await recordMovement(app, storekeeper, coffee, {
      type: "receipt",
      quantity: 1,
    });
    await deactivateEmployee(app, admin, id);

    const res = await listMovements(app, admin, coffee);

    expect(res.body).toHaveLength(1);
    expect(res.body[0].employee).toEqual({ id, name: "Taras S." });
  });

  it.each(UNKNOWN_IDS)(
    "returns 404 for the unknown product id %s",
    async (id) => {
      expectError(await listMovements(app, admin, id), 404, "not_found");
    },
  );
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

  it("lets a storekeeper view the history", async () => {
    await createEmployee(app, admin, STOREKEEPER_INPUT);
    const storekeeper = sessionCookie(await login(app, STOREKEEPER_INPUT));
    const receipt = await recordMovement(app, admin, coffee, {
      type: "receipt",
      quantity: 1,
    });

    const res = await listMovements(app, storekeeper, coffee);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([receipt.body]);
  });

  it("refuses to show the history without a session", async () => {
    const res = await request(app).get(`/products/${coffee}/movements`);

    expectError(res, 401, "unauthenticated");
  });

  it("refuses to record a movement without a session", async () => {
    const res = await request(app)
      .post(`/products/${coffee}/movements`)
      .send({ type: "receipt", quantity: 1 });

    expectError(res, 401, "unauthenticated");
    expect(await stockOf(app, admin, coffee)).toBe(0);
  });
});
