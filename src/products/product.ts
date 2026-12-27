import { z } from "zod";
import { products } from "../db/schema.js";
import { ApiError } from "../http/errors.js";
import { nameSchema } from "../validation.js";
import { fromThousandths } from "./quantity.js";

export type Product = typeof products.$inferSelect;

// Checked before the conversion, because some other letters, such as "ß",
// become Latin ones in uppercase.
const skuSchema = z
  .string("is required")
  .regex(
    /^[A-Za-z0-9._/-]{1,32}$/,
    "must be 1-32 characters from A-Z, 0-9, '.', '_', '-' and '/'",
  )
  .toUpperCase();

const unitSchema = z.enum(
  products.unit.enumValues,
  "must be 'pcs', 'kg', 'g', 'l', 'ml' or 'm'",
);

/** The fields that employees set themselves. */
export const productFieldsSchema = z.object({
  sku: skuSchema,
  name: nameSchema,
  unit: unitSchema,
});

export function productNotFound(): ApiError {
  return new ApiError(404, "not_found", "Product not found");
}

export function skuTaken(sku: string): ApiError {
  return new ApiError(409, "sku_taken", `SKU "${sku}" is already taken`);
}

/** The product as the API returns it. */
export function toProductResponse(product: Product, stockThousandths: number) {
  const { id, sku, name, unit, createdAt } = product;
  return {
    id,
    sku,
    name,
    unit,
    stock: fromThousandths(stockThousandths),
    createdAt: createdAt.toISOString(),
  };
}
