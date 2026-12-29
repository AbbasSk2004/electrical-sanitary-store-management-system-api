import { applyDecorators, BadRequestException } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';

import { msg, v } from '../i18n/message.helper';
import type { MessageKey } from '../i18n/messages';

/**
 * On creation, pass the Arabic field on the English property to require either.
 * PATCH keeps an explicit clear distinct from omission until the stored pair is known.
 */
export function TranslationField(max: number, tooLong: MessageKey, alternative?: string) {
  return applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' ? value.trim() : value === null ? '' : value,
    ),
    ValidateIf((body: Record<string, unknown>, value: unknown) => {
      if (value !== undefined && value !== '') return true;
      if (!alternative) return false;
      const other = body[alternative];
      return typeof other !== 'string' || !other.trim();
    }),
    IsNotEmpty({
      message: v(
        alternative === 'nameAr' ? 'validation.nameRequired' : 'validation.translationRequired',
      ),
    }),
    IsString({ message: v('validation.translationText') }),
    MaxLength(max, { message: v(tooLong) }),
  );
}

/** Validate only changed pairs so unrelated edits still work on legacy records. */
export function validateTranslationPatch<K extends string>(
  fields: readonly K[],
  patch: Partial<Record<K | `${K}Ar`, string | null>>,
  current: Partial<Record<K | `${K}Ar`, string | null>>,
) {
  const errors: Record<string, string[]> = {};
  for (const field of fields) {
    const ar = `${field}Ar` as const;
    if (patch[field] === undefined && patch[ar] === undefined) continue;
    if (!(patch[field] ?? current[field])?.trim() && !(patch[ar] ?? current[ar])?.trim()) {
      errors[field] = [msg('validation.translationRequired')];
    }
  }
  if (Object.keys(errors).length) {
    throw new BadRequestException({ message: msg('validation.failed'), errors });
  }
}
