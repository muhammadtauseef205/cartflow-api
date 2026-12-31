import { z } from "zod";

export const createOrderSchema = z.object({
  customerName: z.string().trim().min(2, "Full name is required").max(100),
  customerEmail: z.string().trim().email("Valid email is required").toLowerCase(),
  shippingCity: z.string().trim().min(2, "City is required").max(80),
  shippingAddress: z.string().trim().min(5, "Shipping address is required").max(200),
  promoCode: z.string().trim().max(32).optional(),
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1),
        variantName: z.string().trim().min(1).max(80),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .min(1, "Order must contain at least one item")
    .max(50),
});

export const listOrdersQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export type CreateOrderInput = z.infer<typeof createOrderSchema>;
export type ListOrdersQuery = z.infer<typeof listOrdersQuerySchema>;
