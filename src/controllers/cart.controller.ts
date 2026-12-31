import type { Request, Response } from "express";
import type { UpsertCartItemInput } from "../schemas/cart.schema.js";
import { cartService } from "../services/cart.service.js";

export async function getCart(req: Request, res: Response) {
  const cart = await cartService.getCart(req.user!.sub);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data: cart,
  });
}

export async function upsertCartItem(req: Request, res: Response) {
  const input = req.body as UpsertCartItemInput;
  const cart = await cartService.upsertItem(req.user!.sub, input);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data: cart,
  });
}

export async function removeCartItem(req: Request, res: Response) {
  const { itemId } = req.validatedParams as { itemId: string };
  const cart = await cartService.removeItem(req.user!.sub, itemId);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data: cart,
  });
}

export async function clearCart(req: Request, res: Response) {
  const cart = await cartService.clearCart(req.user!.sub);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data: cart,
  });
}
