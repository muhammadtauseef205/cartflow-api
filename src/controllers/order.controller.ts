import type { Request, Response } from "express";
import type {
  CreateOrderInput,
  ListOrdersQuery,
} from "../schemas/order.schema.js";
import { orderService } from "../services/order.service.js";

export async function createOrder(req: Request, res: Response) {
  const input = req.body as CreateOrderInput;
  const order = await orderService.createOrder(input, req.user?.sub);

  res.status(201).json({
    success: true,
    requestId: req.requestId,
    data: order,
  });
}

export async function listMyOrders(req: Request, res: Response) {
  const query = req.validatedQuery as ListOrdersQuery;
  const data = await orderService.listUserOrders(req.user!.sub, query);

  res.status(200).json({
    success: true,
    requestId: req.requestId,
    data,
  });
}
