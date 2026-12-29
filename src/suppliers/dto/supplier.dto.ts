import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { toBooleanOrUndefined, trimOrUndefined } from '../../common/utils/transform.util';
import { v } from '../../common/i18n/message.helper';
import { TranslationField } from '../../common/validators/translation.decorator';

export class CreateSupplierDto {
  @TranslationField(150, 'validation.nameTooLong150', 'nameAr')
  name?: string;

  @TranslationField(150, 'validation.nameTooLong150')
  nameAr?: string;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(30, { message: v('validation.phoneTooLong') })
  phone?: string;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(300, { message: v('validation.addressTooLong') })
  address?: string;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(1000, { message: v('validation.notesTooLong1000') })
  notes?: string;

  @IsOptional()
  @IsBoolean({ message: v('validation.isActiveBoolean') })
  isActive?: boolean;
}

export class UpdateSupplierDto {
  @TranslationField(150, 'validation.nameTooLong150')
  name?: string;

  @TranslationField(150, 'validation.nameTooLong150')
  nameAr?: string;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(30)
  phone?: string;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(300)
  address?: string;

  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}

export class ListSuppliersQueryDto extends PaginationQueryDto {
  @IsOptional()
  @Transform(trimOrUndefined)
  @IsString()
  @MaxLength(150)
  search?: string;

  @IsOptional()
  @Transform(toBooleanOrUndefined)
  @IsBoolean()
  isActive?: boolean;
}
