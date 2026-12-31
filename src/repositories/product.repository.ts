import type { Prisma } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export interface ProductVariant {
  name: string;
  hex: string;
}

export interface ProductSpec {
  label: string;
  value: string;
}

export interface ProductRecord {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  category: string;
  price: number;
  compareAtPrice?: number | null;
  rating: number;
  reviewCount: number;
  inStock: boolean;
  badge?: string | null;
  artwork: string;
  variants: ProductVariant[];
  description: string;
  specs: ProductSpec[];
  tags: string[];
}

export interface PromoCodeRecord {
  code: string;
  label: string;
  type: "PERCENT" | "SHIPPING";
  value: number;
  minSubtotal?: number | null;
  active: boolean;
}

export interface ProductFilterOptions {
  category?: string;
  search?: string;
  inStock?: boolean;
  minPrice?: number;
  maxPrice?: number;
  sort?: "featured" | "price-asc" | "price-desc" | "rating";
  page: number;
  limit: number;
}

export interface PaginatedProductsResult {
  items: ProductRecord[];
  total: number;
}

export interface IProductRepository {
  findAll(filters: ProductFilterOptions): Promise<PaginatedProductsResult>;
  findById(id: string): Promise<ProductRecord | null>;
  findByIds(ids: string[]): Promise<ProductRecord[]>;
  findPromoCode(code: string): Promise<PromoCodeRecord | null>;
  updateAdminFields(
    id: string,
    data: { price?: number; inStock?: boolean; badge?: string | null },
  ): Promise<ProductRecord | null>;
}

function mapProduct(row: {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  category: string;
  price: number;
  compareAtPrice: number | null;
  rating: number;
  reviewCount: number;
  inStock: boolean;
  badge: string | null;
  artwork: string;
  variants: Prisma.JsonValue;
  description: string;
  specs: Prisma.JsonValue;
  tags: string[];
}): ProductRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    category: row.category,
    price: row.price,
    compareAtPrice: row.compareAtPrice,
    rating: row.rating,
    reviewCount: row.reviewCount,
    inStock: row.inStock,
    badge: row.badge,
    artwork: row.artwork,
    variants: Array.isArray(row.variants)
      ? (row.variants as unknown as ProductVariant[])
      : [],
    description: row.description,
    specs: Array.isArray(row.specs)
      ? (row.specs as unknown as ProductSpec[])
      : [],
    tags: row.tags,
  };
}

export class PrismaProductRepository implements IProductRepository {
  async findAll(filters: ProductFilterOptions): Promise<PaginatedProductsResult> {
    const where: Prisma.ProductWhereInput = {};

    if (filters.category && filters.category.toLowerCase() !== "all") {
      where.category = { equals: filters.category, mode: "insensitive" };
    }

    if (filters.inStock !== undefined) {
      where.inStock = filters.inStock;
    }

    if (filters.minPrice !== undefined || filters.maxPrice !== undefined) {
      where.price = {
        ...(filters.minPrice !== undefined ? { gte: filters.minPrice } : {}),
        ...(filters.maxPrice !== undefined ? { lte: filters.maxPrice } : {}),
      };
    }

    if (filters.search && filters.search.trim().length > 0) {
      const q = filters.search.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { tagline: { contains: q, mode: "insensitive" } },
        { description: { contains: q, mode: "insensitive" } },
        { tags: { has: q.toLowerCase() } },
      ];
    }

    let orderBy: Prisma.ProductOrderByWithRelationInput[] = [
      { reviewCount: "desc" },
      { name: "asc" },
    ];
    if (filters.sort === "price-asc") {
      orderBy = [{ price: "asc" }];
    } else if (filters.sort === "price-desc") {
      orderBy = [{ price: "desc" }];
    } else if (filters.sort === "rating") {
      orderBy = [{ rating: "desc" }, { reviewCount: "desc" }];
    }

    const skip = (filters.page - 1) * filters.limit;

    const [rows, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy,
        skip,
        take: filters.limit,
      }),
      prisma.product.count({ where }),
    ]);

    return {
      items: rows.map(mapProduct),
      total,
    };
  }

  async findById(id: string): Promise<ProductRecord | null> {
    const row = await prisma.product.findFirst({
      where: { OR: [{ id }, { slug: id }] },
    });
    return row ? mapProduct(row) : null;
  }

  async findByIds(ids: string[]): Promise<ProductRecord[]> {
    const rows = await prisma.product.findMany({
      where: { OR: [{ id: { in: ids } }, { slug: { in: ids } }] },
    });
    return rows.map(mapProduct);
  }

  async findPromoCode(code: string): Promise<PromoCodeRecord | null> {
    const normalized = code.trim().toUpperCase();
    const row = await prisma.promoCode.findFirst({
      where: { code: normalized, active: true },
    });
    if (!row) return null;
    return {
      code: row.code,
      label: row.label,
      type: row.type,
      value: row.value,
      minSubtotal: row.minSubtotal,
      active: row.active,
    };
  }

  async updateAdminFields(
    id: string,
    data: { price?: number; inStock?: boolean; badge?: string | null },
  ): Promise<ProductRecord | null> {
    const existing = await prisma.product.findUnique({ where: { id } });
    if (!existing) return null;
    const updated = await prisma.product.update({
      where: { id },
      data,
    });
    return mapProduct(updated);
  }
}

export const productRepository: IProductRepository = new PrismaProductRepository();
