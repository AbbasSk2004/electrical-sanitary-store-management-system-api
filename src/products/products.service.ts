import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StockMovementType } from '@prisma/client';

import { STOCK_REFERENCE_TYPES } from '../common/constants/stock.constants';
import {
  localizedDescription,
  localizedFor,
  localizedName,
  localizedUnit,
} from '../common/i18n/localize';
import { msg } from '../common/i18n/message.helper';
import {
  buildPaginatedResult,
  PaginatedResult,
  paginationSkip,
} from '../common/dto/pagination.dto';
import { generateUniqueSlug } from '../common/utils/slug.util';
import { deriveStockStatus } from '../common/utils/stock-status.util';
import { validateTranslationPatch } from '../common/validators/translation.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { StockLedgerService } from '../inventory/stock-ledger.service';
import { ImageStorageService } from '../uploads/image-storage.service';
import {
  AddProductImageDto,
  CreateProductDto,
  ReorderProductImagesDto,
  ReplaceProductImageDto,
  UpdateProductDto,
  UpdateProductImageDto,
} from './dto/product.dto';
import { ListProductsQueryDto, ProductOptionsQueryDto } from './dto/list-products-query.dto';
import {
  ProductDetail,
  ProductImageItem,
  ProductListItem,
  ProductOption,
} from './dto/product-response.dto';

/**
 * The product fields every admin list/detail read starts from.
 *
 * A single `satisfies Prisma.ProductSelect` constant means an accidental
 * `include` cannot leak a field into a response by default, and TypeScript
 * checks the mapper below against exactly this shape.
 */
const PRODUCT_LIST_SELECT = {
  id: true,
  name: true,
  nameAr: true,
  slug: true,
  sku: true,
  brand: true,
  unit: true,
  unitAr: true,
  isActive: true,
  costPrice: true,
  sellingPrice: true,
  stockQuantity: true,
  minimumStock: true,
  createdAt: true,
  updatedAt: true,
  category: { select: { id: true, name: true, nameAr: true } },
  images: {
    select: { imageUrl: true },
    orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
    take: 1,
  },
  _count: {
    select: {
      purchaseItems: true,
      saleItems: true,
      purchaseReturnItems: true,
      saleReturnItems: true,
      stockMovements: true,
    },
  },
} satisfies Prisma.ProductSelect;

const PRODUCT_DETAIL_SELECT = {
  ...PRODUCT_LIST_SELECT,
  description: true,
  descriptionAr: true,
  images: {
    select: { id: true, imageUrl: true, publicId: true, sortOrder: true, isPrimary: true },
    orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
  },
} satisfies Prisma.ProductSelect;

/**
 * Product catalogue management.
 *
 * Two rules shape everything here:
 *
 *   1. **Stock is not a product field.** Creating a product with opening stock
 *      goes through `StockLedgerService` inside the same transaction, so the
 *      ledger and the cached quantity can never disagree. Editing a product never
 *      touches stock — that is what adjustments, purchases and sales are for.
 *
 *   2. **History is not editable.** A product that appears on a purchase, sale or
 *      return cannot be deleted, only deactivated. Historical documents must keep
 *      pointing at a row that exists.
 */
@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockLedger: StockLedgerService,
    private readonly imageStorage: ImageStorageService,
  ) {}

  /**
   * Create a product, optionally with the stock already on the shelf.
   *
   * Transactional because "create the product" and "record where its opening
   * quantity came from" are one event: a product saved without its opening-stock
   * movement would report a quantity with no explanation in the ledger.
   */
  async create(dto: CreateProductDto, actorAdminId?: string): Promise<ProductDetail> {
    const category = await this.prisma.category.findUnique({
      where: { id: dto.categoryId },
      select: { id: true, isActive: true },
    });

    if (!category) {
      throw new BadRequestException(msg('product.categoryMissing'));
    }

    if (dto.sku) {
      await this.assertSkuIsFree(dto.sku);
    }

    const openingQuantity = dto.openingStockQuantity ?? 0;

    const productId = await this.prisma.$transaction(async (tx) => {
      const slug = await generateUniqueSlug(
        localizedFor('en', dto.name, dto.nameAr),
        async (candidate) => (await tx.product.count({ where: { slug: candidate } })) > 0,
        'product',
      );

      const product = await tx.product.create({
        data: {
          name: dto.name || '',
          nameAr: dto.nameAr || null,
          slug,
          // `dto.sku` is already `undefined` for a blank value (see the DTO), so this
          // is a belt-and-braces guard against storing an empty unique code — two
          // products with `sku = ''` would collide on the unique index.
          sku: dto.sku && dto.sku.length > 0 ? dto.sku : null,
          categoryId: dto.categoryId,
          brand: dto.brand ?? null,
          description: dto.description || null,
          descriptionAr: dto.descriptionAr || null,
          unit: dto.unit || '',
          unitAr: dto.unitAr || null,
          costPrice: dto.costPrice,
          sellingPrice: dto.sellingPrice,
          minimumStock: dto.minimumStock ?? 0,
          isActive: dto.isActive ?? true,
          stockQuantity: 0,
        },
        select: { id: true },
      });

      if (openingQuantity > 0) {
        await this.stockLedger.increaseStock(tx, {
          productId: product.id,
          type: StockMovementType.OPENING_STOCK,
          actorAdminId,
          quantity: openingQuantity,
          referenceType: STOCK_REFERENCE_TYPES.product,
          referenceId: product.id,
          reason: msg('inventory.openingStockReason'),
        });
      }

      return product.id;
    });

    return this.findOne(productId);
  }

  async findAll(query: ListProductsQueryDto): Promise<PaginatedResult<ProductListItem>> {
    const where = this.buildListFilter(query);

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.product.findMany({
        where,
        select: PRODUCT_LIST_SELECT,
        orderBy: this.buildOrderBy(query),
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

  /**
   * Compact list for the line pickers in the sale and purchase forms.
   *
   * Bounded to 25 rows: a picker is a search box, not a catalogue browser, and a
   * list that grows without limit is how a fast form becomes a slow one. The
   * caller passes `search` to narrow it.
   */
  async findOptions(query: ProductOptionsQueryDto): Promise<ProductOption[]> {
    const where: Prisma.ProductWhereInput = {
      ...(query.includeInactive ? {} : { isActive: true }),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search } },
              { nameAr: { contains: query.search } },
              { sku: { contains: query.search } },
              { brand: { contains: query.search } },
            ],
          }
        : {}),
    };

    const rows = await this.prisma.product.findMany({
      where,
      select: {
        id: true,
        name: true,
        nameAr: true,
        sku: true,
        unit: true,
        unitAr: true,
        costPrice: true,
        sellingPrice: true,
        stockQuantity: true,
        isActive: true,
      },
      orderBy: { name: 'asc' },
      take: 25,
    });

    return rows.map((row) => ({
      id: row.id,
      name: localizedName(row),
      sku: row.sku,
      unit: localizedUnit(row),
      costPrice: row.costPrice.toString(),
      sellingPrice: row.sellingPrice.toString(),
      stockQuantity: row.stockQuantity,
      isActive: row.isActive,
    }));
  }

  async findOne(id: string): Promise<ProductDetail> {
    const product = await this.prisma.product.findUnique({
      where: { id },
      select: PRODUCT_DETAIL_SELECT,
    });

    if (!product) {
      throw new NotFoundException(msg('notFound.product'));
    }

    return {
      ...this.toListItem(product),
      description: localizedDescription(product),
      descriptionEn: product.description,
      descriptionAr: product.descriptionAr,
      images: product.images,
    };
  }

  async update(id: string, dto: UpdateProductDto): Promise<ProductDetail> {
    await this.prisma.$transaction(async (tx) => {
      const [existing] = await this.stockLedger.lockProductsForStockChange(tx, [id]);
      if (!existing) throw new NotFoundException(msg('notFound.product'));
      if (
        dto.costPrice !== undefined &&
        typeof dto.expectedCostPrice === 'string' &&
        !existing.costPrice.eq(dto.expectedCostPrice)
      ) {
        throw new ConflictException(msg('product.costChanged'));
      }

      if (dto.categoryId) {
        const category = await tx.category.findUnique({
          where: { id: dto.categoryId },
          select: { id: true },
        });
        if (!category) {
          throw new BadRequestException(msg('product.categoryMissing'));
        }
      }

      if (dto.sku && dto.sku !== existing.sku) {
        await this.assertSkuIsFree(dto.sku, id, tx);
      }

      validateTranslationPatch(['name', 'unit'], dto, existing);
      if (dto.description !== undefined || dto.descriptionAr !== undefined) {
        const description = await tx.product.findUniqueOrThrow({
          where: { id },
          select: { description: true, descriptionAr: true },
        });
        validateTranslationPatch(['description'], dto, description);
      }

      // Public links are based on the same name in either interface language.
      const name = localizedFor('en', dto.name ?? existing.name, dto.nameAr ?? existing.nameAr);
      const slug =
        name !== localizedFor('en', existing.name, existing.nameAr)
          ? await generateUniqueSlug(
              name,
              async (candidate) =>
                (await tx.product.count({ where: { slug: candidate, id: { not: id } } })) > 0,
              'product',
            )
          : undefined;

      await tx.product.update({
        where: { id },
        data: {
          ...(dto.name === undefined ? {} : { name: dto.name }),
          ...(dto.nameAr === undefined ? {} : { nameAr: dto.nameAr || null }),
          ...(slug === undefined ? {} : { slug }),
          ...(dto.sku === undefined ? {} : { sku: dto.sku.length > 0 ? dto.sku : null }),
          ...(dto.categoryId === undefined ? {} : { categoryId: dto.categoryId }),
          ...(dto.brand === undefined ? {} : { brand: dto.brand || null }),
          ...(dto.description === undefined ? {} : { description: dto.description || null }),
          ...(dto.descriptionAr === undefined ? {} : { descriptionAr: dto.descriptionAr || null }),
          ...(dto.unit === undefined ? {} : { unit: dto.unit }),
          ...(dto.unitAr === undefined ? {} : { unitAr: dto.unitAr || null }),
          // Never touches `stockQuantity` — see the class comment.
          ...(dto.costPrice === undefined ? {} : { costPrice: dto.costPrice }),
          ...(dto.sellingPrice === undefined ? {} : { sellingPrice: dto.sellingPrice }),
          ...(dto.minimumStock === undefined ? {} : { minimumStock: dto.minimumStock }),
          ...(dto.isActive === undefined ? {} : { isActive: dto.isActive }),
        },
      });
    });

    return this.findOne(id);
  }

  /** Only unused catalogue entries can be removed. History survives deactivation. */
  async remove(id: string): Promise<{ deleted: true; id: string }> {
    const images = await this.prisma.$transaction(async (tx) => {
      const [product] = await this.stockLedger.lockProductsForStockChange(tx, [id]);
      if (!product) throw new NotFoundException(msg('notFound.product'));
      const { _count, images } = await tx.product.findUniqueOrThrow({
        where: { id },
        select: {
          _count: PRODUCT_LIST_SELECT._count,
          images: { select: { publicId: true } },
        },
      });
      if (Object.values(_count).some((count) => count > 0) || product.stockQuantity !== 0) {
        throw new ConflictException(msg('product.deleteBlocked', { name: localizedName(product) }));
      }
      // Images cascade, document and movement references use RESTRICT.
      await tx.product.delete({ where: { id } });
      return images;
    });

    // Provider cleanup happens after the database is consistent: a failure here
    // leaves an orphaned asset, not a half-deleted product.
    await Promise.all(images.map((image) => this.imageStorage.delete(image.publicId)));

    return { deleted: true, id };
  }

  // ── Images ────────────────────────────────────────────────────────────────

  async addImage(productId: string, dto: AddProductImageDto): Promise<ProductImageItem> {
    await this.assertProductExists(productId);

    return this.prisma.$transaction(async (tx) => {
      const count = await tx.productImage.count({ where: { productId } });
      const makePrimary = dto.isPrimary ?? count === 0;

      if (makePrimary) {
        await tx.productImage.updateMany({
          where: { productId },
          data: { isPrimary: false },
        });
      }

      return tx.productImage.create({
        data: {
          productId,
          imageUrl: dto.imageUrl,
          publicId: dto.publicId ?? null,
          sortOrder: count,
          isPrimary: makePrimary,
        },
        select: { id: true, imageUrl: true, publicId: true, sortOrder: true, isPrimary: true },
      });
    });
  }

  /** Reorder every image in one call — a drag-and-drop reorder is a whole-list edit. */
  async reorderImages(
    productId: string,
    dto: ReorderProductImagesDto,
  ): Promise<ProductImageItem[]> {
    await this.assertProductExists(productId);

    const images = await this.prisma.productImage.findMany({
      where: { productId },
      select: { id: true },
    });

    const known = new Set(images.map((image) => image.id));
    const unknown = dto.imageIds.filter((imageId) => !known.has(imageId));

    if (unknown.length > 0) {
      throw new BadRequestException(msg('product.imageNotOwned'));
    }

    await this.prisma.$transaction(
      dto.imageIds.map((imageId, index) =>
        this.prisma.productImage.update({
          where: { id: imageId },
          data: { sortOrder: index },
        }),
      ),
    );

    return this.listImages(productId);
  }

  async updateImage(
    productId: string,
    imageId: string,
    dto: UpdateProductImageDto,
  ): Promise<ProductImageItem> {
    await this.assertImageBelongsToProduct(productId, imageId);

    return this.prisma.$transaction(async (tx) => {
      if (dto.isPrimary === true) {
        await tx.productImage.updateMany({ where: { productId }, data: { isPrimary: false } });
      }

      return tx.productImage.update({
        where: { id: imageId },
        data: {
          ...(dto.sortOrder === undefined ? {} : { sortOrder: dto.sortOrder }),
          ...(dto.isPrimary === undefined ? {} : { isPrimary: dto.isPrimary }),
        },
        select: { id: true, imageUrl: true, publicId: true, sortOrder: true, isPrimary: true },
      });
    });
  }

  /**
   * Swap the file behind an existing image, keeping the image's slot.
   *
   * The database is repointed first and the superseded asset is deleted
   * afterwards. That order is deliberate: a failed provider delete leaves one
   * orphan in Cloudinary (which the service logs), whereas deleting first would
   * leave the product showing an image that no longer exists.
   */
  async replaceImage(
    productId: string,
    imageId: string,
    dto: ReplaceProductImageDto,
  ): Promise<ProductImageItem> {
    const existing = await this.assertImageBelongsToProduct(productId, imageId);

    const updated = await this.prisma.productImage.update({
      where: { id: imageId },
      data: {
        imageUrl: dto.imageUrl,
        publicId: dto.publicId && dto.publicId.length > 0 ? dto.publicId : null,
      },
      select: { id: true, imageUrl: true, publicId: true, sortOrder: true, isPrimary: true },
    });

    if (existing.publicId && existing.publicId !== updated.publicId) {
      await this.imageStorage.delete(existing.publicId);
    }

    return updated;
  }

  async removeImage(productId: string, imageId: string): Promise<{ deleted: true; id: string }> {
    const image = await this.assertImageBelongsToProduct(productId, imageId);

    await this.prisma.productImage.delete({ where: { id: imageId } });

    // If the primary image went away, promote the next one so the storefront
    // never shows a product card with no picture while others exist.
    if (image.isPrimary) {
      const next = await this.prisma.productImage.findFirst({
        where: { productId },
        orderBy: { sortOrder: 'asc' },
        select: { id: true },
      });

      if (next) {
        await this.prisma.productImage.update({
          where: { id: next.id },
          data: { isPrimary: true },
        });
      }
    }

    await this.imageStorage.delete(image.publicId);

    return { deleted: true, id: imageId };
  }

  private async listImages(productId: string): Promise<ProductImageItem[]> {
    return this.prisma.productImage.findMany({
      where: { productId },
      select: { id: true, imageUrl: true, publicId: true, sortOrder: true, isPrimary: true },
      orderBy: [{ isPrimary: 'desc' }, { sortOrder: 'asc' }],
    });
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  private buildListFilter(query: ListProductsQueryDto): Prisma.ProductWhereInput {
    return {
      ...(query.isActive === undefined ? {} : { isActive: query.isActive }),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
      ...(query.search
        ? {
            OR: [
              { name: { contains: query.search } },
              { nameAr: { contains: query.search } },
              { sku: { contains: query.search } },
              { brand: { contains: query.search } },
            ],
          }
        : {}),
      ...this.stockStatusFilter(query.stockStatus),
    };
  }

  private buildOrderBy(
    query: ListProductsQueryDto,
  ): Prisma.ProductOrderByWithRelationInput | Prisma.ProductOrderByWithRelationInput[] {
    const direction = query.sortOrder ?? 'asc';

    switch (query.sortBy) {
      case 'stockQuantity':
        return [{ stockQuantity: direction }, { name: 'asc' }];
      case 'sellingPrice':
        return [{ sellingPrice: direction }, { name: 'asc' }];
      case 'costPrice':
        return [{ costPrice: direction }, { name: 'asc' }];
      case 'createdAt':
        return [{ createdAt: query.sortOrder ?? 'desc' }, { name: 'asc' }];
      case 'name':
        return [{ name: direction }];
      default:
        // Newest first: what the owner just added is what they look for next.
        return [{ createdAt: 'desc' }, { name: 'asc' }];
    }
  }

  /** Mirrors the inventory module's filter — same rules, same field reference. */
  private stockStatusFilter(status?: string): Prisma.ProductWhereInput {
    if (status === 'out_of_stock') {
      return { stockQuantity: { lte: 0 } };
    }
    if (status === 'low_stock') {
      return { stockQuantity: { gt: 0, lte: this.prisma.product.fields.minimumStock } };
    }
    if (status === 'in_stock') {
      return { stockQuantity: { gt: this.prisma.product.fields.minimumStock } };
    }
    return {};
  }

  private async assertProductExists(productId: string): Promise<void> {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      select: { id: true },
    });

    if (!product) {
      throw new NotFoundException(msg('notFound.product'));
    }
  }

  private async assertImageBelongsToProduct(
    productId: string,
    imageId: string,
  ): Promise<{ id: string; publicId: string | null; isPrimary: boolean }> {
    const image = await this.prisma.productImage.findFirst({
      where: { id: imageId, productId },
      select: { id: true, publicId: true, isPrimary: true },
    });

    if (!image) {
      throw new NotFoundException(msg('notFound.productImage'));
    }

    return image;
  }

  private async assertSkuIsFree(
    sku: string,
    excludeId?: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<void> {
    const match = await db.product.findUnique({
      where: { sku },
      select: { id: true },
    });

    if (match && match.id !== excludeId) {
      throw new ConflictException(msg('product.skuTaken', { sku }));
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
    isActive: boolean;
    costPrice: Prisma.Decimal;
    sellingPrice: Prisma.Decimal;
    stockQuantity: number;
    minimumStock: number;
    createdAt: Date;
    updatedAt: Date;
    category: { id: string; name: string; nameAr: string | null } | null;
    images: Array<{ imageUrl: string }>;
    _count: {
      purchaseItems: number;
      saleItems: number;
      purchaseReturnItems: number;
      saleReturnItems: number;
      stockMovements: number;
    };
  }): ProductListItem {
    const { _count } = product;

    return {
      id: product.id,
      name: localizedName(product),
      nameEn: product.name,
      nameAr: product.nameAr,
      slug: product.slug,
      sku: product.sku,
      brand: product.brand,
      unit: localizedUnit(product),
      unitEn: product.unit,
      unitAr: product.unitAr,
      isActive: product.isActive,
      category: product.category
        ? {
            id: product.category.id,
            name: localizedName(product.category),
            nameAr: product.category.nameAr,
          }
        : null,
      costPrice: product.costPrice.toString(),
      sellingPrice: product.sellingPrice.toString(),
      stockQuantity: product.stockQuantity,
      minimumStock: product.minimumStock,
      stockStatus: deriveStockStatus(product.stockQuantity, product.minimumStock),
      primaryImageUrl: product.images[0]?.imageUrl ?? null,
      hasTransactions:
        _count.purchaseItems +
          _count.saleItems +
          _count.purchaseReturnItems +
          _count.saleReturnItems +
          _count.stockMovements >
        0,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
    };
  }
}
