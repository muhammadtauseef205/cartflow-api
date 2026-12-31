import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors/AppError.js";
import {
  type AccessTokenPayload,
  verifyAccessToken,
} from "../lib/tokens.js";

declare global {
  namespace Express {
    interface Request {
      user?: AccessTokenPayload;
    }
  }
}

function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return null;
  }
  return header.slice(7).trim() || null;
}

/**
 * Requires a valid JWT access token in the Authorization: Bearer <token> header.
 */
export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return next(AppError.unauthorized("Missing Bearer access token", "MISSING_TOKEN"));
  }

  try {
    req.user = verifyAccessToken(token);
    next();
  } catch {
    next(AppError.unauthorized("Invalid or expired access token", "INVALID_TOKEN"));
  }
}

/**
 * Attaches req.user when a valid Bearer token is present, but allows guest requests through
 * (used for guest vs. signed-in checkout).
 */
export function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  const token = extractBearerToken(req);
  if (!token) {
    return next();
  }

  try {
    req.user = verifyAccessToken(token);
  } catch {
    // Ignore expired/invalid token on optional guest endpoints
  }
  next();
}

/**
 * Role-Based Access Control (RBAC) middleware. Must run after requireAuth.
 */
export function requireRole(...roles: Array<"CUSTOMER" | "ADMIN">) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) {
      return next(AppError.unauthorized("Authentication required", "UNAUTHORIZED"));
    }
    if (!roles.includes(req.user.role)) {
      return next(
        AppError.forbidden(
          `Requires one of roles: ${roles.join(", ")}`,
          "INSUFFICIENT_ROLE",
        ),
      );
    }
    next();
  };
}
