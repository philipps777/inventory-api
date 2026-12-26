import type { ZodError } from "zod";

/** One line naming every invalid field. Never includes the values. */
export function describeIssues(error: ZodError): string {
  return error.issues
    .map(({ path, message }) =>
      path.length > 0 ? `${path.join(".")}: ${message}` : message,
    )
    .join("; ");
}
