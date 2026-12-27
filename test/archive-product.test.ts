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
  archiveProduct,
  createProduct,
  listMovements,
  listProducts,
  PRODUCT_INPUT,
  recordMovement,
  restoreProduct,
  updateProduct,
} from "./support/products.js";

let db: Db;
let app: Express;
let admin: string;
/** The product as created: without stock, movements or a minimum stock. */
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

async function listed(query: object = {}) {
  const res = await listProducts(app, admin, query);
  expect(res.status).toBe(200);
  return res.body as unknown[];
}

async function archiveCoffee() {
  expect((await archiveProduct(app, admin, coffee.id)).status).toBe(204);
}

describe("POST /products/:id/archive", () => {
  it("moves only that product to the archived list, also when repeated", async () => {
    const tea = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "TEA-1",
    });

    for (let i = 0; i < 2; i++) {
      const res = await archiveProduct(app, admin, coffee.id);

      expect(res.status).toBe(204);
      expect(res.text).toBe("");
      expect(await listed()).toEqual([tea.body]);
      expect(await listed({ archived: "true" })).toEqual([
        { ...coffee, archived: true },
      ]);
    }
  });

  it("refuses a product with stock and changes nothing", async () => {
    await recordMovement(app, admin, coffee.id, {
      type: "receipt",
      quantity: 0.001,
    });

    expectError(
      await archiveProduct(app, admin, coffee.id),
      409,
      "stock_not_empty",
    );
    expect(await listed()).toEqual([{ ...coffee, stock: 0.001 }]);
    expect(await listed({ archived: "true" })).toEqual([]);
  });

  it("archives a product once its stock is used up, whatever others have", async () => {
    const tea = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "TEA-1",
    });
    for (const [id, type] of [
      [tea.body.id, "receipt"],
      [coffee.id, "receipt"],
      [coffee.id, "issue"],
    ] as const) {
      await recordMovement(app, admin, id, { type, quantity: 1.5 });
    }

    await archiveCoffee();

    expect(await listed()).toEqual([{ ...tea.body, stock: 1.5 }]);
  });
});

describe("POST /products/:id/restore", () => {
  it("returns the product to the normal list, also when repeated", async () => {
    await archiveCoffee();

    for (let i = 0; i < 2; i++) {
      const res = await restoreProduct(app, admin, coffee.id);

      expect(res.status).toBe(204);
      expect(res.text).toBe("");
      expect(await listed()).toEqual([coffee]);
      expect(await listed({ archived: "true" })).toEqual([]);
    }
  });
});

describe.each([
  ["archive", archiveProduct],
  ["restore", restoreProduct],
])("access to POST /products/:id/%s", (action, send) => {
  it.each(UNKNOWN_IDS)("returns 404 for the id %s", async (id) => {
    expectError(await send(app, admin, id), 404, "not_found");
  });

  it("lets a storekeeper use it", async () => {
    await createEmployee(app, admin, STOREKEEPER_INPUT);
    const storekeeper = sessionCookie(await login(app, STOREKEEPER_INPUT));

    expect((await send(app, storekeeper, coffee.id)).status).toBe(204);
  });

  it("refuses a request without a session", async () => {
    expectError(
      await request(app).post(`/products/${coffee.id}/${action}`),
      401,
      "unauthenticated",
    );
  });
});

describe("GET /products?archived", () => {
  it("leaves out archived products for false, as by default", async () => {
    const tea = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "TEA-1",
    });
    await archiveCoffee();

    expect(await listed({ archived: "false" })).toEqual([tea.body]);
  });

  it.each([
    "archived=",
    "archived=1",
    "archived=TRUE",
    "archived=yes",
    "archived=true&archived=true",
  ])("rejects ?%s", async (query) => {
    const res = await listProducts(app, admin, query);

    expectError(res, 400, "validation_error");
    expect(res.body.error.message).toContain("archived");
  });
});

describe("an archived product", () => {
  it.each([
    ["a receipt", { type: "receipt", quantity: 1 }],
    ["an issue", { type: "issue", quantity: 1 }],
  ])("refuses %s until it is restored", async (_name, movement) => {
    await archiveCoffee();

    expectError(
      await recordMovement(app, admin, coffee.id, movement),
      409,
      "product_archived",
    );
    expect(await listed({ archived: "true" })).toEqual([
      { ...coffee, archived: true },
    ]);
    expect((await listMovements(app, admin, coffee.id)).body).toEqual([]);

    await restoreProduct(app, admin, coffee.id);
    const res = await recordMovement(app, admin, coffee.id, {
      type: "receipt",
      quantity: 1,
    });
    expect(res.status).toBe(201);
    expect(await listed()).toEqual([{ ...coffee, stock: 1 }]);
  });

  it("refuses an edit until it is restored", async () => {
    await archiveCoffee();
    const changes = { sku: "COF-2", name: "Ground coffee", minStock: 2 };

    expectError(
      await updateProduct(app, admin, coffee.id, changes),
      409,
      "product_archived",
    );
    expect(await listed({ archived: "true" })).toEqual([
      { ...coffee, archived: true },
    ]);

    await restoreProduct(app, admin, coffee.id);
    const res = await updateProduct(app, admin, coffee.id, changes);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...coffee, ...changes, needsReorder: true });
  });

  it("keeps its history readable", async () => {
    for (const type of ["receipt", "issue"]) {
      await recordMovement(app, admin, coffee.id, { type, quantity: 1.5 });
    }
    const before = await listMovements(app, admin, coffee.id);
    expect(before.body).toHaveLength(2);

    await archiveCoffee();

    const after = await listMovements(app, admin, coffee.id);
    expect(after.status).toBe(200);
    expect(after.body).toEqual(before.body);
  });

  it("keeps its minimum stock but never needs reordering", async () => {
    const changed = await updateProduct(app, admin, coffee.id, { minStock: 5 });
    expect(changed.body).toMatchObject({ minStock: 5, needsReorder: true });

    await archiveCoffee();
    expect(await listed({ archived: "true" })).toEqual([
      { ...changed.body, archived: true, needsReorder: false },
    ]);

    await restoreProduct(app, admin, coffee.id);
    expect(await listed()).toEqual([changed.body]);
  });

  it("keeps its SKU taken, in any letter case", async () => {
    const tea = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "TEA-1",
    });
    await archiveCoffee();

    for (const sku of ["COF-1", "cof-1"]) {
      expectError(
        await createProduct(app, admin, { ...PRODUCT_INPUT, sku }),
        409,
        "sku_taken",
      );
      expectError(
        await updateProduct(app, admin, tea.body.id, { sku }),
        409,
        "sku_taken",
      );
    }
  });
});

describe("GET /products?archived&needsReorder", () => {
  it("applies both filters", async () => {
    const low = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "LOW",
      minStock: 5,
    });
    const unset = await createProduct(app, admin, {
      ...PRODUCT_INPUT,
      sku: "UNSET",
    });
    await updateProduct(app, admin, coffee.id, { minStock: 5 });
    await archiveCoffee();
    const archivedCoffee = {
      ...coffee,
      minStock: 5,
      archived: true,
      needsReorder: false,
    };

    for (const [archived, needsReorder, expected] of [
      ["false", "true", [low.body]],
      ["false", "false", [unset.body]],
      ["true", "true", []],
      ["true", "false", [archivedCoffee]],
    ] as const) {
      expect(await listed({ archived, needsReorder })).toEqual(expected);
    }
  });
});
