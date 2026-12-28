import { ValidationError } from 'class-validator';

import { Locale } from '../i18n/locale';
import { currentLocale } from '../i18n/locale-context';
import { resolveConstraintMessage } from '../i18n/message.helper';

/**
 * Flatten class-validator's nested error tree into
 * `{ "items.0.quantity": ["Enter a positive whole number"] }`.
 *
 * Response errors carry the *request path* of the failing field rather than a
 * human sentence, because the frontend maps them straight onto form inputs.
 * A flat map is what React Hook Form's `setError` wants.
 *
 * Constraint messages are stored as message keys (`i18n:nameRequired`) by the
 * DTOs and resolved to the request's language here — English by default,
 * Arabic when the request asked for it.
 */
export function flattenValidationErrors(
  errors: ValidationError[],
  parentPath = '',
  locale: Locale = currentLocale(),
): Record<string, string[]> {
  const flattened: Record<string, string[]> = {};

  for (const error of errors) {
    const path = parentPath ? `${parentPath}.${error.property}` : error.property;

    if (error.constraints) {
      flattened[path] = Object.values(error.constraints).map((message) =>
        resolveConstraintMessage(message, locale),
      );
    }

    if (error.children && error.children.length > 0) {
      // Arrays appear in the tree as children keyed by their index.
      Object.assign(flattened, flattenValidationErrors(error.children, path, locale));
    }
  }

  return flattened;
}
