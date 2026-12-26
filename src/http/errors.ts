import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { describeIssues } from "../validation.js";

/** An error that is reported to the client as is. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = () => {
  throw new ApiError(404, "not_found", "Not found");
};

/** Turns every error into the shared `{ error: { code, message } }` format. */
export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) {
    next(error);
    return;
  }

  const { status, code, message } = toApiError(error);
  if (status === 500) console.error(error);
  res.status(status).json({ error: { code, message } });
};

function toApiError(error: unknown): ApiError {
  if (error instanceof ApiError) return error;
  if (error instanceof ZodError) {
    return new ApiError(400, "validation_error", describeIssues(error));
  }
  if (isBodyParserError(error)) {
    return new ApiError(
      400,
      "validation_error",
      "The request body could not be read as JSON",
    );
  }
  return new ApiError(500, "internal_error", "Internal server error");
}

/** `express.json()` gives the errors it raises a 4xx status. */
function isBodyParserError(error: unknown): boolean {
  return (
    error instanceof Error &&
    "status" in error &&
    typeof error.status === "number" &&
    error.status >= 400 &&
    error.status < 500
  );
}
