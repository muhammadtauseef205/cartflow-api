import pino from "pino";
import { env } from "../config/env.js";

/**
 * Structured JSON logger (Pino).
 * Redacts sensitive auth headers & cookies automatically so secrets never leak to logs.
 */
export const logger = pino({
  level: env.isTest ? "silent" : env.LOG_LEVEL,
  base: { service: "cartflow-api", env: env.NODE_ENV },
  redact: {
    paths: ["req.headers.authorization", "req.headers.cookie", "password"],
    censor: "[REDACTED]",
  },
});
