import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError.js";

/**
 * Registered AFTER all valid routes. Any unmatched URL becomes a clean 404 AppError
 * and flows into the centralized errorHandler.
 */
export function notFoundHandler(
  req: Request,
  _res: Response,
  next: NextFunction,
) {
  next(
    AppError.notFound(
      `Route ${req.method} ${req.originalUrl} does not exist`,
      "ROUTE_NOT_FOUND",
    ),
  );
}
