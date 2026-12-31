import { Router } from "express";
import {
  clearCart,
  getCart,
  removeCartItem,
  upsertCartItem,
} from "../controllers/cart.controller.js";
import { requireAuth } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.js";
import {
  cartItemIdParamSchema,
  upsertCartItemSchema,
} from "../schemas/cart.schema.js";

export const cartRouter = Router();

cartRouter.use(requireAuth);

cartRouter.get("/", getCart);
cartRouter.put("/items", validate({ body: upsertCartItemSchema }), upsertCartItem);
cartRouter.delete(
  "/items/:itemId",
  validate({ params: cartItemIdParamSchema }),
  removeCartItem,
);
cartRouter.delete("/", clearCart);
