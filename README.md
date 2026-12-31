# CartFlow API — Node.js, Express 5, TypeScript & PostgreSQL

[![CI](https://github.com/muhammadtauseef205/cartflow-api/actions/workflows/ci.yml/badge.svg)](https://github.com/muhammadtauseef205/cartflow-api/actions/workflows/ci.yml)

Production-structured REST API powering **CartFlow E-Commerce**, built with **Node.js, Express 5, TypeScript, PostgreSQL, Prisma ORM, Zod, JWT + HttpOnly Refresh Token Rotation, Helmet, Rate Limiting, Pino, and Vitest/Supertest**.

## Architecture

```text
Request -> Helmet / CORS / Rate Limit / Pino Logger
        -> Routes (/api/v1/*)
        -> Route Middlewares (Zod Validation, JWT Auth, RBAC)
        -> Controllers (Thin HTTP adapters)
        -> Services (Pure business rules, pricing, token rotation)
        -> Repositories (Prisma ORM + PostgreSQL transactions)
        -> Centralized Error Middleware (Operational AppError vs 500)
```

## Key Features
- **Relational PostgreSQL Schema (Prisma)**: `User`, `RefreshToken`, `Product`, `PromoCode`, `Cart`, `CartItem`, `Order`, `OrderItem` with foreign keys, composite unique constraints, and indexes.
- **Auth & Security**:
  - Password hashing with `bcryptjs` (12 salt rounds)
  - Short-lived JWT access tokens (`15m`) + rotating opaque refresh tokens stored **SHA-256 hashed** in PostgreSQL and sent via `HttpOnly` cookies
  - Automatic **refresh token reuse detection** (revokes all sessions if a revoked token is replayed)
  - Role-Based Access Control (`CUSTOMER` / `ADMIN`)
  - Strict Zod input validation (prevents mass-assignment), `helmet`, strict CORS, and `express-rate-limit`
- **E-Commerce Core**:
  - Paginated & filterable `/api/v1/products` (`category`, `search`, `inStock`, `minPrice`, `maxPrice`, `sort`, `page`, `limit`)
  - Server-side cart pricing & promo validation (`FLOW10`, `SAVE20`, `FREESHIP`)
  - Authenticated persistent cart (`/api/v1/cart`) with single-query eager loading (no N+1)
  - Transactional checkout (`POST /api/v1/orders`) inside `prisma.$transaction`

## Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/v1/health` | Public | API & PostgreSQL connectivity health check |
| `POST` | `/api/v1/auth/register` | Public | Register customer account + set `HttpOnly` refresh cookie |
| `POST` | `/api/v1/auth/login` | Public | Authenticate user + rotate refresh cookie |
| `POST` | `/api/v1/auth/refresh` | Cookie | Rotate refresh token & issue new access token |
| `POST` | `/api/v1/auth/logout` | Cookie | Revoke refresh token & clear cookie |
| `GET` | `/api/v1/auth/me` | Bearer | Current authenticated user profile |
| `GET` | `/api/v1/products` | Public | Paginated, filterable, sortable product catalog |
| `GET` | `/api/v1/products/:id` | Public | Single product detail |
| `POST` | `/api/v1/products/quote` | Public | Server-side cart pricing & promo validation |
| `PATCH` | `/api/v1/products/:id` | Admin | Update price/stock/badge (RBAC protected) |
| `GET` / `PUT` / `DELETE` | `/api/v1/cart` | Bearer | Persistent user shopping cart |
| `POST` | `/api/v1/orders` | Optional | Create order transactionally (guest or signed-in) |
| `GET` | `/api/v1/orders` | Bearer | Paginated order history |

## Local Setup

```bash
cp .env.example .env
# Add your PostgreSQL DATABASE_URL in .env
npm install
npm run db:push
npm run db:seed
npm run dev
```

## Testing & Verification

```bash
npm run typecheck
npm test
npm run build
```
