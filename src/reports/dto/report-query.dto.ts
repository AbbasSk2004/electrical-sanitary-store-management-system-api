import { Transform } from 'class-transformer';
import { IsInt, IsISO8601, IsOptional, IsTimeZone, Max, Min } from 'class-validator';
import { v } from '../../common/i18n/message.helper';

/**
 * Reporting periods.
 *
 * Every range is a pair of ISO-8601 instants rather than calendar dates, because
 * "this month" is a question about the owner's local calendar and only the browser
 * knows that timezone. The frontend turns a picked day into exact instants; the
 * API then works with unambiguous UTC boundaries.
 *
 * `utcOffsetMinutes` exists for the one place where a range is not enough: the
 * daily chart has to bucket rows into *local* days. The client sends its offset
 * (for Lebanon in summer: `180`) and the database shifts timestamps before
 * truncating them, so a sale at 21:00 local lands in the right day.
 */
export class ReportPeriodDto {
  @IsISO8601({ strict: true }, { message: v('validation.startDateIso') })
  from!: string;

  @IsISO8601({ strict: true }, { message: v('validation.endDateIso') })
  to!: string;

  /**
   * Minutes to add to UTC when bucketing by day. `-720` (UTC-12) to `840` (UTC+14)
   * covers every real timezone.
   */
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
  )
  @IsInt({ message: v('validation.utcOffsetInt') })
  @Min(-720, { message: v('validation.utcOffsetRange') })
  @Max(840, { message: v('validation.utcOffsetRange') })
  utcOffsetMinutes?: number;

  @IsOptional()
  @IsTimeZone({ message: v('report.invalidZone') })
  timeZone?: string;
}

/**
 * Dashboard request.
 *
 * Two independent ranges, both required:
 *
 *   • `from`/`to` — the headline figures. The UI sends *today*, so the cards
 *     genuinely mean "today" in the owner's timezone rather than in whatever
 *     timezone the server happens to run in.
 *   • `chartFrom`/`chartTo` — the trend chart, typically the last 30 days. Kept
 *     separate because a one-day range would draw a single bar and tell the owner
 *     nothing about how the month is going.
 *
 * No defaults are applied: a missing range is a client bug, and silently guessing
 * a period would produce a number the owner cannot reconcile with anything.
 */
export class DashboardQueryDto extends ReportPeriodDto {
  @IsISO8601({ strict: true }, { message: v('validation.chartStartDateIso') })
  chartFrom!: string;

  @IsISO8601({ strict: true }, { message: v('validation.chartEndDateIso') })
  chartTo!: string;
}

/** Optional period: when omitted, a report covers all recorded history. */
export class OptionalReportPeriodDto {
  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.startDateIso') })
  from?: string;

  @IsOptional()
  @IsISO8601({ strict: true }, { message: v('validation.endDateIso') })
  to?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
  )
  @IsInt({ message: v('validation.utcOffsetInt') })
  @Min(-720)
  @Max(840)
  utcOffsetMinutes?: number;

  @IsOptional()
  @IsTimeZone({ message: v('report.invalidZone') })
  timeZone?: string;
}
