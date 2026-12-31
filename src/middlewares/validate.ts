import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";
import { AppError } from "../errors/AppError.js";

interface ValidationSchemas {
  body?: ZodTypeAny;
  query?: ZodTypeAny;
  params?: ZodTypeAny;
}

declare global {
  namespace Express {
    interface Request {
      validatedQuery?: unknown;
      validatedParams?: unknown;
    }
  }
}

/**
 * Zod request validation middleware.
 * Strips unknown properties from req.body automatically, preventing mass-assignment bugs
 * (e.g., an attacker sending { role: "ADMIN" } on signup).
 */
export function validate(schemas: ValidationSchemas) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (schemas.body) {
      const result = schemas.body.safeParse(req.body);
      if (!result.success) {
        return next(
          AppError.badRequest(
            "Request body validation failed",
            "VALIDATION_ERROR",
            result.error.flatten().fieldErrors,
          ),
        );
      }
      req.body = result.data;
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query);
      if (!result.success) {
        return next(
          AppError.badRequest(
            "Query parameter validation failed",
            "VALIDATION_ERROR",
            result.error.flatten().fieldErrors,
          ),
        );
      }
      req.validatedQuery = result.data;
    }

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params);
      if (!result.success) {
        return next(
          AppError.badRequest(
            "Route parameter validation failed",
            "VALIDATION_ERROR",
            result.error.flatten().fieldErrors,
          ),
        );
      }
      req.validatedParams = result.data;
    }

    next();
  };
}
