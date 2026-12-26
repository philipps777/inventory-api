import { z } from "zod";
import { employees } from "../db/schema.js";

export type Employee = typeof employees.$inferSelect;

export const usernameSchema = z
  .string("is required")
  .toLowerCase()
  .regex(
    /^[a-z0-9._-]{3,32}$/,
    "must be 3-32 characters from a-z, 0-9, '.', '_' and '-'",
  );

export const nameSchema = z
  .string("is required")
  .trim()
  .min(1, "must not be empty")
  .max(100, "must be at most 100 characters");

export const passwordSchema = z
  .string("is required")
  .min(12, "must be at least 12 characters")
  .max(128, "must be at most 128 characters");

export const roleSchema = z.enum(
  employees.role.enumValues,
  "must be 'admin' or 'storekeeper'",
);

/** The employee as the API returns it: everything but the password hash. */
export function toEmployeeResponse(employee: Employee) {
  const { id, username, name, role, active, createdAt } = employee;
  return {
    id,
    username,
    name,
    role,
    active,
    createdAt: createdAt.toISOString(),
  };
}
