import { currentLocale } from './locale-context';
import { Locale } from './locale';

/** Fallback is for display only. Editors always receive the two original values. */
export function localizedFor(
  locale: Locale,
  english: string | null | undefined,
  arabic: string | null | undefined,
): string {
  const en = english?.trim() ?? '';
  const ar = arabic?.trim() ?? '';
  return locale === 'ar' ? ar || en : en || ar;
}

/** Localise a row's `name` / `nameAr` pair. */
export function localizedName(row: { name: string; nameAr?: string | null }): string {
  return localizedFor(currentLocale(), row.name, row.nameAr);
}

/** Localise a row's `description` / `descriptionAr` pair (may be null). */
export function localizedDescription(row: {
  description?: string | null;
  descriptionAr?: string | null;
}): string | null {
  return localizedFor(currentLocale(), row.description, row.descriptionAr) || null;
}

/** Localise a row's `unit` / `unitAr` pair. */
export function localizedUnit(row: { unit: string; unitAr?: string | null }): string {
  return localizedFor(currentLocale(), row.unit, row.unitAr);
}

/**
 * Pick a phrase from an `{ en, ar }` literal for the current locale.
 * Used by the message templates in `messages.ts`.
 */
export function pickLocaleText(text: { en: string; ar: string }): string {
  return currentLocale() === 'ar' ? text.ar : text.en;
}
