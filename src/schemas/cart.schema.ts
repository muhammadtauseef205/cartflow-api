import { z } from "zod";

export const upsertCartItemSchema = z.object({
  productId: z.string().trim().min(1, "productId is required"),
  variantName: z.string().trim().min(1, "variantName is required").max(80),
  quantity: z.number().int().min(0).max(99),
});

export const cartItemIdParamSchema = z.object({
  itemId: z.string().trim().min(1),
});

export type UpsertCartItemInput = z.infer<typeof upsertCartItemSchema>;
