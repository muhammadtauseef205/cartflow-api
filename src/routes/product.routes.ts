import { Router } from "express";
import {
  createCartQuote,
  getProductById,
  listProducts,
  updateProductAdmin,
} from "../controllers/product.controller.js";
import { requireAuth, requireRole } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.js";
import {
  cartQuoteBodySchema,
  listProductsQuerySchema,
  productIdParamSchema,
  updateProductAdminSchema,
} from "../schemas/product.schema.js";

export const productRouter = Router();

productRouter.get("/", validate({ query: listProductsQuerySchema }), listProducts);
productRouter.post("/quote", validate({ body: cartQuoteBodySchema }), createCartQuote);
productRouter.get("/:id", validate({ params: productIdParamSchema }), getProductById);
productRouter.patch(
  "/:id",
  requireAuth,
  requireRole("ADMIN"),
  validate({ params: productIdParamSchema, body: updateProductAdminSchema }),
  updateProductAdmin,
);
