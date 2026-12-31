import { AppError } from "../errors/AppError.js";
import {
  cartRepository,
  type ICartRepository,
} from "../repositories/cart.repository.js";
import {
  type IProductRepository,
  productRepository,
} from "../repositories/product.repository.js";
import type { UpsertCartItemInput } from "../schemas/cart.schema.js";
import {
  FREE_SHIPPING_THRESHOLD,
  STANDARD_SHIPPING_FEE,
  TAX_RATE,
} from "./product.service.js";

export class CartService {
  constructor(
    private readonly carts: ICartRepository,
    private readonly products: IProductRepository,
  ) {}

  async getCart(userId: string) {
    const items = await this.carts.getItemsByUserId(userId);
    const formatted = items.map((item) => ({
      id: item.id,
      productId: item.productId,
      name: item.product.name,
      category: item.product.category,
      artwork: item.product.artwork,
      variantName: item.variantName,
      unitPrice: item.product.price,
      quantity: item.quantity,
      inStock: item.product.inStock,
      lineTotal: Number((item.product.price * item.quantity).toFixed(2)),
    }));

    const subtotal = Number(
      formatted.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2),
    );
    const shipping =
      subtotal === 0 || subtotal >= FREE_SHIPPING_THRESHOLD
        ? 0
        : STANDARD_SHIPPING_FEE;
    const tax = Number((subtotal * TAX_RATE).toFixed(2));
    const total = Number((subtotal + shipping + tax).toFixed(2));

    return {
      items: formatted,
      itemCount: formatted.reduce((sum, item) => sum + item.quantity, 0),
      pricing: {
        subtotal,
        shipping,
        tax,
        total,
        freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
      },
    };
  }

  async upsertItem(userId: string, input: UpsertCartItemInput) {
    const product = await this.products.findById(input.productId);
    if (!product) {
      throw AppError.notFound(
        `Product '${input.productId}' was not found`,
        "PRODUCT_NOT_FOUND",
      );
    }
    if (input.quantity > 0 && !product.inStock) {
      throw AppError.conflict(
        `'${product.name}' is currently out of stock`,
        "PRODUCT_OUT_OF_STOCK",
      );
    }

    await this.carts.upsertItem({
      userId,
      productId: product.id,
      variantName: input.variantName,
      quantity: input.quantity,
    });

    return this.getCart(userId);
  }

  async removeItem(userId: string, itemId: string) {
    const removed = await this.carts.removeItem(userId, itemId);
    if (!removed) {
      throw AppError.notFound("Cart item not found", "CART_ITEM_NOT_FOUND");
    }
    return this.getCart(userId);
  }

  async clearCart(userId: string) {
    await this.carts.clearCart(userId);
    return this.getCart(userId);
  }
}

export const cartService = new CartService(cartRepository, productRepository);
