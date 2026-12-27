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
  listProducts,
  PRODUCT_INPUT,
  recordMovement,
  updateProduct,
} from "./support/products.js";

let db: Db;
let app: Express;
let admin: string;
/** The product as created: measured in kilograms, without movements. */
let coffee: { id: number };

beforeEach(async () => {
  db = await createDbWithAdmin();
  app = createApp({ db });
  admin = sessionCookie(await login(app));
  coffee = (await createProduct(app, admin)).body;
});

afterEach(() => {
  db.$client.close();
});

describe("PATCH /products/:id", () => {
  it.each([
    ["the SKU", { sku: "COF-2" }],
    ["the name", { name: "Ground coffee" }],
    ["the unit", { unit: "g" }],
    ["all fields", { sku: "COF-2", name: "Ground coffee", unit: "g" }],
  ])("changes %s and nothing else", async (_name, changes) => {
    const tea = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "TEA-1",
    });

    const res = await updateProduct(app, admin, coffee.id, changes);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...coffee, ...changes });
    expect((await listProducts(app, admin)).body).toEqual([res.body, tea.body]);
  });

  it("stores the SKU in uppercase and the name trimmed", async () => {
    const res = await updateProduct(app, admin, coffee.id, {
      sku: "cof-2",
      name: "  Ground coffee ",
    });

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ sku: "COF-2", name: "Ground coffee" });
  });

  it.each([
    ["an invalid SKU", { sku: "COF 1" }, "sku"],
    ["a blank name", { name: "   " }, "name"],
    ["an unknown unit", { unit: "box" }, "unit"],
    ["null for a field", { name: null }, "name"],
    [
      "an invalid field among valid ones",
      { sku: "COF-2", unit: "box" },
      "unit",
    ],
    ["an empty body", {}, "sku"],
    ["only fields that cannot be changed", { stock: 5, id: 7 }, "sku"],
  ])("rejects %s", async (_name, body, mentioned) => {
    const res = await updateProduct(app, admin, coffee.id, body);

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain(mentioned);
    expect((await listProducts(app, admin)).body).toEqual([coffee]);
  });

  it("rejects a missing or malformed body", async () => {
    const patch = () =>
      request(app)
        .patch(`/products/${coffee.id}`)
        .set("Cookie", admin)
        .type("json");

    expectError(await patch(), 400, "validation_error");
    expectError(await patch().send("{"), 400, "validation_error");
  });

  it("refuses an SKU of another product, in any letter case", async () => {
    const tea = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "TEA-1",
    });

    for (const sku of ["TEA-1", "tea-1", "Tea-1"]) {
      const res = await updateProduct(app, admin, coffee.id, {
        sku,
        name: "Ground coffee",
      });
      expectError(res, 409, "sku_taken");
    }
    expect((await listProducts(app, admin)).body).toEqual([coffee, tea.body]);
  });

  it("accepts the product's own SKU, in any letter case", async () => {
    for (const sku of ["COF-1", "cof-1"]) {
      const res = await updateProduct(app, admin, coffee.id, { sku });

      expect(res.status).toBe(200);
      expect(res.body).toEqual(coffee);
    }
  });

  it("refuses to change the unit once there are movements, and changes nothing", async () => {
    await recordMovement(app, admin, coffee.id, {
      type: "receipt",
      quantity: 5,
    });
    await recordMovement(app, admin, coffee.id, { type: "issue", quantity: 5 });

    const res = await updateProduct(app, admin, coffee.id, {
      sku: "COF-2",
      name: "Ground coffee",
      unit: "g",
    });

    expectError(res, 409, "unit_locked");
    expect((await listProducts(app, admin)).body).toEqual([coffee]);
  });

  it("changes a product with movements if the unit stays the same", async () => {
    await recordMovement(app, admin, coffee.id, {
      type: "receipt",
      quantity: 1.5,
    });

    const res = await updateProduct(app, admin, coffee.id, {
      sku: "COF-2",
      name: "Ground coffee",
      unit: "kg",
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      ...coffee,
      sku: "COF-2",
      name: "Ground coffee",
      stock: 1.5,
    });
  });

  it("changes the unit even if another product has movements", async () => {
    const tea = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "TEA-1",
    });
    await recordMovement(app, admin, tea.body.id, {
      type: "receipt",
      quantity: 1,
    });

    const res = await updateProduct(app, admin, coffee.id, { unit: "g" });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...coffee, unit: "g" });
  });

  it.each(UNKNOWN_IDS)("returns 404 for the id %s", async (id) => {
    expectError(
      await updateProduct(app, admin, id, { name: "Ground coffee" }),
      404,
      "not_found",
    );
  });

  it("lets a storekeeper edit a product", async () => {
    await createEmployee(app, admin, STOREKEEPER_INPUT);
    const storekeeper = sessionCookie(await login(app, STOREKEEPER_INPUT));

    const res = await updateProduct(app, storekeeper, coffee.id, {
      name: "Ground coffee",
    });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...coffee, name: "Ground coffee" });
  });

  it("refuses a request without a session", async () => {
    expectError(
      await request(app)
        .patch(`/products/${coffee.id}`)
        .send({ name: "Ground coffee" }),
      401,
      "unauthenticated",
    );
    expect((await listProducts(app, admin)).body).toEqual([coffee]);
  });
});
