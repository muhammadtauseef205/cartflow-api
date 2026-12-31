import crypto from "node:crypto";
import {
  type IOrderRepository,
  orderRepository,
} from "../repositories/order.repository.js";
import type { CreateOrderInput, ListOrdersQuery } from "../schemas/order.schema.js";
import { productService, type ProductService } from "./product.service.js";

function generateOrderNumber(): string {
  const random = crypto.randomInt(100000, 999999);
  return `CF-${random}`;
}

export class OrderService {
  constructor(
    private readonly orders: IOrderRepository,
    private readonly products: ProductService,
  ) {}

  async createOrder(input: CreateOrderInput, userId?: string) {
    // Recompute all prices & promo rules strictly server-side (never trust client totals!)
    const quote = await this.products.calculateCartQuote({
      items: input.items.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
      })),
      promoCode: input.promoCode,
    });

    const variantByIndex = input.items.map((i) => i.variantName);

    const order = await this.orders.createOrder({
      orderNumber: generateOrderNumber(),
      userId,
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      shippingCity: input.shippingCity,
      shippingAddress: input.shippingAddress,
      promoCode: quote.appliedPromo?.code ?? null,
      subtotal: quote.pricing.subtotal,
      discount: quote.pricing.discount,
      shipping: quote.pricing.shipping,
      tax: quote.pricing.tax,
      total: quote.pricing.total,
      clearUserCart: Boolean(userId),
      items: quote.items.map((line, idx) => ({
        productId: line.productId,
        productName: line.name,
        variantName: variantByIndex[idx] ?? "Standard",
        unitPrice: line.unitPrice,
        quantity: line.quantity,
        lineTotal: line.lineTotal,
      })),
    });

    return order;
  }

  async listUserOrders(userId: string, query: ListOrdersQuery) {
    const { items, total } = await this.orders.findByUserId(
      userId,
      query.page,
      query.limit,
    );
    const totalPages = Math.max(1, Math.ceil(total / query.limit));

    return {
      items,
      pagination: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages,
        hasNextPage: query.page < totalPages,
        hasPrevPage: query.page > 1,
      },
    };
  }
}

export const orderService = new OrderService(orderRepository, productService);
