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

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateExpenseCategoryDto {
  @Transform(trim)
  @IsString({ message: v('validation.nameMustBeString') })
  @MinLength(2, { message: v('validation.nameTooShort') })
  @MaxLength(100, { message: v('validation.nameTooLong100') })
  name!: string;

  /** Arabic translation of the name (optional; falls back to `name`). */
  @IsOptional()
  @Transform(trim)
  @IsString({ message: v('validation.nameMustBeString') })
  @MaxLength(100, { message: v('validation.nameTooLong100') })
  nameAr?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class UpdateExpenseCategoryDto {
  @IsOptional()
  @Transform(trim)
  @IsString({ message: v('validation.nameMustBeString') })
  @MinLength(2, { message: v('validation.nameTooShort') })
  @MaxLength(100, { message: v('validation.nameTooLong100') })
  name?: string;

  /** Arabic translation of the name; an empty string clears it. */
  @IsOptional()
  @Transform(trim)
  @IsString({ message: v('validation.nameMustBeString') })
  @MaxLength(100, { message: v('validation.nameTooLong100') })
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

  @Transform(trim)
  @IsString({ message: v('validation.descriptionMustBeString') })
  @MinLength(2, { message: v('validation.descriptionTooShort') })
  @MaxLength(300, { message: v('validation.descriptionTooLong300') })
  description!: string;

  /** Arabic translation of the description (optional). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300, { message: v('validation.descriptionTooLong300') })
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

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  description?: string;

  /** Arabic translation of the description; an empty string clears it. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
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
