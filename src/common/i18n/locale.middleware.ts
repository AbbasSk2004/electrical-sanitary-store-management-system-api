import type { NextFunction, Request, Response } from 'express';

import { resolveLocaleFromRequest } from './locale';
import { runWithLocale } from './locale-context';

/**
 * Bind the request's locale for the rest of the request's async chain.
 *
 * Registered **after** `cookieParser` so the `store_locale` cookie is available
 * as a fallback alongside `?lang=`, `Accept-Language` and `x-locale`. Every
 * downstream guard, pipe, service and exception filter reads it through
 * `currentLocale()`, keeping concurrent requests isolated via
 * `AsyncLocalStorage`.
 */
export function localeMiddleware(request: Request, response: Response, next: NextFunction): void {
  const locale = resolveLocaleFromRequest(request);
  response.setHeader('Content-Language', locale);
  // The query string already participates in a cache key. Headers also select a translation.
  response.vary('Accept-Language').vary('X-Locale').vary('Cookie');

  // `lang` is a locale selector, not a business query parameter. The global
  // ValidationPipe rejects unknown query properties (`forbidNonWhitelisted`), so
  // leaving `lang` on `req.query` would make `?lang=ar` fail with a 400 on every
  // query-DTO route before the localized handler ever runs. Shadow the parsed
  // query with a copy that omits it — the locale is already resolved above.
  const query = request.query as Record<string, unknown> | undefined;
  if (query && Object.prototype.hasOwnProperty.call(query, 'lang')) {
    const { lang: _lang, ...rest } = query;
    Object.defineProperty(request, 'query', { value: rest, configurable: true, writable: true });
  }

  // Expose it on the request too, so the access logger or a future middleware
  // can see which language a response was rendered in without re-parsing headers.
  (request as Request & { locale?: string }).locale = locale;

  runWithLocale(locale, () => next());
}
