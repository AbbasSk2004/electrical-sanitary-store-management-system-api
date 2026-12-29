import { OmitType } from '@nestjs/swagger';

import { TranslationField } from '../../common/validators/translation.decorator';
import { CreateCategoryDto } from './create-category.dto';

/** On a partial update, validate each pair against the stored translations. */
export class UpdateCategoryDto extends OmitType(CreateCategoryDto, ['name', 'description']) {
  @TranslationField(100, 'validation.nameTooLong100')
  name?: string;

  @TranslationField(2000, 'validation.descriptionTooLong2000')
  description?: string;
}
