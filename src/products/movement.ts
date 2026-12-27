import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { movements, products } from "../db/schema.js";
import type { Employee } from "../employees/employee.js";
import { ApiError } from "../http/errors.js";
import { productNotFound } from "./product.js";
import {
  fromThousandths,
  quantitySchema,
  suitsUnit,
  toThousandths,
} from "./quantity.js";

export type Movement = typeof movements.$inferSelect;

interface RecordedMovement {
  movement: Movement;
  /** The product's stock after the movement, in thousandths. */
  stockAfter: number;
}

export const createMovementSchema = z.object({
  type: z.enum(movements.type.enumValues, "must be 'receipt' or 'issue'"),
  quantity: quantitySchema,
  note: z
    .string("must be text")
    .trim()
    .max(500, "must be at most 500 characters")
    .optional()
    .transform((note) => note || null),
});

/** The stock that the selected movements add up to, in thousandths. */
export const stockSum = sql<number>`coalesce(sum(case ${movements.type} when 'receipt' then ${movements.quantity} else -${movements.quantity} end), 0)`;

/** Fails, and records nothing, if an issue exceeds the product's stock. */
export function recordMovement(
  db: Db,
  productId: number,
  employeeId: number,
  input: z.infer<typeof createMovementSchema>,
): RecordedMovement {
  const { type, note } = input;
  const thousandths = toThousandths(input.quantity);
  // Taking the write lock before the first read, and never awaiting, keeps the
  // stock from changing between the check and the insert.
  return db.transaction(
    (tx) => {
      const product = tx
        .select({ unit: products.unit })
        .from(products)
        .where(eq(products.id, productId))
        .get();
      if (!product) throw productNotFound();
      if (!suitsUnit(input.quantity, product.unit)) {
        throw new ApiError(
          400,
          "validation_error",
          "quantity: must be whole for a product measured in pcs",
        );
      }

      const { stock } = tx
        .select({ stock: stockSum })
        .from(movements)
        .where(eq(movements.productId, productId))
        .get()!;
      const stockAfter =
        type === "receipt" ? stock + thousandths : stock - thousandths;
      if (stockAfter < 0) {
        throw new ApiError(
          409,
          "insufficient_stock",
          `Only ${fromThousandths(stock)} left in stock`,
        );
      }

      const movement = tx
        .insert(movements)
        .values({ productId, employeeId, type, quantity: thousandths, note })
        .returning()
        .get();
      return { movement, stockAfter };
    },
    { behavior: "immediate" },
  );
}

/** The movement as the API returns it, with the employee who recorded it. */
export function toMovementResponse(
  { movement, stockAfter }: RecordedMovement,
  employee: Pick<Employee, "id" | "name">,
) {
  const { id, productId, type, quantity, note, createdAt } = movement;
  return {
    id,
    productId,
    type,
    quantity: fromThousandths(quantity),
    note,
    stockAfter: fromThousandths(stockAfter),
    employee: { id: employee.id, name: employee.name },
    createdAt: createdAt.toISOString(),
  };
}
