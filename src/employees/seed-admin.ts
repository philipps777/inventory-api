import { eq } from "drizzle-orm";
import { z } from "zod";
import { hashPassword } from "../auth/password.js";
import type { Db } from "../db/client.js";
import { runMigrations } from "../db/migrate.js";
import { employees } from "../db/schema.js";
import { describeIssues, nameSchema } from "../validation.js";
import { passwordSchema, usernameSchema } from "./employee.js";

const seedInputSchema = z.object({
  ADMIN_USERNAME: usernameSchema,
  ADMIN_PASSWORD: passwordSchema,
  ADMIN_NAME: nameSchema,
});

/** The operator has to change the input; the message says how. */
export class SeedInputError extends Error {}

/**
 * Applies pending migrations and creates the first admin from `ADMIN_USERNAME`,
 * `ADMIN_PASSWORD` and `ADMIN_NAME`. Once any admin exists, even a deactivated
 * one, it changes nothing and does not look at the variables.
 */
export async function seedAdmin(
  db: Db,
  env: NodeJS.ProcessEnv,
): Promise<"created" | "admin-exists"> {
  runMigrations(db);

  const admin = db
    .select()
    .from(employees)
    .where(eq(employees.role, "admin"))
    .get();
  if (admin) return "admin-exists";

  const input = seedInputSchema.safeParse(env);
  if (!input.success) {
    throw new SeedInputError(`Invalid input: ${describeIssues(input.error)}`);
  }
  const { ADMIN_USERNAME, ADMIN_PASSWORD, ADMIN_NAME } = input.data;

  const storekeeper = db
    .select()
    .from(employees)
    .where(eq(employees.username, ADMIN_USERNAME))
    .get();
  if (storekeeper) {
    throw new SeedInputError(
      `Username "${ADMIN_USERNAME}" already belongs to a storekeeper; choose another ADMIN_USERNAME`,
    );
  }

  db.insert(employees)
    .values({
      username: ADMIN_USERNAME,
      name: ADMIN_NAME,
      role: "admin",
      passwordHash: await hashPassword(ADMIN_PASSWORD),
    })
    .run();
  return "created";
}
