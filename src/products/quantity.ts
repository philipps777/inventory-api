import { z } from "zod";
import { ApiError } from "../http/errors.js";
import type { Product } from "./product.js";

// The API uses ordinary numbers, and the database integers in thousandths of a
// unit, so that sums are exact.

/** The rules for every unit. See also `checkSuitsUnit`. */
export const quantitySchema = z
  .number("must be a number")
  .positive("must be above 0")
  .max(1_000_000, "must be at most 1,000,000")
  .refine(
    (quantity) => fromThousandths(toThousandths(quantity)) === quantity,
    "must have at most 3 decimal places",
  );

/**
 * Fails if the field's quantity, if any, makes no sense in the unit: pieces
 * cannot be split.
 */
export function checkSuitsUnit(
  field: string,
  quantity: number | null,
  unit: Product["unit"],
): void {
  if (quantity !== null && unit === "pcs" && !Number.isInteger(quantity)) {
    throw new ApiError(
      400,
      "validation_error",
      `${field}: must be whole for a product measured in pcs`,
    );
  }
}

export function toThousandths(quantity: number): number {
  return Math.round(quantity * 1000);
}

export function fromThousandths(thousandths: number): number {
  return thousandths / 1000;
}
