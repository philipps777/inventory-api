import { z, type ZodError } from "zod";

/** The display name of an employee or a product. */
export const nameSchema = z
  .string("is required")
  .trim()
  .min(1, "must not be empty")
  .max(100, "must be at most 100 characters");

/** One line naming every invalid field. Never includes the values. */
export function describeIssues(error: ZodError): string {
  return error.issues
    .map(({ path, message }) =>
      path.length > 0 ? `${path.join(".")}: ${message}` : message,
    )
    .join("; ");
}
