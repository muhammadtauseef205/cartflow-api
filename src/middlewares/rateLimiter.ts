import { rateLimit } from "express-rate-limit";
import { env } from "../config/env.js";

/**
 * General API rate limiter (120 requests per minute per IP).
 * Note: In multi-instance production deployments, back this with Upstash Redis
 * using rate-limit-redis so counters stay shared across instances.
 */
export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => env.isTest,
  message: {
    success: false,
    error: {
      code: "RATE_LIMIT_EXCEEDED",
      message: "Too many requests. Please slow down and try again shortly.",
    },
  },
});

/**
 * Stricter brute-force protection for authentication endpoints (20 attempts / 15 min).
 */
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  skip: () => env.isTest,
  message: {
    success: false,
    error: {
      code: "AUTH_RATE_LIMIT_EXCEEDED",
      message: "Too many authentication attempts. Please try again later.",
    },
  },
});
