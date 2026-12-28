import { StockMovementType } from '@prisma/client';
import { IsEnum, IsISO8601, IsOptional, IsUUID } from 'class-validator';

import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { v } from '../../common/i18n/message.helper';

/**
 * Stock movement history filters.
 *
 * `from`/`to` are full ISO-8601 instants (see `DateRangeQueryDto` for why):
 * the frontend knows the owner's local calendar, the API does not.
 */
export class ListMovementsQueryDto extends PaginationQueryDto {
  @IsOptional()
  @IsUUID('4')
  productId?: string;

  @IsOptional()
  @IsEnum(StockMovementType, {
    message: v('validation.movementTypeEnum', {
      values: Object.values(StockMovementType).join(', '),
    }),
  })
  type?: StockMovementType;

  @IsOptional()
  @IsISO8601({ strict: true })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true })
  to?: string;
}
