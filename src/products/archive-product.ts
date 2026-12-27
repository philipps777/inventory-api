import { eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { products } from "../db/schema.js";
import { ApiError } from "../http/errors.js";
import { stockOf } from "./movement.js";
import { productNotFound } from "./product.js";
import { fromThousandths } from "./quantity.js";

/** Fails, and changes nothing, if the product still has stock. */
export function archiveProduct(db: Db, productId: number): void {
  // Taking the write lock before the first read, and never awaiting, keeps the
  // stock from changing between the check and the update.
  db.transaction(
    (tx) => {
      const stock = stockOf(tx, productId);
      if (stock > 0) {
        throw new ApiError(
          409,
          "stock_not_empty",
          `The product still has ${fromThousandths(stock)} in stock`,
        );
      }
      // An unknown product has no stock, so it gets this far and fails here.
      setArchived(tx, productId, true);
    },
    { behavior: "immediate" },
  );
}

export function restoreProduct(db: Db, productId: number): void {
  setArchived(db, productId, false);
}

function setArchived(
  db: Pick<Db, "update">,
  productId: number,
  archived: boolean,
): void {
  const { changes } = db
    .update(products)
    .set({ archived })
    .where(eq(products.id, productId))
    .run();
  if (changes === 0) throw productNotFound();
}
