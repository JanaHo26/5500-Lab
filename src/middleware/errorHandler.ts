import { Request, Response, NextFunction } from "express";
import { AppError } from "../errors/AppError";
import { ErrorResponse } from "../types/common";

// errors thrown by express.json() (body-parser) carry an HTTP status and a type
interface HttpError {
  status: number;
  type?: string;
}

function isClientHttpError(err: unknown): err is HttpError {
  if (err === null || typeof err !== "object") return false;
  const status = (err as { status?: unknown }).status;
  return typeof status === "number" && status >= 400 && status < 500;
}

/**
 * Centralized Express error-handling middleware.
 * AppErrors keep their own status code. Malformed or oversized request bodies
 * become 400/413 instead of 500. Anything else becomes a generic 500, so no
 * stack traces or internal messages leak to the client.
 */
export function errorHandler(
  err: unknown,
  _req: Request,
  res: Response<ErrorResponse>,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ code: err.code, message: err.message });
    return;
  }

  if (isClientHttpError(err)) {
    if (err.type === "entity.too.large") {
      res.status(413).json({
        code: "PAYLOAD_TOO_LARGE",
        message: "Request body is too large.",
      });
      return;
    }
    const message =
      err.type === "entity.parse.failed"
        ? "Request body is not valid JSON."
        : "Bad request.";
    res.status(err.status).json({ code: "BAD_REQUEST", message });
    return;
  }

  const message: string = err instanceof Error ? err.message : "Unknown error";
  console.error(message);
  res
    .status(500)
    .json({ code: "INTERNAL_ERROR", message: "Internal server error" });
}
