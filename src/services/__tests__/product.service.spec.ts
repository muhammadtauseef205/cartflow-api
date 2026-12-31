import { describe, expect, it } from "vitest";
import { AppError } from "../../errors/AppError.js";
import type {
  IProductRepository,
  ProductRecord,
  PromoCodeRecord,
} from "../../repositories/product.repository.js";
import { ProductService } from "../product.service.js";

const MOCK_PRODUCTS: ProductRecord[] = [
  {
    id: "aether-studio-pro",
    slug: "aether-studio-pro",
    name: "Aether Studio Pro ANC",
    tagline: "Spatial headphones",
    category: "Audio",
    price: 329,
    compareAtPrice: 399,
    rating: 4.9,
    reviewCount: 418,
    inStock: true,
    badge: "Bestseller",
    artwork: "headphones",
    variants: [{ name: "Obsidian Matte", hex: "#1e293b" }],
    description: "Studio ANC headphones",
    specs: [],
    tags: ["audio"],
  },
  {
    id: "glide-ergo-mouse",
    slug: "glide-ergo-mouse",
    name: "Glide Pro Wireless Mouse",
    tagline: "Wireless mouse",
    category: "Workspace",
    price: 89,
    compareAtPrice: null,
    rating: 4.7,
    reviewCount: 185,
    inStock: true,
    badge: null,
    artwork: "mouse",
    variants: [{ name: "Matte Charcoal", hex: "#1f2937" }],
    description: "Productivity mouse",
    specs: [],
    tags: ["mouse"],
  },
  {
    id: "sonic-mini-monitor",
    slug: "sonic-mini-monitor",
    name: "Sonic Cube Studio Speaker",
    tagline: "Studio speaker",
    category: "Audio",
    price: 249,
    compareAtPrice: 289,
    rating: 4.9,
    reviewCount: 98,
    inStock: false,
    badge: "Limited",
    artwork: "speaker",
    variants: [{ name: "Matte Onyx", hex: "#18181b" }],
    description: "Restocking soon",
    specs: [],
    tags: ["speaker"],
  },
];

const MOCK_PROMOS: PromoCodeRecord[] = [
  { code: "FLOW10", label: "10% off", type: "PERCENT", value: 10, minSubtotal: null, active: true },
  { code: "SAVE20", label: "20% off $200+", type: "PERCENT", value: 20, minSubtotal: 200, active: true },
  { code: "FREESHIP", label: "Free shipping", type: "SHIPPING", value: 100, minSubtotal: null, active: true },
];

const mockRepo: IProductRepository = {
  async findAll(filters) {
    const start = (filters.page - 1) * filters.limit;
    return {
      items: MOCK_PRODUCTS.slice(start, start + filters.limit),
      total: MOCK_PRODUCTS.length,
    };
  },
  async findById(id) {
    return MOCK_PRODUCTS.find((p) => p.id === id) ?? null;
  },
  async findByIds(ids) {
    const set = new Set(ids);
    return MOCK_PRODUCTS.filter((p) => set.has(p.id));
  },
  async findPromoCode(code) {
    return MOCK_PROMOS.find((p) => p.code === code.trim().toUpperCase()) ?? null;
  },
  async updateAdminFields() {
    return null;
  },
};

describe("ProductService", () => {
  const service = new ProductService(mockRepo);

  it("returns paginated product metadata", async () => {
    const result = await service.listProducts({ page: 1, limit: 2, sort: "featured" });
    expect(result.items).toHaveLength(2);
    expect(result.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasNextPage: true,
      hasPrevPage: false,
    });
  });

  it("applies SAVE20 promo and free shipping above $150", async () => {
    const quote = await service.calculateCartQuote({
      items: [{ productId: "aether-studio-pro", quantity: 1 }],
      promoCode: "save20",
    });

    expect(quote.appliedPromo?.code).toBe("SAVE20");
    expect(quote.pricing.subtotal).toBe(329);
    expect(quote.pricing.discount).toBe(65.8);
    expect(quote.pricing.shipping).toBe(0);
    expect(quote.pricing.tax).toBe(21.06);
    expect(quote.pricing.total).toBe(284.26);
  });

  it("enforces SAVE20 minimum subtotal requirement", async () => {
    await expect(
      service.calculateCartQuote({
        items: [{ productId: "glide-ergo-mouse", quantity: 1 }],
        promoCode: "SAVE20",
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: "PROMO_MIN_SUBTOTAL_NOT_MET",
    });
  });

  it("waives shipping with FREESHIP below $150 threshold", async () => {
    const quote = await service.calculateCartQuote({
      items: [{ productId: "glide-ergo-mouse", quantity: 1 }],
      promoCode: "FREESHIP",
    });

    expect(quote.pricing.shipping).toBe(0);
    expect(quote.pricing.total).toBe(96.12);
  });

  it("rejects out-of-stock products with 409 conflict", async () => {
    await expect(
      service.calculateCartQuote({
        items: [{ productId: "sonic-mini-monitor", quantity: 1 }],
      }),
    ).rejects.toBeInstanceOf(AppError);

    await expect(
      service.calculateCartQuote({
        items: [{ productId: "sonic-mini-monitor", quantity: 1 }],
      }),
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "PRODUCT_OUT_OF_STOCK",
    });
  });
});
