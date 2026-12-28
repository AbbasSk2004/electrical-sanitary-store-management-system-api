import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

import { toNumberOrUndefined, trimOrUndefined } from '../../common/utils/transform.util';
import { v } from '../../common/i18n/message.helper';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateCategoryDto {
  @Transform(trim)
  @IsString({ message: v('validation.nameMustBeString') })
  // Rejects a name that is empty or only whitespace — the `Transform` above has
  // already trimmed it, so `"   "` arrives here as `""`.
  @IsNotEmpty({ message: v('validation.nameRequired') })
  @MaxLength(100, { message: v('validation.nameTooLong100') })
  name!: string;

  /** Arabic translation of the name (optional; falls back to `name`). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100, { message: v('validation.nameTooLong100') })
  nameAr?: string;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(2000, { message: v('validation.descriptionTooLong2000') })
  description?: string;

  /** Arabic translation of the description (optional). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(2000, { message: v('validation.descriptionTooLong2000') })
  descriptionAr?: string;

  /** Optional category image. Images are stored in object storage; only the URL is persisted. */
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(500, { message: v('validation.imageUrlTooLong') })
  imageUrl?: string;

  /** Sets the display order on the storefront; lower comes first. */
  @IsOptional()
  @Transform(toNumberOrUndefined)
  @IsInt({ message: v('validation.sortOrderInt') })
  @Min(0, { message: v('validation.sortOrderMin') })
  sortOrder?: number;

  @IsOptional()
  @IsBoolean({ message: v('validation.isActiveBoolean') })
  isActive?: boolean;
}
