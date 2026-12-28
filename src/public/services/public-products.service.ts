import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import {
  buildPaginatedResult,
  PaginatedResult,
  paginationSkip,
} from '../../common/dto/pagination.dto';
import { localizedDescription, localizedName, localizedUnit } from '../../common/i18n/localize';
import { PrismaService } from '../../prisma/prisma.service';
import { PublicProductQueryDto } from '../dto/public-query.dto';
import {
  PublicAvailability,
  PublicProductDetail,
  PublicProductListItem,
  PublicProductSitemapEntry,
} from '../dto/public-response.dto';
import { msg } from '../../common/i18n/message.helper';

/**
 * The **only** select used by the public product API.
 *
 * Written out field by field even though it is longer than sharing the admin
 * select, because that is the point: the public response is defined by inclusion.
 * A column added to `products` tomorrow — a cost, a supplier id, an internal flag
 * — cannot appear here without someone editing this list, and an edit to this list
 * is exactly what a reviewer should be looking at.
 */
const PUBLIC_PRODUCT_SELECT = {
  id: true,
  name: true,
  nameAr: true,
  slug: true,
  sku: true,
  brand: true,
  unit: true,
  unitAr: true,
  description: true,
  descriptionAr: true,
  sellingPrice: true,
  // Read only to derive the availability label, and never returned.
  stockQuantity: true,
  createdAt: true,
  category: { select: { id: true, name: true, nameAr: true, slug: true, isActive: true } },
  images: {
    select: { imageUrl: true, isPrimary: true },
    orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
  },
} satisfies Prisma.ProductSelect;

/**
 * Storefront catalogue reads.
 *
 * A separate service from the admin one on purpose. Reusing `ProductsService` with
 * a "public" flag would put the responsibility for hiding cost prices on every
 * future reader of that method; this service has no `costPrice` in scope at all,
 * so there is nothing to leak.
 */
@Injectable()
export class PublicProductsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Browse the catalogue.
   *
   * Only active products in active categories are visible — a deactivated product
   * or a category the owner has hidden must disappear from the shop window
   * immediately, not merely be hidden in the UI.
   */
  async findAll(query: PublicProductQueryDto): Promise<PaginatedResult<PublicProductListItem>> {
    const where: Prisma.ProductWhereInput = {
      isActive: true,
      category: { isActive: true },
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.categorySlug ? { category: { slug: query.categorySlug, isActive: true } } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search } },
              { nameAr: { contains: query.search } },
              { brand: { contains: query.search } },
              { sku: { contains: query.search } },
              { description: { contains: query.search } },
              { descriptionAr: { contains: query.search } },
            ],
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        select: PUBLIC_PRODUCT_SELECT,
        orderBy: this.buildOrderBy(query.sort),
        skip: paginationSkip(query),
        take: query.pageSize,
      }),
      this.prisma.product.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toListItem(row)),
      total,
      query,
    );
  }

  async findBySlug(slug: string): Promise<PublicProductDetail> {
    const product = await this.prisma.product.findFirst({
      where: { slug, isActive: true, category: { isActive: true } },
      select: PUBLIC_PRODUCT_SELECT,
    });

    if (!product) {
      throw new NotFoundException(msg('notFound.product'));
    }

    return {
      ...this.toListItem(product),
      description: localizedDescription(product),
      images: product.images.map((image) => ({
        imageUrl: image.imageUrl,
        isPrimary: image.isPrimary,
      })),
    };
  }

  /**
   * Slugs for `sitemap.xml`.
   *
   * Bounded at 5,000 entries: a store with more products than that needs a
   * paginated sitemap, and silently returning a truncated one would be worse than
   * the caller noticing. Slugs only — no prices, no stock.
   */
  async findSitemapEntries(): Promise<PublicProductSitemapEntry[]> {
    return this.prisma.product.findMany({
      where: { isActive: true, category: { isActive: true } },
      select: { slug: true, updatedAt: true },
      orderBy: { updatedAt: 'desc' },
      take: 5000,
    });
  }

  private buildOrderBy(
    sort?: string,
  ): Prisma.ProductOrderByWithRelationInput | Prisma.ProductOrderByWithRelationInput[] {
    switch (sort) {
      case 'name':
        return [{ name: 'asc' }];
      case 'price_asc':
        return [{ sellingPrice: 'asc' }, { name: 'asc' }];
      case 'price_desc':
        return [{ sellingPrice: 'desc' }, { name: 'asc' }];
      default:
        return [{ createdAt: 'desc' }, { name: 'asc' }];
    }
  }

  private toListItem(product: {
    id: string;
    name: string;
    nameAr: string | null;
    slug: string;
    sku: string | null;
    brand: string | null;
    unit: string;
    unitAr: string | null;
    sellingPrice: Prisma.Decimal;
    stockQuantity: number;
    category: {
      id: string;
      name: string;
      nameAr: string | null;
      slug: string;
      isActive: boolean;
    } | null;
    images: Array<{ imageUrl: string; isPrimary: boolean }>;
  }): PublicProductListItem {
    return {
      id: product.id,
      name: localizedName(product),
      slug: product.slug,
      sku: product.sku,
      brand: product.brand,
      unit: localizedUnit(product),
      sellingPrice: product.sellingPrice.toFixed(2),
      availability: this.toAvailability(product.stockQuantity),
      category: product.category
        ? {
            id: product.category.id,
            name: localizedName(product.category),
            slug: product.category.slug,
          }
        : null,
      primaryImageUrl:
        product.images.find((image) => image.isPrimary)?.imageUrl ??
        product.images[0]?.imageUrl ??
        null,
    };
  }

  /**
   * Reduce a stock number to a label.
   *
   * The threshold is `1`: anything on the shelf is available, nothing is not. A
   * finer-grained label ("only 2 left") would leak the stock level the owner keeps
   * private, and customers do not need it to decide whether to open WhatsApp.
   */
  private toAvailability(stockQuantity: number): PublicAvailability {
    return stockQuantity > 0 ? 'available' : 'out_of_stock';
  }
}
