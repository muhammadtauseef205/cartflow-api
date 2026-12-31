import { OrderStatus } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export interface OrderItemInput {
  productId: string;
  productName: string;
  variantName: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface CreateOrderRepoInput {
  orderNumber: string;
  userId?: string;
  customerName: string;
  customerEmail: string;
  shippingCity: string;
  shippingAddress: string;
  promoCode?: string | null;
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
  items: OrderItemInput[];
  clearUserCart?: boolean;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  userId: string | null;
  customerName: string;
  customerEmail: string;
  shippingCity: string;
  shippingAddress: string;
  status: string;
  promoCode: string | null;
  subtotal: number;
  discount: number;
  shipping: number;
  tax: number;
  total: number;
  createdAt: Date;
  items: Array<{
    id: string;
    productId: string;
    productName: string;
    variantName: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
}

export interface IOrderRepository {
  createOrder(input: CreateOrderRepoInput): Promise<OrderRecord>;
  findByUserId(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{ items: OrderRecord[]; total: number }>;
  findByOrderNumber(orderNumber: string): Promise<OrderRecord | null>;
}

export class PrismaOrderRepository implements IOrderRepository {
  async createOrder(input: CreateOrderRepoInput): Promise<OrderRecord> {
    // Atomic transaction: order + line items + cart cleanup succeed or roll back together
    return prisma.$transaction(async (tx) => {
      const order = await tx.order.create({
        data: {
          orderNumber: input.orderNumber,
          userId: input.userId ?? null,
          customerName: input.customerName,
          customerEmail: input.customerEmail,
          shippingCity: input.shippingCity,
          shippingAddress: input.shippingAddress,
          status: OrderStatus.CONFIRMED,
          promoCode: input.promoCode ?? null,
          subtotal: input.subtotal,
          discount: input.discount,
          shipping: input.shipping,
          tax: input.tax,
          total: input.total,
          items: {
            create: input.items,
          },
        },
        include: { items: true },
      });

      if (input.clearUserCart && input.userId) {
        await tx.cartItem.deleteMany({
          where: { cart: { userId: input.userId } },
        });
      }

      return order;
    });
  }

  async findByUserId(
    userId: string,
    page: number,
    limit: number,
  ): Promise<{ items: OrderRecord[]; total: number }> {
    const skip = (page - 1) * limit;
    const [items, total] = await Promise.all([
      prisma.order.findMany({
        where: { userId },
        include: { items: true },
        orderBy: { createdAt: "desc" },
        skip,
        take: limit,
      }),
      prisma.order.count({ where: { userId } }),
    ]);

    return { items, total };
  }

  async findByOrderNumber(orderNumber: string): Promise<OrderRecord | null> {
    return prisma.order.findUnique({
      where: { orderNumber },
      include: { items: true },
    });
  }
}

export const orderRepository: IOrderRepository = new PrismaOrderRepository();
