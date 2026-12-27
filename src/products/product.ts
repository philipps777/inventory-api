import { z } from "zod";
import { products } from "../db/schema.js";

export type Product = typeof products.$inferSelect;

// Checked before the conversion, because some other letters, such as "ß",
// become Latin ones in uppercase.
export const skuSchema = z
  .string("is required")
  .regex(
    /^[A-Za-z0-9._/-]{1,32}$/,
    "must be 1-32 characters from A-Z, 0-9, '.', '_', '-' and '/'",
  )
  .toUpperCase();

export const unitSchema = z.enum(
  products.unit.enumValues,
  "must be 'pcs', 'kg', 'g', 'l', 'ml' or 'm'",
);

/** The product as the API returns it. */
export function toProductResponse(product: Product) {
  const { id, sku, name, unit, createdAt } = product;
  return { id, sku, name, unit, createdAt: createdAt.toISOString() };
}
