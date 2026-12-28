import { AsyncLocalStorage } from 'node:async_hooks';

import { DEFAULT_LOCALE, Locale } from './locale';

/**
 * Per-request locale, carried through the async call chain.
 *
 * `requestContextMiddleware` opens a store for every request; any service,
 * guard, pipe or exception filter that runs downstream reads it with
 * `currentLocale()` without having to thread a `locale` argument through every
 * method signature. `AsyncLocalStorage` keeps concurrent requests isolated — two
 * requests in different languages never see each other's value.
 */
interface LocaleStore {
  locale: Locale;
}

const storage = new AsyncLocalStorage<LocaleStore>();

/** Run `callback` with `locale` bound to the current async context. */
export function runWithLocale<T>(locale: Locale, callback: () => T): T {
  return storage.run({ locale }, callback);
}

/** The locale bound to the current request; English outside a request scope. */
export function currentLocale(): Locale {
  return storage.getStore()?.locale ?? DEFAULT_LOCALE;
}

/** True when the current request asked for Arabic. */
export function isArabic(): boolean {
  return currentLocale() === 'ar';
}
