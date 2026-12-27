import { z } from "zod";
import type { Product } from "./product.js";

// The API uses ordinary numbers, and the database integers in thousandths of a
// unit, so that sums are exact.

/** The rules for every unit. See also `suitsUnit`. */
export const quantitySchema = z
  .number("must be a number")
  .positive("must be above 0")
  .max(1_000_000, "must be at most 1,000,000")
  .refine(
    (quantity) => fromThousandths(toThousandths(quantity)) === quantity,
    "must have at most 3 decimal places",
  );

/** Whether a quantity makes sense in the unit: pieces cannot be split. */
export function suitsUnit(quantity: number, unit: Product["unit"]): boolean {
  return unit !== "pcs" || Number.isInteger(quantity);
}

export function toThousandths(quantity: number): number {
  return Math.round(quantity * 1000);
}

export function fromThousandths(thousandths: number): number {
  return thousandths / 1000;
}
