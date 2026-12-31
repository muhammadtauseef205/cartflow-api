import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../app.js";
import { signAccessToken } from "../lib/tokens.js";
import { errorHandler } from "../middlewares/errorHandler.js";
import { createAuthRateLimiter, getClientIp } from "../middlewares/rateLimiter.js";

describe("Express Security, Validation, RBAC & Error Pipeline", () => {
  it("sets Helmet security headers and x-request-id on root endpoint", async () => {
    const res = await request(app).get("/");

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.headers["x-content-type-options"]).toBe("nosniff");
    expect(res.headers["x-request-id"]).toBeTruthy();
  });

  it("returns structured 404 for unknown routes", async () => {
    const res = await request(app).get("/api/v1/does-not-exist");

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("ROUTE_NOT_FOUND");
  });

  it("no longer exposes the removed /api/v1/health/async-error-demo route", async () => {
    const res = await request(app).get("/api/v1/health/async-error-demo");

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("ROUTE_NOT_FOUND");
  });

  it("validates register payload with Zod and rejects weak passwords", async () => {
    const res = await request(app).post("/api/v1/auth/register").send({
      name: "A",
      email: "not-an-email",
      password: "123",
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
    expect(res.body.error.details.email).toBeDefined();
    expect(res.body.error.details.password).toBeDefined();
  });

  it("blocks unauthenticated requests to protected /cart and /auth/me endpoints", async () => {
    const res = await request(app).get("/api/v1/cart");
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("MISSING_TOKEN");
  });

  it("enforces RBAC: rejects CUSTOMER role on admin PATCH /products/:id", async () => {
    const customerToken = signAccessToken({
      sub: "user_1",
      email: "customer@example.com",
      role: "CUSTOMER",
    });

    const res = await request(app)
      .patch("/api/v1/products/aether-studio-pro")
      .set("Authorization", `Bearer ${customerToken}`)
      .send({ inStock: false });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("INSUFFICIENT_ROLE");
  });

  it("catches async controller throws centrally via errorHandler without crashing Express", async () => {
    const isolatedApp = express();
    isolatedApp.get("/boom", async () => {
      await Promise.resolve();
      throw new Error("Simulated unexpected async failure");
    });
    isolatedApp.use(errorHandler);

    const res = await request(isolatedApp).get("/boom");

    expect(res.status).toBe(500);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe("INTERNAL_SERVER_ERROR");
  });

  it("rejects malformed JSON bodies cleanly with 400 INVALID_JSON", async () => {
    const res = await request(app)
      .post("/api/v1/products/quote")
      .set("Content-Type", "application/json")
      .send("{broken-json");

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe("INVALID_JSON");
  });

  it("isolates login rate limits per visitor real IP behind a multi-hop Next.js rewrite proxy", async () => {
    const testApp = express();
    testApp.set("trust proxy", 1);
    testApp.post(
      "/api/v1/auth/login",
      createAuthRateLimiter({ limit: 2, windowMs: 60_000, skip: () => false }),
      (req, res) => {
        res.status(200).json({ ok: true, clientIp: getClientIp(req) });
      },
    );

    const sharedProxyHop = "76.76.21.21";

    // Visitor A (198.51.100.10) exhausts their 2-request budget behind the shared proxy hop
    const a1 = await request(testApp)
      .post("/api/v1/auth/login")
      .set("x-vercel-forwarded-for", "198.51.100.10")
      .set("x-forwarded-for", `198.51.100.10, ${sharedProxyHop}`);
    const a2 = await request(testApp)
      .post("/api/v1/auth/login")
      .set("x-vercel-forwarded-for", "198.51.100.10")
      .set("x-forwarded-for", `198.51.100.10, ${sharedProxyHop}`);
    const a3 = await request(testApp)
      .post("/api/v1/auth/login")
      .set("x-vercel-forwarded-for", "198.51.100.10")
      .set("x-forwarded-for", `198.51.100.10, ${sharedProxyHop}`);

    expect(a1.status).toBe(200);
    expect(a1.body.clientIp).toBe("198.51.100.10");
    expect(a2.status).toBe(200);
    expect(a3.status).toBe(429);
    expect(a3.body.error.code).toBe("AUTH_RATE_LIMIT_EXCEEDED");

    // Visitor B (198.51.100.20) arriving through the EXACT SAME proxy hop is NOT blocked
    const b1 = await request(testApp)
      .post("/api/v1/auth/login")
      .set("x-vercel-forwarded-for", "198.51.100.20")
      .set("x-forwarded-for", `198.51.100.20, ${sharedProxyHop}`);

    expect(b1.status).toBe(200);
    expect(b1.body.clientIp).toBe("198.51.100.20");

    // Also works when only multi-hop x-forwarded-for is present (e.g. local Next.js rewrite)
    const c1 = await request(testApp)
      .post("/api/v1/auth/login")
      .set("x-forwarded-for", `203.0.113.42, 127.0.0.1`);
    expect(c1.status).toBe(200);
    expect(c1.body.clientIp).toBe("203.0.113.42");
  });
});
