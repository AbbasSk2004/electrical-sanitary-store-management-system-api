import { Locale } from './locale';
import { currentLocale } from './locale-context';
import { formatMessage, MessageKey } from './messages';

/**
 * Build a localised message for the current request.
 *
 * Every backend message — whether thrown as an exception or returned as a
 * class-validator constraint — goes through this function so that the language
 * matches the request (English by default, Arabic when requested). A static
 * English string is also registered as a validator message with `en('key')` at
 * decoration time, which is why the locale is optional: the constraint stores
 * its key, and the exception filter resolves the key for the request.
 */
export function msg(
  key: MessageKey,
  params?: Record<string, string | number>,
  locale: Locale = currentLocale(),
): string {
  return formatMessage(key, locale, params);
}

/**
 * Message for a class-validator constraint.
 *
 * Decorator messages are evaluated when the class is defined, not per request,
 * so the constraint carries the message *key* (prefixed to be recognisable) and
 * the validation pipe's exception factory resolves it for the request locale.
 * The prefixed literal also serves as the English/all-locale fallback if a
 * message is ever thrown outside the filter.
 */
export const MESSAGE_KEY_PREFIX = 'i18n:';

export function v(key: MessageKey, params?: Record<string, string | number>): string {
  const suffix = params
    ? `:${Object.entries(params)
        .map(([name, value]) => `${name}=${value}`)
        .join(',')}`
    : '';
  return `${MESSAGE_KEY_PREFIX}${key}${suffix}`;
}

/**
 * Resolve a constraint message that may be a message key (`i18n:key` or
 * `i18n:key:a=1,b=2`) or plain text. Plain text (a `@Matches` default message,
 * for instance) is returned unchanged.
 */
export function resolveConstraintMessage(value: string, locale: Locale): string {
  if (!value.startsWith(MESSAGE_KEY_PREFIX)) {
    return value;
  }

  const body = value.slice(MESSAGE_KEY_PREFIX.length);
  const [key, rawParams] = body.split(':', 2);

  const params: Record<string, string> = {};
  if (rawParams) {
    for (const pair of rawParams.split(',')) {
      const index = pair.indexOf('=');
      if (index > 0) {
        params[pair.slice(0, index)] = pair.slice(index + 1);
      }
    }
  }

  return formatMessage(key as MessageKey, locale, params);
}
