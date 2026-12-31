import { prisma } from "../lib/prisma.js";

export interface CartItemWithProduct {
  id: string;
  productId: string;
  variantName: string;
  quantity: number;
  product: {
    id: string;
    name: string;
    price: number;
    category: string;
    artwork: string;
    inStock: boolean;
  };
}

export interface ICartRepository {
  getItemsByUserId(userId: string): Promise<CartItemWithProduct[]>;
  upsertItem(input: {
    userId: string;
    productId: string;
    variantName: string;
    quantity: number;
  }): Promise<void>;
  removeItem(userId: string, itemId: string): Promise<boolean>;
  clearCart(userId: string): Promise<void>;
}

export class PrismaCartRepository implements ICartRepository {
  async getItemsByUserId(userId: string): Promise<CartItemWithProduct[]> {
    // Single eager-loaded query prevents N+1 lookups on cart items -> product details
    const cart = await prisma.cart.findUnique({
      where: { userId },
      include: {
        items: {
          orderBy: { createdAt: "asc" },
          include: {
            product: {
              select: {
                id: true,
                name: true,
                price: true,
                category: true,
                artwork: true,
                inStock: true,
              },
            },
          },
        },
      },
    });

    return cart?.items ?? [];
  }

  async upsertItem(input: {
    userId: string;
    productId: string;
    variantName: string;
    quantity: number;
  }): Promise<void> {
    const cart = await prisma.cart.upsert({
      where: { userId: input.userId },
      update: {},
      create: { userId: input.userId },
    });

    if (input.quantity <= 0) {
      await prisma.cartItem.deleteMany({
        where: {
          cartId: cart.id,
          productId: input.productId,
          variantName: input.variantName,
        },
      });
      return;
    }

    await prisma.cartItem.upsert({
      where: {
        cartId_productId_variantName: {
          cartId: cart.id,
          productId: input.productId,
          variantName: input.variantName,
        },
      },
      update: { quantity: input.quantity },
      create: {
        cartId: cart.id,
        productId: input.productId,
        variantName: input.variantName,
        quantity: input.quantity,
      },
    });
  }

  async removeItem(userId: string, itemId: string): Promise<boolean> {
    const result = await prisma.cartItem.deleteMany({
      where: {
        id: itemId,
        cart: { userId },
      },
    });
    return result.count > 0;
  }

  async clearCart(userId: string): Promise<void> {
    await prisma.cartItem.deleteMany({
      where: { cart: { userId } },
    });
  }
}

export const cartRepository: ICartRepository = new PrismaCartRepository();
