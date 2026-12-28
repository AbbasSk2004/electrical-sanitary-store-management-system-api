import type { Request } from 'express';

/**
 * Supported interface languages.
 *
 * `en` is the default for every response — the application's primary language —
 * and `ar` is fully supported: catalogue data carries an Arabic translation
 * beside the default text, and every user-facing message has an Arabic form.
 */
export type Locale = 'en' | 'ar';

export const SUPPORTED_LOCALES: readonly Locale[] = ['en', 'ar'];
export const DEFAULT_LOCALE: Locale = 'en';

/** Normalise a raw tag such as `ar-LB`, `AR`, `en-US` into a supported locale. */
export function parseLocale(value: string | null | undefined): Locale | null {
  if (!value) {
    return null;
  }
  const primary = value
    .trim()
    .toLowerCase()
    .split(/[-_,;]/)[0];
  return primary === 'ar' ? 'ar' : primary === 'en' ? 'en' : null;
}

/**
 * Pick the best supported locale from an `Accept-Language` header.
 *
 * Only the language subtags are considered, with the quality order kept as the
 * client sent it. A header that names no supported language yields `null` so the
 * caller can fall back to its own default.
 */
export function localeFromAcceptLanguage(header: string | null | undefined): Locale | null {
  if (!header) {
    return null;
  }

  const entries = header
    .split(',')
    .map((part) => {
      const [tag, ...params] = part.trim().split(';');
      const qParam = params.find((p) => p.trim().startsWith('q='));
      const q = qParam ? Number.parseFloat(qParam.split('=')[1]) : 1;
      return { tag, q: Number.isFinite(q) ? q : 0 };
    })
    .filter((entry) => entry.tag && entry.q > 0)
    .sort((a, b) => b.q - a.q);

  for (const entry of entries) {
    const locale = parseLocale(entry.tag);
    if (locale) {
      return locale;
    }
  }

  return null;
}

/**
 * Resolve the locale of an incoming request.
 *
 * Precedence, most explicit first:
 *   1. `?lang=` — used by the frontend's server-side fetches and by anyone
 *      calling the API directly from a documented URL.
 *   2. `Accept-Language` — the standard HTTP negotiation header, sent by the
 *      browser client on every API call.
 *   3. `x-locale` — a convenience header for non-browser clients.
 *   4. The `store_locale` cookie, when the browser sends it with a proxy request.
 *
 * Anything unrecognised falls back to English.
 */
export function resolveLocaleFromRequest(request: Request): Locale {
  const queryLang = request.query?.lang;
  const rawQueryLang = Array.isArray(queryLang) ? queryLang[0] : queryLang;
  const fromQuery = parseLocale(typeof rawQueryLang === 'string' ? rawQueryLang : undefined);
  if (fromQuery) {
    return fromQuery;
  }

  const acceptLanguage = request.headers['accept-language'];
  const fromAccept = localeFromAcceptLanguage(
    Array.isArray(acceptLanguage) ? acceptLanguage.join(',') : acceptLanguage,
  );
  if (fromAccept) {
    return fromAccept;
  }

  const headerLocale = request.headers['x-locale'];
  const fromHeader = parseLocale(Array.isArray(headerLocale) ? headerLocale[0] : headerLocale);
  if (fromHeader) {
    return fromHeader;
  }

  const cookieLocale = parseLocale(request.cookies?.store_locale as string | undefined);
  return cookieLocale ?? DEFAULT_LOCALE;
}
