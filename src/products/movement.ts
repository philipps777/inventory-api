import { and, desc, eq, getTableColumns, lt, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { employees, movements, products } from "../db/schema.js";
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

const MAX_PAGE_SIZE = 200;

/** Query parameters arrive as text. */
const positiveIntegerParameter = z
  .string("must be given once")
  .regex(/^[1-9]\d*$/, "must be a whole number above 0")
  .transform(Number);

export const listMovementsSchema = z.object({
  limit: positiveIntegerParameter
    .refine(
      (limit) => limit <= MAX_PAGE_SIZE,
      `must be at most ${MAX_PAGE_SIZE}`,
    )
    .default(50),
  /** Only movements older than the one with this id are listed. */
  before: positiveIntegerParameter.optional(),
});

/** What a movement adds to the stock, in thousandths: negative for an issue. */
const signedQuantity = sql<number>`case ${movements.type} when 'receipt' then ${movements.quantity} else -${movements.quantity} end`;

/** The stock that the selected movements add up to, in thousandths. */
export const stockSum = sql<number>`coalesce(sum(${signedQuantity}), 0)`;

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

/** One page of the product's movements, newest first, with the employees who recorded them. */
export function listMovements(
  db: Db,
  productId: number,
  { limit, before }: z.infer<typeof listMovementsSchema>,
) {
  const product = db
    .select({ id: products.id })
    .from(products)
    .where(eq(products.id, productId))
    .get();
  if (!product) throw productNotFound();

  return db
    .select({
      movement: getTableColumns(movements),
      // Summed before the limit applies, so it counts all earlier movements.
      // `before` leaves out only later ones, which do not affect it.
      stockAfter: sql<number>`sum(${signedQuantity}) over (order by ${movements.id})`,
      employee: { id: employees.id, name: employees.name },
    })
    .from(movements)
    .innerJoin(employees, eq(employees.id, movements.employeeId))
    .where(
      and(
        eq(movements.productId, productId),
        before === undefined ? undefined : lt(movements.id, before),
      ),
    )
    .orderBy(desc(movements.id))
    .limit(limit)
    .all();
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
