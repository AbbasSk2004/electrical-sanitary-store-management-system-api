import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

import { normalizeUsername } from '../username.util';
import { v } from '../../common/i18n/message.helper';

/**
 * Login input.
 *
 * Deliberately permissive about password *shape*: length and complexity rules
 * belong where a password is set, not where one is checked. Rejecting a short
 * password here would leak the policy and lock out anyone whose password predates
 * it. `MaxLength` exists to bound work — bcrypt only reads the first 72 bytes
 * anyway, and an unbounded body is an easy way to burn CPU.
 */
export class LoginDto {
  /** Trimmed and lower-cased, so `" Owner "` signs in as `owner`. */
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? normalizeUsername(value) : value,
  )
  @IsString({ message: v('validation.usernameMustBeString') })
  @IsNotEmpty({ message: v('validation.usernameRequired') })
  @MaxLength(60, { message: v('validation.usernameTooLong') })
  username!: string;

  @IsString({ message: v('validation.passwordMustBeString') })
  @IsNotEmpty({ message: v('validation.passwordRequired') })
  @MinLength(1, { message: v('validation.passwordRequired') })
  @MaxLength(128, { message: v('validation.passwordTooLong') })
  password!: string;
}
