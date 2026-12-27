import express, { Router } from "express";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { products } from "../db/schema.js";
import { ApiError } from "../http/errors.js";
import { nameSchema } from "../validation.js";
import { skuSchema, toProductResponse, unitSchema } from "./product.js";

const createProductSchema = z.object({
  sku: skuSchema,
  name: nameSchema,
  unit: unitSchema,
});

export function productsRouter(db: Db): Router {
  const router = Router();

  router.post("/products", express.json(), (req, res) => {
    const input = createProductSchema.parse(req.body);
    const [product] = db
      .insert(products)
      .values(input)
      .onConflictDoNothing({ target: products.sku })
      .returning()
      .all();
    if (!product) {
      throw new ApiError(
        409,
        "sku_taken",
        `SKU "${input.sku}" is already taken`,
      );
    }
    res.status(201).json(toProductResponse(product));
  });

  router.get("/products", (_req, res) => {
    const all = db.select().from(products).orderBy(products.id).all();
    res.status(200).json(all.map(toProductResponse));
  });

  return router;
}
