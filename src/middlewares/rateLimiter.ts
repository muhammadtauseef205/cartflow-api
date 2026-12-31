import net from "node:net";
import type { Request } from "express";
import { rateLimit, type Options } from "express-rate-limit";
import { env } from "../config/env.js";

function extractFirstIp(
  headerValue: string | string[] | undefined,
): string | null {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!raw) return null;
  const first = raw.split(",")[0]?.trim();
  return first || null;
}

function normalizeIp(ip: string): string {
  const stripped = ip.startsWith("::ffff:") ? ip.slice(7) : ip;
  if (net.isIPv6(stripped)) {
    // Group IPv6 clients by /64 network prefix so rotating host bits cannot bypass limits
    return stripped.split(":").slice(0, 4).join(":") + "::/64";
  }
  return stripped;
}

/**
 * Resolves each visitor's real IP behind multi-hop reverse proxies such as a
 * Next.js rewrite on Vercel (where `x-forwarded-for` contains
 * `<visitor-ip>, <proxy-hop-ip>` and Express's default `trust proxy = 1`
 * would otherwise key every visitor to the shared proxy hop).
 *
 * Precedence:
 * 1. `x-vercel-forwarded-for` (set by Vercel's edge, not spoofable externally)
 * 2. Leftmost IP in `x-forwarded-for`
 * 3. `req.ip` / socket address
 */
export function getClientIp(req: Request): string {
  const rawIp =
    extractFirstIp(req.headers["x-vercel-forwarded-for"]) ??
    extractFirstIp(req.headers["x-forwarded-for"]) ??
    req.ip ??
    req.socket.remoteAddress ??
    "unknown";

  return rawIp === "unknown" ? rawIp : normalizeIp(rawIp);
}

export function createApiRateLimiter(overrides: Partial<Options> = {}) {
  return rateLimit({
    windowMs: 60 * 1000,
    limit: 120,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: getClientIp,
    validate: false,
    skip: () => env.isTest,
    message: {
      success: false,
      error: {
        code: "RATE_LIMIT_EXCEEDED",
        message: "Too many requests. Please slow down and try again shortly.",
      },
    },
    ...overrides,
  });
}

export function createAuthRateLimiter(overrides: Partial<Options> = {}) {
  return rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    keyGenerator: getClientIp,
    validate: false,
    skip: () => env.isTest,
    message: {
      success: false,
      error: {
        code: "AUTH_RATE_LIMIT_EXCEEDED",
        message: "Too many authentication attempts. Please try again later.",
      },
    },
    ...overrides,
  });
}

/**
 * General API rate limiter (120 requests per minute per visitor IP).
 * Note: In multi-instance production deployments, back this with Upstash Redis
 * or Vercel Firewall so counters stay shared across serverless instances.
 */
export const apiRateLimiter = createApiRateLimiter();

/**
 * Stricter brute-force protection for authentication endpoints (20 attempts / 15 min per visitor IP).
 */
export const authRateLimiter = createAuthRateLimiter();
