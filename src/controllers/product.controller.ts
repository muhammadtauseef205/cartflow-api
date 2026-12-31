import type { Request, Response } from "express";
import type {
  CartQuoteBody,
  ListProductsQuery,
  UpdateProductAdminInput,
} from "../schemas/product.schema.js";
import { productService } from "../services/product.service.js";

export async function listProducts(req: Request, res: Response) {
  const query = req.validatedQuery as ListProductsQuery;
  const data = await productService.listProducts(query);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data,
  });
}

export async function getProductById(req: Request, res: Response) {
  const { id } = req.validatedParams as { id: string };
  const product = await productService.getProductById(id);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data: product,
  });
}

export async function createCartQuote(req: Request, res: Response) {
  const body = req.body as CartQuoteBody;
  const quote = await productService.calculateCartQuote(body);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data: quote,
  });
}

export async function updateProductAdmin(req: Request, res: Response) {
  const { id } = req.validatedParams as { id: string };
  const input = req.body as UpdateProductAdminInput;
  const updated = await productService.updateProductAdmin(id, input);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data: updated,
  });
}
