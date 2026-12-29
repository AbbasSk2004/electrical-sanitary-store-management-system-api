import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, MaxLength, Min, ValidateIf } from 'class-validator';

import { IsCloudinaryPublicId, IsImageUrl } from '../../common/validators/image.decorator';
import { v } from '../../common/i18n/message.helper';
import { TranslationField } from '../../common/validators/translation.decorator';

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/**
 * Partial store settings update.
 *
 * Every field is optional: the admin form saves the whole object, but a future
 * targeted update must not be forced to resend everything.
 *
 * Empty strings are *allowed* and mean "clear this value". That matters — the
 * owner must be able to remove a phone number or logo, and a validation rule
 * that only accepts well-formed values would make clearing impossible.
 */
export class UpdateSettingsDto {
  @TranslationField(120, 'validation.storeNameTooLong')
  storeName?: string;

  @TranslationField(120, 'validation.storeNameTooLong')
  storeNameAr?: string;

  @TranslationField(160, 'validation.taglineTooLong')
  tagline?: string;

  @TranslationField(160, 'validation.taglineTooLong')
  taglineAr?: string;

  @TranslationField(2000, 'validation.descriptionTooLong2000')
  description?: string;

  @TranslationField(2000, 'validation.descriptionTooLong2000')
  descriptionAr?: string;

  @IsOptional()
  @Transform(trim)
  @ValidateIf((_object, value: unknown) => value !== '')
  @IsImageUrl()
  logoUrl?: string;

  /**
   * Cloudinary `public_id` of the logo being saved.
   *
   * Sent alongside `logoUrl` so the API knows whether the previous logo was an
   * asset it owns (and may delete when replaced) or an external URL it must leave
   * alone. An empty value means "this logo is not ours" — which is what a
   * hand-typed URL is.
   */
  @IsOptional()
  @Transform(trim)
  @ValidateIf((_object, value: unknown) => value !== '')
  @IsCloudinaryPublicId()
  logoPublicId?: string;

  /**
   * WhatsApp number in international format, digits only (no `+`, spaces or dashes).
   *
   * Digits only because this value is interpolated into a `wa.me/` link, where
   * any punctuation produces a broken link that silently fails to open a chat.
   */
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^$|^\d{7,15}$/, {
    message: v('validation.whatsappFormat'),
  })
  whatsappNumber?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(30, { message: v('validation.phoneTooLong') })
  phone?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(160, { message: v('validation.emailTooLong') })
  email?: string;

  @TranslationField(300, 'validation.addressTooLong')
  address?: string;

  @TranslationField(300, 'validation.addressTooLong')
  addressAr?: string;

  @TranslationField(200, 'validation.openingHoursTooLong')
  openingHours?: string;

  @TranslationField(200, 'validation.openingHoursTooLong')
  openingHoursAr?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^$|^[A-Z]{3}$/, { message: v('validation.currencyCodeFormat') })
  currencyCode?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(5, { message: v('validation.currencySymbolTooLong') })
  currencySymbol?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  socialFacebook?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  socialInstagram?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() !== '' ? Number(value) : value,
  )
  @IsInt({ message: v('validation.defaultMinimumStockInt') })
  @Min(0, { message: v('validation.defaultMinimumStockMin') })
  defaultMinimumStock?: number;
}
