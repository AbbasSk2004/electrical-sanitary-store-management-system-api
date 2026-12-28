import { IsISO8601, IsOptional, IsUUID } from 'class-validator';

import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { v } from '../../common/i18n/message.helper';

export class ListSalesQueryDto extends PaginationQueryDto {
  /** Only sales containing this product. */
  @IsOptional()
  @IsUUID('4', { message: v('validation.productInvalid') })
  productId?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.startDateIso') })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.endDateIso') })
  to?: string;
}

export class ListSaleReturnsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID('4', { message: v('validation.productInvalid') })
  productId?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.startDateIso') })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.endDateIso') })
  to?: string;
}
