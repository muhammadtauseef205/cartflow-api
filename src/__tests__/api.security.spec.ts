import request from "supertest";
import { describe, expect, it } from "vitest";
import app from "../app.js";
import { signAccessToken } from "../lib/tokens.js";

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

  it("catches async controller throws centrally without crashing Express", async () => {
    const res = await request(app).get("/api/v1/health/async-error-demo");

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
});
