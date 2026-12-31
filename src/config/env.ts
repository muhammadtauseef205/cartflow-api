import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .default("postgresql://postgres:postgres@localhost:5432/cartflow"),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16, "JWT_ACCESS_SECRET must be at least 16 characters")
    .default("dev-only-access-secret-change-in-prod-32chars"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16, "JWT_REFRESH_SECRET must be at least 16 characters")
    .default("dev-only-refresh-secret-change-in-prod-32chars"),
  JWT_ACCESS_TTL: z.string().default("15m"),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
  CORS_ORIGINS: z
    .string()
    .default("http://localhost:3000,https://cartflow-ecommerce-ten.vercel.app"),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error(
    "Invalid environment variables:",
    parsed.error.flatten().fieldErrors,
  );
  process.exit(1);
}

const rawEnv = parsed.data;

if (
  rawEnv.NODE_ENV === "production" &&
  (rawEnv.JWT_ACCESS_SECRET.startsWith("dev-only-") ||
    rawEnv.JWT_REFRESH_SECRET.startsWith("dev-only-"))
) {
  throw new Error(
    "Production requires real JWT_ACCESS_SECRET and JWT_REFRESH_SECRET environment variables.",
  );
}

export const env = {
  ...rawEnv,
  isProd: rawEnv.NODE_ENV === "production",
  isTest: rawEnv.NODE_ENV === "test",
  corsOrigins: rawEnv.CORS_ORIGINS.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
};
