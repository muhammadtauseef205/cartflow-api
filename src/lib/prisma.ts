import { PrismaClient } from "@prisma/client";
import { env } from "../config/env.js";

/**
 * Global singleton prevents exhausting PostgreSQL connection pools during
 * hot reloads in local dev and across warm Vercel Function invocations.
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (!env.isProd) {
  globalForPrisma.prisma = prisma;
}
