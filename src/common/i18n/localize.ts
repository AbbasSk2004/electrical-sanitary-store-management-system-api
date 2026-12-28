import { currentLocale } from './locale-context';
import { Locale } from './locale';

/**
 * Pick the text for the current request's language.
 *
 * The default column is the primary value; the Arabic column is a translation
 * that may be empty. Arabic mode falls back to the default column when no
 * translation exists, so mixed or legacy records never render blank.
 */
export function localized(primary: string, arabic: string | null | undefined): string;
export function localized(
  primary: string | null | undefined,
  arabic: string | null | undefined,
): string | null;
export function localized(
  primary: string | null | undefined,
  arabic: string | null | undefined,
): string | null {
  if (currentLocale() === 'ar') {
    return arabic?.trim() || primary || null;
  }
  return primary ?? null;
}

/** Localise a row's `name` / `nameAr` pair. */
export function localizedName(row: { name: string; nameAr?: string | null }): string {
  return localized(row.name, row.nameAr);
}

/** Localise a row's `description` / `descriptionAr` pair (may be null). */
export function localizedDescription(row: {
  description?: string | null;
  descriptionAr?: string | null;
}): string | null {
  return localized(row.description ?? null, row.descriptionAr ?? null);
}

/** Localise a row's `unit` / `unitAr` pair. */
export function localizedUnit(row: { unit: string; unitAr?: string | null }): string {
  return localized(row.unit, row.unitAr);
}

/**
 * Pick a phrase from an `{ en, ar }` literal for the current locale.
 * Used by the message templates in `messages.ts`.
 */
export function pickLocaleText(text: { en: string; ar: string }): string {
  return currentLocale() === 'ar' ? text.ar : text.en;
}

/** Explicit-locale variant, for places that resolved the locale themselves. */
export function localizedFor(
  locale: Locale,
  primary: string,
  arabic: string | null | undefined,
): string {
  return locale === 'ar' ? arabic?.trim() || primary : primary;
}
