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
} from "./support/auth.js";
import {
  createProduct,
  listProducts,
  PRODUCT_INPUT,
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

describe("POST /products", () => {
  it.each(["pcs", "kg", "g", "l", "ml", "m"])(
    "creates a product measured in %s",
    async (unit) => {
      const res = await createProduct(app, admin, { ...PRODUCT_INPUT, unit });

      expect(res.status).toBe(201);
      expect(res.body).toEqual({
        id: 1,
        sku: "COF-1",
        name: "Coffee beans",
        unit,
        stock: 0,
        minStock: null,
        needsReorder: false,
        archived: false,
        createdAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/),
      });
    },
  );

  it("stores the SKU in uppercase and the name trimmed", async () => {
    const res = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "ab.1_c-D/2",
      name: "  Coffee beans ",
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ sku: "AB.1_C-D/2", name: "Coffee beans" });
  });

  it.each([
    ["shortest", 1, 1],
    ["longest", 32, 100],
  ])("accepts the %s allowed values", async (_name, sku, name) => {
    const res = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "s".repeat(sku),
      name: "n".repeat(name),
    });

    expect(res.status).toBe(201);
  });

  it.each([
    ["a missing SKU", { sku: undefined }],
    ["an empty SKU", { sku: "" }],
    ["an SKU that is too long", { sku: "s".repeat(33) }],
    ["an SKU with a space", { sku: "COF 1" }],
    ["an SKU with a trailing line break", { sku: "COF-1\n" }],
    ["an SKU with Cyrillic letters", { sku: "КАВА-1" }],
    // These become Latin letters when converted to uppercase.
    ["an SKU with a dotless i", { sku: "ı" }],
    ["an SKU with a sharp s", { sku: "ß" }],
    ["a missing name", { name: undefined }],
    ["a blank name", { name: "   " }],
    ["a name that is too long", { name: "n".repeat(101) }],
    ["a missing unit", { unit: undefined }],
    ["an unknown unit", { unit: "box" }],
    ["a unit in another letter case", { unit: "KG" }],
  ])("rejects %s", async (_name, invalid) => {
    const res = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      ...invalid,
    });

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain(Object.keys(invalid)[0]);
  });

  it("rejects a missing or malformed body", async () => {
    const post = () =>
      request(app).post("/products").set("Cookie", admin).type("json");

    expectError(await post(), 400, "validation_error");
    expectError(await post().send("{"), 400, "validation_error");
  });

  it("refuses an SKU that is taken, in any letter case", async () => {
    await createProduct(app, admin);

    for (const sku of ["COF-1", "cof-1", "Cof-1"]) {
      const res = await createProduct(app, admin, { ...PRODUCT_INPUT, sku });
      expectError(res, 409, "sku_taken");
    }
  });
});

describe("GET /products", () => {
  it("returns an empty array when there are no products", async () => {
    const res = await listProducts(app, admin);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it("lists all products by id", async () => {
    const tea = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "TEA-1",
    });
    const coffee = await createProduct(app, admin);

    const res = await listProducts(app, admin);

    expect(res.status).toBe(200);
    expect(res.body).toEqual([tea.body, coffee.body]);
  });
});

describe("access control", () => {
  it("lets a storekeeper create and list products", async () => {
    await createEmployee(app, admin, STOREKEEPER_INPUT);
    const storekeeper = sessionCookie(await login(app, STOREKEEPER_INPUT));

    const created = await createProduct(app, storekeeper);
    const listed = await listProducts(app, storekeeper);

    expect(created.status).toBe(201);
    expect(listed.status).toBe(200);
    expect(listed.body).toEqual([created.body]);
  });

  it("refuses a request without a session", async () => {
    expectError(
      await request(app).post("/products").send(PRODUCT_INPUT),
      401,
      "unauthenticated",
    );
    expectError(await request(app).get("/products"), 401, "unauthenticated");
  });
});
