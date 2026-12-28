import { Transform } from 'class-transformer';
import { registerDecorator, ValidationOptions } from 'class-validator';
import { msg } from '../i18n/message.helper';

/**
 * Money input validation.
 *
 * Money arrives from a browser as a string (`"12.50"`) and must never be
 * coerced to a float. These helpers therefore:
 *
 *   • normalise a JSON number to its decimal string form, so the rest of the
 *     pipeline only ever handles strings;
 *   • reject anything that is not a plain non-negative decimal with a bounded
 *     number of places — including `NaN`, `Infinity`, `1e5`, `-3`, `.5` and
 *     `12,50`, all of which would otherwise reach the database as garbage;
 *   • reject amounts that exceed the column's capacity, so a typo fails at the
 *     edge instead of silently overflowing a PostgreSQL NUMERIC column.
 */

export interface MoneyFieldOptions {
  /** Allow `0` (e.g. an optional cost). Defaults to `false` — amounts must be positive. */
  allowZero?: boolean;
  /** Decimal places allowed. Defaults to 2 (the scale of every owner-visible amount). */
  scale?: number;
  validationOptions?: ValidationOptions;
}

function isValidMoneyValue(value: unknown, allowZero: boolean, scale: number): boolean {
  if (value === undefined || value === null) {
    return false;
  }

  if (typeof value !== 'string') {
    return false;
  }

  const pattern = new RegExp(`^\\d+(?:\\.\\d{1,${scale}})?$`);
  if (!pattern.test(value)) {
    return false;
  }

  // DECIMAL(12, scale) has 12 - scale whole digits. Avoid float coercion.
  const whole = value.split('.')[0].replace(/^0+/, '');
  if (whole.length > 12 - scale) return false;
  if (!allowZero && !/[1-9]/.test(value)) return false;

  return true;
}

/**
 * Validates a non-negative decimal amount.
 * Pair with `MoneyField()` — this decorator alone does not normalise numbers.
 */
export function IsMoney(options: MoneyFieldOptions = {}): PropertyDecorator {
  const { allowZero = false, scale = 2, validationOptions } = options;

  return (target: object, propertyName: string | symbol): void => {
    registerDecorator({
      name: 'isMoney',
      target: target.constructor,
      propertyName: propertyName as string,
      options: validationOptions,
      validator: {
        validate: (value: unknown) => isValidMoneyValue(value, allowZero, scale),
        defaultMessage: () =>
          msg(allowZero ? 'validation.moneyNonnegative' : 'validation.moneyPositive', {
            whole: 12 - scale,
            scale,
          }),
      },
    });
  };
}

/**
 * The decorator to actually use on money fields: normalises a JSON number to its
 * decimal string form, then validates it.
 *
 *   @MoneyField() sellingPrice!: string;
 *   @MoneyField({ allowZero: true }) costPrice!: string;
 */
export function MoneyField(options: MoneyFieldOptions = {}): PropertyDecorator {
  return (target: object, propertyName: string | symbol): void => {
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'number' ? String(value) : value,
    )(target, propertyName);

    IsMoney(options)(target, propertyName);
  };
}
