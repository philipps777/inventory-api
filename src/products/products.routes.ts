import express, { Router } from "express";
import { eq, getTableColumns } from "drizzle-orm";
import { currentEmployee } from "../auth/authenticate.js";
import type { Db } from "../db/client.js";
import { movements, products } from "../db/schema.js";
import { parseId } from "../http/ids.js";
import {
  createMovementSchema,
  listMovements,
  listMovementsSchema,
  recordMovement,
  stockSum,
  toMovementResponse,
} from "./movement.js";
import {
  productFieldsSchema,
  productNotFound,
  skuTaken,
  toProductResponse,
} from "./product.js";
import { updateProduct, updateProductSchema } from "./update-product.js";

export function productsRouter(db: Db): Router {
  const router = Router();

  router.post("/products", express.json(), (req, res) => {
    const input = productFieldsSchema.parse(req.body);
    const [product] = db
      .insert(products)
      .values(input)
      .onConflictDoNothing({ target: products.sku })
      .returning()
      .all();
    if (!product) throw skuTaken(input.sku);
    res.status(201).json(toProductResponse(product, 0));
  });

  router.get("/products", (_req, res) => {
    const all = db
      .select({ product: getTableColumns(products), stock: stockSum })
      .from(products)
      .leftJoin(movements, eq(movements.productId, products.id))
      .groupBy(products.id)
      .orderBy(products.id)
      .all();
    res
      .status(200)
      .json(all.map(({ product, stock }) => toProductResponse(product, stock)));
  });

  router.patch("/products/:id", express.json(), (req, res) => {
    const productId = parseId(req.params.id, productNotFound);
    const changes = updateProductSchema.parse(req.body);
    const { product, stock } = updateProduct(db, productId, changes);
    res.status(200).json(toProductResponse(product, stock));
  });

  router.post("/products/:id/movements", express.json(), (req, res) => {
    const productId = parseId(req.params.id, productNotFound);
    const input = createMovementSchema.parse(req.body);
    const employee = currentEmployee(res);
    const recorded = recordMovement(db, productId, employee.id, input);
    res.status(201).json(toMovementResponse(recorded, employee));
  });

  router.get("/products/:id/movements", (req, res) => {
    const productId = parseId(req.params.id, productNotFound);
    const query = listMovementsSchema.parse(req.query);
    const history = listMovements(db, productId, query);
    res
      .status(200)
      .json(
        history.map(({ employee, ...recorded }) =>
          toMovementResponse(recorded, employee),
        ),
      );
  });

  return router;
}
