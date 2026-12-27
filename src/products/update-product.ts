import Database from "better-sqlite3";
import { count, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { movements, products } from "../db/schema.js";
import { ApiError } from "../http/errors.js";
import { stockSum } from "./movement.js";
import {
  productArchived,
  productFieldsSchema,
  productNotFound,
  skuTaken,
  toProductColumns,
  type Product,
} from "./product.js";
import { checkSuitsUnit, fromThousandths } from "./quantity.js";

export const updateProductSchema = productFieldsSchema
  .partial()
  .refine(
    (changes) => Object.keys(changes).length > 0,
    "must have at least one of 'sku', 'name', 'unit' and 'minStock'",
  );

interface UpdatedProduct {
  product: Product;
  /** In thousandths. */
  stock: number;
}

/**
 * Changes the given fields of the product and leaves the others as they are.
 * Fails, and changes nothing, if the product is archived, or if the unit would
 * change despite movements or would not suit the minimum stock.
 */
export function updateProduct(
  db: Db,
  productId: number,
  changes: z.infer<typeof updateProductSchema>,
): UpdatedProduct {
  // Taking the write lock before the first read, and never awaiting, keeps the
  // product and its movements from changing between the checks and the update.
  return db.transaction(
    (tx) => {
      const current = tx
        .select({
          unit: products.unit,
          minStock: products.minStock,
          archived: products.archived,
        })
        .from(products)
        .where(eq(products.id, productId))
        .get();
      if (!current) throw productNotFound();
      if (current.archived) throw productArchived();

      const { stock, movementCount } = tx
        .select({ stock: stockSum, movementCount: count() })
        .from(movements)
        .where(eq(movements.productId, productId))
        .get()!;
      const unitChanges =
        changes.unit !== undefined && changes.unit !== current.unit;
      if (unitChanges && movementCount > 0) {
        throw new ApiError(
          409,
          "unit_locked",
          "The unit cannot change once the product has movements",
        );
      }

      const currentMinStock =
        current.minStock === null ? null : fromThousandths(current.minStock);
      checkSuitsUnit(
        "minStock",
        changes.minStock === undefined ? currentMinStock : changes.minStock,
        changes.unit ?? current.unit,
      );

      return { product: applyChanges(tx, productId, changes), stock };
    },
    { behavior: "immediate" },
  );
}

/** The update itself detects a taken SKU, through the unique constraint. */
function applyChanges(
  db: Pick<Db, "update">,
  productId: number,
  changes: z.infer<typeof updateProductSchema>,
): Product {
  try {
    return db
      .update(products)
      .set(toProductColumns(changes))
      .where(eq(products.id, productId))
      .returning()
      .get();
  } catch (error) {
    if (
      changes.sku !== undefined &&
      error instanceof Database.SqliteError &&
      error.code === "SQLITE_CONSTRAINT_UNIQUE"
    ) {
      throw skuTaken(changes.sku);
    }
    throw error;
  }
}
