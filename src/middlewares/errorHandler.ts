import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { env } from "../config/env.js";
import { AppError } from "../errors/AppError.js";
import { logger } from "../lib/logger.js";

interface PrismaKnownErrorLike {
  code?: string;
  meta?: { target?: string[] };
}

/**
 * Centralized error-handling middleware (must be registered LAST with 4 params).
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
) {
  const requestId = req.requestId ?? "unknown";

  // 1. Operational errors thrown by Services / Middlewares
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      requestId,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
    });
    return;
  }

  // 2. Direct Zod validation errors
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      requestId,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: err.flatten().fieldErrors,
      },
    });
    return;
  }

  // 3. Malformed JSON payloads caught by express.json()
  if (
    err instanceof SyntaxError &&
    "status" in err &&
    (err as { status?: number }).status === 400
  ) {
    res.status(400).json({
      success: false,
      requestId,
      error: {
        code: "INVALID_JSON",
        message: "Request body contains invalid JSON",
      },
    });
    return;
  }

  // 4. Prisma known constraint errors (unique violation / record not found)
  const prismaErr = err as PrismaKnownErrorLike | undefined;
  if (prismaErr?.code === "P2002") {
    res.status(409).json({
      success: false,
      requestId,
      error: {
        code: "DUPLICATE_RECORD",
        message: "A record with this unique value already exists",
      },
    });
    return;
  }

  if (prismaErr?.code === "P2025") {
    res.status(404).json({
      success: false,
      requestId,
      error: {
        code: "RECORD_NOT_FOUND",
        message: "Requested record could not be found",
      },
    });
    return;
  }

  // 5. Unexpected programmer / infrastructure errors -> log safely, hide details in prod
  logger.error({ err, requestId, path: req.originalUrl }, "unhandled_error");

  res.status(500).json({
    success: false,
    requestId,
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: env.isProd
        ? "An unexpected error occurred. Please try again later."
        : err instanceof Error
          ? err.message
          : "Unknown internal error",
    },
  });
}
