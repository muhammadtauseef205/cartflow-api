import { z } from "zod";

export const listProductsQuerySchema = z.object({
  category: z.string().trim().max(40).optional(),
  search: z.string().trim().max(80).optional(),
  inStock: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  sort: z
    .enum(["featured", "price-asc", "price-desc", "rating"])
    .default("featured"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
});

export const productIdParamSchema = z.object({
  id: z.string().trim().min(1).max(100),
});

export const cartQuoteBodySchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().trim().min(1),
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .min(1, "Cart must include at least one item")
    .max(50),
  promoCode: z.string().trim().max(32).optional(),
});

export const updateProductAdminSchema = z
  .object({
    price: z.number().positive().max(100000).optional(),
    inStock: z.boolean().optional(),
    badge: z.string().trim().max(40).nullable().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update",
  });

export type ListProductsQuery = z.infer<typeof listProductsQuerySchema>;
export type CartQuoteBody = z.infer<typeof cartQuoteBodySchema>;
export type UpdateProductAdminInput = z.infer<typeof updateProductAdminSchema>;
