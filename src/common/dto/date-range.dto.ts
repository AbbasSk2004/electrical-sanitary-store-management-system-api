import { IsISO8601, IsOptional } from 'class-validator';
import { v } from '../i18n/message.helper';

/**
 * Reporting date range.
 *
 * Values are full ISO-8601 instants (`2026-09-01T00:00:00.000Z`) rather than
 * bare calendar dates.  Reason: "this month" is a question about the owner's
 * local calendar, and only the browser knows that timezone.  The frontend turns
 * a picked day into exact instants; the API then works with unambiguous
 * UTC boundaries and needs no timezone database of its own.
 */
export class DateRangeQueryDto {
  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.startDateIsoExample') })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.endDateIsoExample') })
  to?: string;
}
