import { IsISO8601, IsOptional, IsUUID } from 'class-validator';

import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { v } from '../../common/i18n/message.helper';

export class ListPurchasesQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID('4', { message: v('validation.supplierInvalid') })
  supplierId?: string;

  /** Only purchases containing this product — answers "when did I last buy this?". */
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

/** Filters for the purchase-returns list; same shape, plus a supplier filter. */
export class ListPurchaseReturnsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID('4', { message: v('validation.supplierInvalid') })
  supplierId?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.startDateIso') })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.endDateIso') })
  to?: string;
}
