import { Transform } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

import { trimOrUndefined } from '../../common/utils/transform.util';
import { IsCloudinaryPublicId, IsImageUrl } from '../../common/validators/image.decorator';
import { MoneyField } from '../../common/validators/money.decorator';
import { CountedQuantityField } from '../../common/validators/quantity.decorator';
import { v } from '../../common/i18n/message.helper';
import { TranslationField } from '../../common/validators/translation.decorator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const toInt = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;

export class CreateProductDto {
  @TranslationField(200, 'validation.nameTooLong200', 'nameAr')
  name?: string;

  @TranslationField(200, 'validation.nameTooLong200')
  nameAr?: string;

  @IsUUID('4', { message: v('validation.categoryInvalid') })
  categoryId!: string;

  /**
   * Short human reference printed on the WhatsApp enquiry (e.g. `SCH-16A-1P`).
   * Optional, and unrelated to barcodes — this shop does not use them.
   *
   * A blank value is normalised to `undefined` rather than stored as `""`: the column
   * is unique, so two products saved with an empty code would collide on the second
   * save. See `common/utils/transform.util.ts`.
   */
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(60, { message: v('validation.skuTooLong') })
  sku?: string;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(100, { message: v('validation.brandTooLong') })
  brand?: string;

  @TranslationField(4000, 'validation.descriptionTooLong4000', 'descriptionAr')
  description?: string;

  @TranslationField(4000, 'validation.descriptionTooLong4000')
  descriptionAr?: string;

  @TranslationField(20, 'validation.unitTooLong', 'unitAr')
  unit?: string;

  @TranslationField(20, 'validation.unitTooLong')
  unitAr?: string;

  /** The cost basis. Used for inventory valuation and for COGS of future sales. */
  @MoneyField({ allowZero: true, scale: 4 })
  costPrice!: string;

  @MoneyField()
  sellingPrice!: string;

  @IsOptional()
  @Transform(toInt)
  @IsInt({ message: v('validation.minimumStockInt') })
  @Min(0, { message: v('validation.minimumStockMin') })
  minimumStock?: number;

  @IsOptional()
  @IsBoolean({ message: v('validation.isActiveBoolean') })
  isActive?: boolean;

  /**
   * Stock the owner already has on the shelf when the product is first entered.
   *
   * Recorded as an `OPENING_STOCK` movement so the product's history starts from
   * a real event rather than from a bare number, and so the ledger explains the
   * quantity the system reports on day one. `costPrice` is the cost basis of
   * that opening stock.
   */
  @IsOptional()
  @CountedQuantityField()
  openingStockQuantity?: number;
}

export class UpdateProductDto {
  @TranslationField(200, 'validation.nameTooLong200')
  name?: string;

  @TranslationField(200, 'validation.nameTooLong200')
  nameAr?: string;

  @IsOptional()
  @IsUUID('4', { message: v('validation.categoryInvalid') })
  categoryId?: string;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(60)
  sku?: string;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(100)
  brand?: string;

  @TranslationField(4000, 'validation.descriptionTooLong4000')
  description?: string;

  @TranslationField(4000, 'validation.descriptionTooLong4000')
  descriptionAr?: string;

  @TranslationField(20, 'validation.unitTooLong')
  unit?: string;

  @TranslationField(20, 'validation.unitTooLong')
  unitAr?: string;

  /**
   * Editing the cost basis is allowed, and deliberately does **not** touch
   * historical sales: every sale line stores the cost that applied at the time
   * (see `SaleItem.unitCostAtSale`). Changing it here affects inventory
   * valuation and the COGS of *future* sales only.
   */
  @IsOptional()
  @MoneyField({ allowZero: true, scale: 4 })
  costPrice?: string;

  /** Compare the last displayed basis under the stock lock before editing it. */
  @IsOptional()
  @MoneyField({ allowZero: true, scale: 4 })
  expectedCostPrice?: string;

  @IsOptional()
  @MoneyField()
  sellingPrice?: string;

  @IsOptional()
  @Transform(toInt)
  @IsInt({ message: v('validation.minimumStockInt') })
  @Min(0, { message: v('validation.minimumStockMin') })
  minimumStock?: number;

  @IsOptional()
  @IsBoolean({ message: v('validation.isActiveBoolean') })
  isActive?: boolean;
}

export class AddProductImageDto {
  @Transform(trim)
  @IsImageUrl()
  imageUrl!: string;

  /** Cloudinary public id, when the image came from `POST /admin/uploads/image`. */
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsCloudinaryPublicId()
  publicId?: string;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class ReorderProductImagesDto {
  @IsArray()
  @IsUUID('4', { each: true, message: v('validation.imageIdsInvalid') })
  imageIds!: string[];
}

export class UpdateProductImageDto {
  @IsOptional()
  @Transform(toInt)
  @IsInt()
  @Min(0)
  sortOrder?: number;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

/**
 * Replace the file behind an existing image, keeping its slot.
 *
 * Distinct from delete-then-add because the image keeps its id, its position and
 * its `isPrimary` flag — which is what "replace this picture" means to the owner.
 * The stored asset the replacement supersedes is deleted by the service.
 */
export class ReplaceProductImageDto {
  @Transform(trim)
  @IsImageUrl()
  imageUrl!: string;

  /** Cloudinary public id of the replacement; omitted for an external URL. */
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsCloudinaryPublicId()
  publicId?: string;
}
