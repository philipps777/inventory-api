import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Express } from "express";
import { createApp } from "../src/app.js";
import type { Db } from "../src/db/client.js";
import {
  createDbWithAdmin,
  expectError,
  login,
  sessionCookie,
} from "./support/auth.js";
import {
  createProduct,
  listProducts,
  PRODUCT_INPUT,
  recordMovement,
  updateProduct,
} from "./support/products.js";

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

/** Values that are not a valid minimum stock in any unit. */
const INVALID_MIN_STOCKS = [
  ["zero", 0],
  ["a negative number", -1],
  ["more than the maximum", 1_000_000.001],
  ["more than 3 decimal places", 1.0005],
  ["text", "5"],
] as const;

describe("POST /products with a minimum stock", () => {
  it.each([
    ["the smallest", "kg", 0.001],
    ["a fractional", "kg", 2.675],
    ["the largest", "kg", 1_000_000],
    ["a whole", "pcs", 5],
    ["no", "pcs", null],
  ])("accepts %s minimum stock in %s", async (_name, unit, minStock) => {
    const res = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      unit,
      minStock,
    });

    expect(res.status).toBe(201);
    expect(res.body.minStock).toBe(minStock);
    expect((await listProducts(app, admin)).body).toEqual([res.body]);
  });

  it("sets no minimum stock when it is left out", async () => {
    const res = await createProduct(app, admin);

    expect(res.status).toBe(201);
    expect(res.body.minStock).toBeNull();
  });

  it.each([...INVALID_MIN_STOCKS])("rejects %s", async (_name, minStock) => {
    const res = await createProduct(app, admin, { ...PRODUCT_INPUT, minStock });

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain("minStock");
    expect((await listProducts(app, admin)).body).toEqual([]);
  });

  it("rejects a fraction of a piece", async () => {
    const res = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      unit: "pcs",
      minStock: 1.5,
    });

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain("minStock");
    expect((await listProducts(app, admin)).body).toEqual([]);
  });
});

describe("PATCH /products/:id with a minimum stock", () => {
  async function create(fields: object) {
    const res = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      ...fields,
    });
    expect(res.status).toBe(201);
    return res.body as { id: number };
  }

  it.each([
    ["sets", null, 2.5],
    ["changes", 1, 2.5],
    ["removes", 1, null],
  ])("%s the minimum stock", async (_name, before, after) => {
    const coffee = await create({ minStock: before });

    const res = await updateProduct(app, admin, coffee.id, { minStock: after });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ...PRODUCT_INPUT, minStock: after });
    expect((await listProducts(app, admin)).body).toEqual([res.body]);
  });

  it("keeps the minimum stock when it is left out", async () => {
    const coffee = await create({ minStock: 1.5 });

    const res = await updateProduct(app, admin, coffee.id, {
      name: "Ground coffee",
      unit: "g",
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...coffee, name: "Ground coffee", unit: "g" });
  });

  it("changes the minimum stock of a product with movements", async () => {
    const coffee = await create({});
    await recordMovement(app, admin, coffee.id, {
      type: "receipt",
      quantity: 5,
    });

    const res = await updateProduct(app, admin, coffee.id, { minStock: 2 });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ stock: 5, minStock: 2 });
  });

  it.each([...INVALID_MIN_STOCKS])("rejects %s", async (_name, minStock) => {
    const coffee = await create({ minStock: 1 });

    const res = await updateProduct(app, admin, coffee.id, { minStock });

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain("minStock");
    expect((await listProducts(app, admin)).body).toEqual([coffee]);
  });

  it.each([
    [
      "a fraction for a product in pcs",
      { unit: "pcs", minStock: 1 },
      { minStock: 1.5 },
    ],
    [
      "changing the unit to pcs while the minimum stock is fractional",
      { unit: "kg", minStock: 1.5 },
      { name: "Ground coffee", unit: "pcs" },
    ],
    [
      "changing the unit to pcs along with a fractional minimum stock",
      { unit: "kg", minStock: 1 },
      { unit: "pcs", minStock: 1.5 },
    ],
  ])("rejects %s, and changes nothing", async (_name, fields, changes) => {
    const coffee = await create(fields);

    const res = await updateProduct(app, admin, coffee.id, changes);

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain("minStock");
    expect((await listProducts(app, admin)).body).toEqual([coffee]);
  });

  it.each([
    ["the minimum stock is whole", 2, { unit: "pcs" }, 2],
    ["the same update makes it whole", 1.5, { unit: "pcs", minStock: 2 }, 2],
    ["the same update removes it", 1.5, { unit: "pcs", minStock: null }, null],
  ])("changes the unit to pcs if %s", async (_name, before, changes, after) => {
    const coffee = await create({ minStock: before });

    const res = await updateProduct(app, admin, coffee.id, changes);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ unit: "pcs", minStock: after });
    expect((await listProducts(app, admin)).body).toEqual([res.body]);
  });

  it("accepts a fraction if the same update changes the unit from pcs", async () => {
    const coffee = await create({ unit: "pcs", minStock: 1 });

    const res = await updateProduct(app, admin, coffee.id, {
      unit: "kg",
      minStock: 1.5,
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...coffee, unit: "kg", minStock: 1.5 });
  });
});

describe("needsReorder", () => {
  it("follows the stock as movements are recorded", async () => {
    const created = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      minStock: 1.5,
    });
    expect(created.body.needsReorder).toBe(true);

    for (const [type, quantity, stock, needsReorder] of [
      ["receipt", 1.5, 1.5, true],
      ["receipt", 0.001, 1.501, false],
      ["issue", 0.001, 1.5, true],
      ["issue", 1.5, 0, true],
    ] as const) {
      await recordMovement(app, admin, created.body.id, { type, quantity });
      expect((await listProducts(app, admin)).body).toEqual([
        { ...created.body, stock, needsReorder },
      ]);
    }
  });

  it("is false without a minimum stock, even with nothing in stock", async () => {
    const created = await createProduct(app, admin);

    expect(created.body).toMatchObject({ stock: 0, needsReorder: false });
    expect((await listProducts(app, admin)).body).toEqual([created.body]);
  });

  it("follows the minimum stock as it is updated", async () => {
    const { id } = (await createProduct(app, admin)).body;
    await recordMovement(app, admin, id, { type: "receipt", quantity: 5 });

    for (const [minStock, needsReorder] of [
      [4.999, false],
      [5, true],
      [null, false],
    ] as const) {
      const res = await updateProduct(app, admin, id, { minStock });
      expect(res.body).toMatchObject({ stock: 5, minStock, needsReorder });
    }
  });
});

describe("GET /products?needsReorder", () => {
  it("returns only the matching products", async () => {
    const create = async (sku: string, minStock: number | null) =>
      (await createProduct(app, admin, { ...PRODUCT_INPUT, sku, minStock }))
        .body as { id: number };
    const low = await create("LOW", 5);
    const enough = await create("ENOUGH", 5);
    const unset = await create("UNSET", null);
    const empty = await create("EMPTY", 1);
    await recordMovement(app, admin, low.id, { type: "receipt", quantity: 5 });
    await recordMovement(app, admin, enough.id, {
      type: "receipt",
      quantity: 6,
    });

    const idsFor = async (query: object) => {
      const res = await listProducts(app, admin, query);
      expect(res.status).toBe(200);
      return (res.body as { id: number }[]).map(({ id }) => id);
    };

    expect(await idsFor({ needsReorder: "true" })).toEqual([low.id, empty.id]);
    expect(await idsFor({ needsReorder: "false" })).toEqual([
      enough.id,
      unset.id,
    ]);
    expect(await idsFor({})).toEqual([low.id, enough.id, unset.id, empty.id]);
  });

  it.each([
    "needsReorder=",
    "needsReorder=1",
    "needsReorder=TRUE",
    "needsReorder=yes",
    "needsReorder=true&needsReorder=true",
  ])("rejects ?%s", async (query) => {
    const res = await listProducts(app, admin, query);

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain("needsReorder");
  });
});
