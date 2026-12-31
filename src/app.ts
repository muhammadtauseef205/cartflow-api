import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./config/env.js";
import { AppError } from "./errors/AppError.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import { notFoundHandler } from "./middlewares/notFoundHandler.js";
import { apiRateLimiter } from "./middlewares/rateLimiter.js";
import { requestLogger } from "./middlewares/requestLogger.js";
import { apiRouter } from "./routes/index.js";

export function createApp() {
  const app = express();

  // Trust reverse proxy headers (Vercel / Render / Cloudflare) so rate-limit & secure cookies work
  app.set("trust proxy", 1);

  // 1. Security Headers & Strict CORS (with credentials for HttpOnly refresh cookies)
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        // Allow server-to-server / curl / same-origin requests with no Origin header
        if (!origin) return callback(null, true);
        if (env.corsOrigins.includes(origin)) return callback(null, true);
        return callback(
          AppError.forbidden(`Origin '${origin}' is not allowed by CORS`, "CORS_BLOCKED"),
        );
      },
      credentials: true,
    }),
  );

  // 2. Request Correlation, Logging, Body & Cookie Parsing
  app.use(requestLogger);
  app.use(cookieParser());
  app.use(express.json({ limit: "100kb" }));

  // 3. Global Rate Limiting
  app.use("/api", apiRateLimiter);

  // 4. API Landing Summary
  app.get("/", (_req, res) => {
    res.status(200).json({
      success: true,
      data: {
        name: "cartflow-api",
        version: "1.0.0",
        architecture: "Routes -> Middlewares -> Controllers -> Services -> Prisma/PostgreSQL",
        endpoints: {
          health: "GET /api/v1/health",
          register: "POST /api/v1/auth/register",
          login: "POST /api/v1/auth/login",
          refresh: "POST /api/v1/auth/refresh",
          logout: "POST /api/v1/auth/logout",
          me: "GET /api/v1/auth/me",
          products: "GET /api/v1/products?category=Audio&sort=price-asc&page=1&limit=12",
          productById: "GET /api/v1/products/:id",
          cartQuote: "POST /api/v1/products/quote",
          cart: "GET / PUT / DELETE /api/v1/cart",
          orders: "POST / GET /api/v1/orders",
        },
      },
    });
  });

  // 5. Versioned API Routes
  app.use("/api/v1", apiRouter);

  // 6. 404 Catch-All & Centralized Error Handler (MUST stay last)
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

const app = createApp();
export default app;
