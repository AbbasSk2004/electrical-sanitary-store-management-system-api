import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { MoneyField } from '../../common/validators/money.decorator';
import { v } from '../../common/i18n/message.helper';
import { TranslationField } from '../../common/validators/translation.decorator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateExpenseCategoryDto {
  @TranslationField(100, 'validation.nameTooLong100', 'nameAr')
  @MinLength(2, { message: v('validation.nameTooShort') })
  name?: string;

  @TranslationField(100, 'validation.nameTooLong100')
  @MinLength(2, { message: v('validation.nameTooShort') })
  nameAr?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateExpenseCategoryDto {
  @TranslationField(100, 'validation.nameTooLong100')
  @MinLength(2, { message: v('validation.nameTooShort') })
  name?: string;

  @TranslationField(100, 'validation.nameTooLong100')
  @MinLength(2, { message: v('validation.nameTooShort') })
  nameAr?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class CreateExpenseDto {
  @IsUUID('4', { message: v('validation.expenseCategoryInvalid') })
  expenseCategoryId!: string;

  @MoneyField()
  amount!: string;

  @TranslationField(300, 'validation.descriptionTooLong300', 'descriptionAr')
  @MinLength(2, { message: v('validation.descriptionTooShort') })
  description?: string;

  @TranslationField(300, 'validation.descriptionTooLong300')
  @MinLength(2, { message: v('validation.descriptionTooShort') })
  descriptionAr?: string;

  @IsISO8601({ strict: true }, { message: v('validation.expenseDateIso') })
  expenseDate!: string;
}

export class UpdateExpenseDto {
  @IsOptional()
  @IsUUID('4', { message: v('validation.expenseCategoryInvalid') })
  expenseCategoryId?: string;

  @IsOptional()
  @MoneyField()
  amount?: string;

  @TranslationField(300, 'validation.descriptionTooLong300')
  @MinLength(2, { message: v('validation.descriptionTooShort') })
  description?: string;

  @TranslationField(300, 'validation.descriptionTooLong300')
  @MinLength(2, { message: v('validation.descriptionTooShort') })
  descriptionAr?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.expenseDateIso') })
  expenseDate?: string;
}

export class ListExpensesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID('4', { message: v('validation.expenseCategoryInvalid') })
  expenseCategoryId?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.startDateIso') })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.endDateIso') })
  to?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  search?: string;
}
