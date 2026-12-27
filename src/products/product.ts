import { z } from "zod";
import { products } from "../db/schema.js";
import { ApiError } from "../http/errors.js";
import { nameSchema } from "../validation.js";
import { fromThousandths, quantitySchema, toThousandths } from "./quantity.js";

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
  /** `null` means none. Whether it suits the unit is checked separately. */
  minStock: quantitySchema.nullable().optional(),
});

/** Query parameters arrive as text. */
const booleanParameter = z
  .enum(["true", "false"], "must be 'true' or 'false'")
  .transform((value) => value === "true");

export const listProductsSchema = z.object({
  archived: booleanParameter.default(false),
  needsReorder: booleanParameter.optional(),
});

/** The fields as they are stored. A minimum stock that is left out stays so. */
export function toProductColumns<T extends { minStock?: number | null }>({
  minStock,
  ...fields
}: T) {
  return {
    ...fields,
    minStock: typeof minStock === "number" ? toThousandths(minStock) : minStock,
  };
}

export function productNotFound(): ApiError {
  return new ApiError(404, "not_found", "Product not found");
}

export function productArchived(): ApiError {
  return new ApiError(
    409,
    "product_archived",
    "The product is archived; restore it to change it",
  );
}

export function skuTaken(sku: string): ApiError {
  return new ApiError(409, "sku_taken", `SKU "${sku}" is already taken`);
}

/** The product as the API returns it. */
export function toProductResponse(product: Product, stockThousandths: number) {
  const { id, sku, name, unit, minStock, archived, createdAt } = product;
  return {
    id,
    sku,
    name,
    unit,
    stock: fromThousandths(stockThousandths),
    minStock: minStock === null ? null : fromThousandths(minStock),
    needsReorder:
      !archived && minStock !== null && stockThousandths <= minStock,
    archived,
    createdAt: createdAt.toISOString(),
  };
}
