import { AppError } from "../errors/AppError.js";
import {
  type IProductRepository,
  type ProductFilterOptions,
  productRepository,
} from "../repositories/product.repository.js";
import type { UpdateProductAdminInput } from "../schemas/product.schema.js";

export const FREE_SHIPPING_THRESHOLD = 150;
export const STANDARD_SHIPPING_FEE = 14;
export const TAX_RATE = 0.08;

export interface CartQuoteLineInput {
  productId: string;
  quantity: number;
}

export interface CartQuoteInput {
  items: CartQuoteLineInput[];
  promoCode?: string;
}

/**
 * Service Layer: Pure business rules & orchestration (zero Express req/res imports).
 */
export class ProductService {
  constructor(private readonly repo: IProductRepository) {}

  async listProducts(filters: ProductFilterOptions) {
    const { items, total } = await this.repo.findAll(filters);
    const totalPages = Math.max(1, Math.ceil(total / filters.limit));

    return {
      items,
      pagination: {
        page: filters.page,
        limit: filters.limit,
        total,
        totalPages,
        hasNextPage: filters.page < totalPages,
        hasPrevPage: filters.page > 1,
      },
    };
  }

  async getProductById(id: string) {
    const product = await this.repo.findById(id);
    if (!product) {
      throw AppError.notFound(`Product '${id}' was not found`, "PRODUCT_NOT_FOUND");
    }
    return product;
  }

  async updateProductAdmin(id: string, input: UpdateProductAdminInput) {
    const updated = await this.repo.updateAdminFields(id, input);
    if (!updated) {
      throw AppError.notFound(`Product '${id}' was not found`, "PRODUCT_NOT_FOUND");
    }
    return updated;
  }

  async calculateCartQuote(input: CartQuoteInput) {
    if (!Array.isArray(input.items) || input.items.length === 0) {
      throw AppError.badRequest(
        "Cart must include at least one item",
        "EMPTY_CART",
      );
    }

    // Batch lookup avoids N+1 queries (1 SQL IN query instead of 1 per cart line)
    const uniqueIds = [...new Set(input.items.map((item) => item.productId))];
    const foundProducts = await this.repo.findByIds(uniqueIds);
    const productMap = new Map(foundProducts.map((p) => [p.id, p]));

    const lineItems = input.items.map((line) => {
      const product = productMap.get(line.productId);
      if (!product) {
        throw AppError.notFound(
          `Product '${line.productId}' does not exist`,
          "PRODUCT_NOT_FOUND",
        );
      }
      if (!product.inStock) {
        throw AppError.conflict(
          `'${product.name}' is currently out of stock`,
          "PRODUCT_OUT_OF_STOCK",
          { productId: product.id },
        );
      }

      return {
        productId: product.id,
        name: product.name,
        unitPrice: product.price,
        quantity: line.quantity,
        lineTotal: Number((product.price * line.quantity).toFixed(2)),
      };
    });

    const subtotal = Number(
      lineItems.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2),
    );

    let discount = 0;
    let appliedPromo: { code: string; label: string } | null = null;
    let freeShippingPromo = false;

    if (input.promoCode && input.promoCode.trim().length > 0) {
      const promo = await this.repo.findPromoCode(input.promoCode);
      if (!promo) {
        throw AppError.badRequest(
          `Promo code '${input.promoCode.trim().toUpperCase()}' is invalid`,
          "INVALID_PROMO_CODE",
        );
      }

      if (promo.minSubtotal && subtotal < promo.minSubtotal) {
        throw AppError.badRequest(
          `Promo code '${promo.code}' requires a minimum subtotal of $${promo.minSubtotal}`,
          "PROMO_MIN_SUBTOTAL_NOT_MET",
          { minSubtotal: promo.minSubtotal, currentSubtotal: subtotal },
        );
      }

      appliedPromo = { code: promo.code, label: promo.label };
      if (promo.type === "PERCENT") {
        discount = Number(((subtotal * promo.value) / 100).toFixed(2));
      } else if (promo.type === "SHIPPING") {
        freeShippingPromo = true;
      }
    }

    const discountedSubtotal = Math.max(
      0,
      Number((subtotal - discount).toFixed(2)),
    );
    const shipping =
      discountedSubtotal >= FREE_SHIPPING_THRESHOLD || freeShippingPromo
        ? 0
        : STANDARD_SHIPPING_FEE;
    const tax = Number((discountedSubtotal * TAX_RATE).toFixed(2));
    const total = Number((discountedSubtotal + shipping + tax).toFixed(2));

    return {
      items: lineItems,
      appliedPromo,
      pricing: {
        subtotal,
        discount,
        shipping,
        tax,
        total,
        freeShippingThreshold: FREE_SHIPPING_THRESHOLD,
      },
    };
  }
}

export const productService = new ProductService(productRepository);
