import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { toBooleanOrUndefined, trimOrUndefined } from '../../common/utils/transform.util';
import { v } from '../../common/i18n/message.helper';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

export class CreateSupplierDto {
  @Transform(trim)
  @IsString({ message: v('validation.nameMustBeString') })
  @IsNotEmpty({ message: v('validation.nameRequired') })
  @MaxLength(150, { message: v('validation.nameTooLong150') })
  name!: string;

  /** Arabic translation of the name (optional; falls back to `name`). */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150, { message: v('validation.nameTooLong150') })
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
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: v('validation.nameRequired') })
  @MaxLength(150)
  name?: string;

  /** Arabic translation of the name; an empty string clears it. */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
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
