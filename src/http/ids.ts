import type { ApiError } from "./errors.js";

/** An id that could never belong to a record is simply not found. */
export function parseId(id: unknown, notFound: () => ApiError): number {
  if (typeof id !== "string" || !/^[1-9]\d*$/.test(id)) throw notFound();
  return Number(id);
}
