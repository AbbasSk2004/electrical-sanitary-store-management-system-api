import { Transform } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';

import { toNumberOrUndefined } from '../../common/utils/transform.util';
import { v } from '../../common/i18n/message.helper';
import { TranslationField } from '../../common/validators/translation.decorator';

export class CreateCategoryDto {
  @TranslationField(100, 'validation.nameTooLong100', 'nameAr')
  name?: string;

  @TranslationField(100, 'validation.nameTooLong100')
  nameAr?: string;

  @TranslationField(2000, 'validation.descriptionTooLong2000', 'descriptionAr')
  description?: string;

  @TranslationField(2000, 'validation.descriptionTooLong2000')
  descriptionAr?: string;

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
