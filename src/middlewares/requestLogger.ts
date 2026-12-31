import crypto from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { logger } from "../lib/logger.js";

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

/**
 * Attaches a unique correlation ID to every request and emits structured Pino logs.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const start = performance.now();
  const requestId =
    (req.headers["x-request-id"] as string | undefined) || crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader("x-request-id", requestId);

  res.on("finish", () => {
    const durationMs = Number((performance.now() - start).toFixed(1));
    logger.info(
      {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs,
      },
      "http_request",
    );
  });

  next();
}
