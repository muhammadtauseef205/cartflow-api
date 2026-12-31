import { Router } from "express";
import { createOrder, listMyOrders } from "../controllers/order.controller.js";
import { optionalAuth, requireAuth } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.js";
import {
  createOrderSchema,
  listOrdersQuerySchema,
} from "../schemas/order.schema.js";

export const orderRouter = Router();

// Supports both guest checkout and signed-in users (links order & clears DB cart when authenticated)
orderRouter.post("/", optionalAuth, validate({ body: createOrderSchema }), createOrder);

// Order history is strictly scoped to the authenticated user
orderRouter.get(
  "/",
  requireAuth,
  validate({ query: listOrdersQuerySchema }),
  listMyOrders,
);
