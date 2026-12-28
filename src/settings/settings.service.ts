import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { DEFAULT_SETTINGS, SETTING_KEYS, SettingKey } from '../common/constants/settings.constants';
import { Locale } from '../common/i18n/locale';
import { currentLocale } from '../common/i18n/locale-context';
import { localizedFor } from '../common/i18n/localize';
import { PrismaService } from '../prisma/prisma.service';
import { ImageStorageService } from '../uploads/image-storage.service';
import { AdminStoreSettings, PublicStoreSettings } from './dto/store-settings.dto';
import { UpdateSettingsDto } from './dto/update-settings.dto';

/**
 * Maps the DTO's camelCase fields onto their stored setting keys.
 *
 * `logoPublicId` is deliberately absent: it is never written verbatim. The logo
 * URL and its asset id are one pair, and which id to store depends on whether the
 * URL was replaced by hand — so that pair is written in `update()` instead of
 * through this generic list.
 */
const WRITABLE_FIELDS: Array<{ field: keyof UpdateSettingsDto; key: SettingKey }> = [
  { field: 'storeName', key: SETTING_KEYS.storeName },
  { field: 'storeNameAr', key: SETTING_KEYS.storeNameAr },
  { field: 'tagline', key: SETTING_KEYS.storeTagline },
  { field: 'taglineAr', key: SETTING_KEYS.storeTaglineAr },
  { field: 'description', key: SETTING_KEYS.storeDescription },
  { field: 'descriptionAr', key: SETTING_KEYS.storeDescriptionAr },
  { field: 'logoUrl', key: SETTING_KEYS.storeLogoUrl },
  { field: 'whatsappNumber', key: SETTING_KEYS.storeWhatsappNumber },
  { field: 'phone', key: SETTING_KEYS.storePhone },
  { field: 'email', key: SETTING_KEYS.storeEmail },
  { field: 'address', key: SETTING_KEYS.storeAddress },
  { field: 'addressAr', key: SETTING_KEYS.storeAddressAr },
  { field: 'openingHours', key: SETTING_KEYS.storeOpeningHours },
  { field: 'openingHoursAr', key: SETTING_KEYS.storeOpeningHoursAr },
  { field: 'currencyCode', key: SETTING_KEYS.currencyCode },
  { field: 'currencySymbol', key: SETTING_KEYS.currencySymbol },
  { field: 'socialFacebook', key: SETTING_KEYS.socialFacebook },
  { field: 'socialInstagram', key: SETTING_KEYS.socialInstagram },
  { field: 'defaultMinimumStock', key: SETTING_KEYS.defaultMinimumStock },
];

/**
 * Store settings: a key/value table plus an explicit mapper.
 *
 * A key/value table means adding a setting later needs no migration. The trade
 * off is that reads are untyped — which is why the mapping back to a typed object
 * happens here, in one place, and why the *public* projection is derived from an
 * allow-list rather than from a filtered full object.
 *
 * That last point is the security-relevant one: `getPublicSettings()` never
 * reads a private key in the first place, so a future private setting cannot leak
 * by someone forgetting to add it to a deny-list.
 */
@Injectable()
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly imageStorage: ImageStorageService,
  ) {}

  /** All settings, with seeded defaults filling any key that was never written. */
  async getAdminSettings(): Promise<AdminStoreSettings> {
    return this.toAdminSettings(await this.readValues());
  }

  /**
   * Public-safe settings for the storefront.
   *
   * Built by reading only `PUBLIC_SETTING_KEYS`. No cost, margin, stock policy or
   * credential value is ever loaded into memory on this path.
   */
  async getPublicSettings(): Promise<PublicStoreSettings> {
    return this.toPublicSettings(await this.readValues());
  }

  /**
   * Apply a partial update. Only provided fields are touched.
   *
   * ## The logo is a pair, not a URL
   *
   * A logo can be a Cloudinary asset this server owns or an external URL it merely
   * displays. The two cases are told apart by the stored `public_id`, which is why
   * the URL and its id are written together here:
   *
   *   • A new `logoPublicId` (from an upload) replaces the stored one.
   *   • A hand-edited `logoUrl` with no id means an external image, so the stored
   *     id is cleared — a later replacement must not try to delete an asset that is
   *     no longer the logo.
   *
   * Deleting the superseded asset happens **after** the write commits, so a failed
   * delete can only leave one orphan in the provider, never a logo URL pointing at
   * something already deleted.
   */
  async update(dto: UpdateSettingsDto): Promise<AdminStoreSettings> {
    const current = await this.readValues();

    // Only the keys whose value actually differs are written. The form sends a
    // snapshot of what the owner typed, which is usually identical to what is
    // already stored; issuing an UPDATE for those rows would be pure write
    // amplification across a high-latency link.
    const changed = new Map<SettingKey, string>();

    for (const { field, key } of WRITABLE_FIELDS) {
      const incoming = dto[field];
      if (incoming === undefined) {
        continue;
      }

      const value = String(incoming);
      if (value !== current[key]) {
        changed.set(key, value);
      }
    }

    const previousPublicId = current[SETTING_KEYS.storeLogoPublicId].trim() || null;
    const logoUrlChanged =
      dto.logoUrl !== undefined && dto.logoUrl !== current[SETTING_KEYS.storeLogoUrl];

    const nextPublicId =
      dto.logoPublicId !== undefined
        ? dto.logoPublicId.trim() || null
        : logoUrlChanged
          ? null
          : previousPublicId;

    if (dto.logoUrl !== undefined || dto.logoPublicId !== undefined) {
      const storedPublicId = nextPublicId ?? '';
      if (storedPublicId !== current[SETTING_KEYS.storeLogoPublicId]) {
        changed.set(SETTING_KEYS.storeLogoPublicId, storedPublicId);
      }
    }

    // Nothing to persist: report the settings as they are. This is what makes a
    // save that changed nothing cost one read instead of a write round trip per
    // field.
    if (changed.size === 0) {
      return this.toAdminSettings(current);
    }

    // One statement for every changed key, whatever the count.
    //
    // A batch upsert keeps one round trip for all changed settings, with atomic
    // create-or-update semantics. Keys come from the
    // `SETTING_KEYS` allow-list and values are bound parameters, so nothing an
    // owner types is ever interpolated into the SQL text.
    //
    // Explicit UTC timestamp values preserve the millisecond, UTC-as-timestamp
    // convention shared by Prisma DateTime fields and historical records.
    const assignments = [...changed.entries()].map(
      ([key, value]) => Prisma.sql`(${key}, ${value}, CURRENT_TIMESTAMP(3) AT TIME ZONE 'UTC')`,
    );

    await this.prisma.$executeRaw(
      Prisma.sql`
        INSERT INTO "settings" ("key", "value", "updated_at")
        VALUES ${Prisma.join(assignments)}
        ON CONFLICT ("key") DO UPDATE
        SET "value" = EXCLUDED."value", "updated_at" = EXCLUDED."updated_at"
      `,
    );

    if (previousPublicId && previousPublicId !== nextPublicId) {
      await this.imageStorage.delete(previousPublicId);
    }

    // The written values are known here, so there is no reason to read them back.
    return this.toAdminSettings({ ...current, ...Object.fromEntries(changed) });
  }

  /**
   * Read every setting, falling back to seeded defaults.
   * One query, then a pure merge — no per-key round trips.
   */
  private async readValues(): Promise<Record<SettingKey, string>> {
    const rows = await this.prisma.setting.findMany({ select: { key: true, value: true } });

    const values = { ...DEFAULT_SETTINGS };
    for (const row of rows) {
      if (row.key in values) {
        values[row.key as SettingKey] = row.value;
      }
    }

    // Keep demo translations only for entirely default settings. A shop
    // that has customized a base value needs its own translation or fallback.
    const stored = new Set(rows.map((row) => row.key));
    for (const [base, translated] of [
      [SETTING_KEYS.storeName, SETTING_KEYS.storeNameAr],
      [SETTING_KEYS.storeTagline, SETTING_KEYS.storeTaglineAr],
      [SETTING_KEYS.storeDescription, SETTING_KEYS.storeDescriptionAr],
      [SETTING_KEYS.storeAddress, SETTING_KEYS.storeAddressAr],
      [SETTING_KEYS.storeOpeningHours, SETTING_KEYS.storeOpeningHoursAr],
    ] as const) {
      if (stored.has(base) && !stored.has(translated)) values[translated] = '';
    }

    return values;
  }

  /**
   * Typed admin projection: every field, independent of the request locale.
   *
   * The localizable text fields are returned RAW (the base/English value) beside
   * their `*Ar` translations, because the admin form edits both languages in one
   * screen — localizing here would hide the English text in Arabic mode.
   */
  private toAdminSettings(values: Record<SettingKey, string>): AdminStoreSettings {
    return {
      ...this.toPublicSettings(values, null),
      storeNameAr: values[SETTING_KEYS.storeNameAr],
      taglineAr: values[SETTING_KEYS.storeTaglineAr],
      descriptionAr: values[SETTING_KEYS.storeDescriptionAr],
      addressAr: values[SETTING_KEYS.storeAddressAr],
      openingHoursAr: values[SETTING_KEYS.storeOpeningHoursAr],
      defaultMinimumStock: Number.parseInt(values[SETTING_KEYS.defaultMinimumStock], 10) || 0,
      logoPublicId: values[SETTING_KEYS.storeLogoPublicId],
    };
  }

  /**
   * Typed public projection. Reads only the public allow-list, never a private key.
   *
   * Localizable fields follow the request locale: Arabic mode resolves the `*Ar`
   * setting, falling back to the base value when it is blank; English mode uses
   * the base value. `locale = null` skips localization and returns the raw base
   * values — used by the admin projection so the edit form sees both languages.
   */
  private toPublicSettings(
    values: Record<SettingKey, string>,
    locale: Locale | null = currentLocale(),
  ): PublicStoreSettings {
    const localizedValue = (base: SettingKey, arabic: SettingKey): string => {
      if (locale === null) {
        return values[base];
      }
      // Treat a blank translation as absent, so Arabic mode falls back to the
      // base value rather than rendering an empty header or address.
      const ar = values[arabic].trim();
      return localizedFor(locale, values[base], ar === '' ? null : ar);
    };

    return {
      storeName: localizedValue(SETTING_KEYS.storeName, SETTING_KEYS.storeNameAr),
      tagline: localizedValue(SETTING_KEYS.storeTagline, SETTING_KEYS.storeTaglineAr),
      description: localizedValue(SETTING_KEYS.storeDescription, SETTING_KEYS.storeDescriptionAr),
      logoUrl: values[SETTING_KEYS.storeLogoUrl],
      whatsappNumber: values[SETTING_KEYS.storeWhatsappNumber],
      phone: values[SETTING_KEYS.storePhone],
      email: values[SETTING_KEYS.storeEmail],
      address: localizedValue(SETTING_KEYS.storeAddress, SETTING_KEYS.storeAddressAr),
      openingHours: localizedValue(
        SETTING_KEYS.storeOpeningHours,
        SETTING_KEYS.storeOpeningHoursAr,
      ),
      currencyCode: values[SETTING_KEYS.currencyCode],
      currencySymbol: values[SETTING_KEYS.currencySymbol],
      social: {
        facebook: values[SETTING_KEYS.socialFacebook],
        instagram: values[SETTING_KEYS.socialInstagram],
      },
    };
  }
}
