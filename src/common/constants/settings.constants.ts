/**
 * Store settings are stored as key/value rows so that adding a setting never
 * requires a migration.  This file is the single source of truth for which keys
 * exist, what they mean, and which of them are safe to expose on the public site.
 */

export const SETTING_KEYS = {
  storeName: 'store.name',
  /** Arabic translation of `store.name`; the storefront shows it in Arabic mode. */
  storeNameAr: 'store.name_ar',
  storeTagline: 'store.tagline',
  storeTaglineAr: 'store.tagline_ar',
  storeDescription: 'store.description',
  storeDescriptionAr: 'store.description_ar',
  storeLogoUrl: 'store.logo_url',
  /**
   * Cloudinary `public_id` of the current logo, or empty when the logo is an
   * external URL this shop does not own. Deliberately *not* in
   * `PUBLIC_SETTING_KEYS`: the storefront renders the URL, never the asset id.
   */
  storeLogoPublicId: 'store.logo_public_id',
  storeWhatsappNumber: 'store.whatsapp_number',
  storePhone: 'store.phone',
  storeEmail: 'store.email',
  storeAddress: 'store.address',
  storeAddressAr: 'store.address_ar',
  storeOpeningHours: 'store.opening_hours',
  storeOpeningHoursAr: 'store.opening_hours_ar',
  currencyCode: 'store.currency_code',
  currencySymbol: 'store.currency_symbol',
  socialFacebook: 'store.social_facebook',
  socialInstagram: 'store.social_instagram',
  defaultMinimumStock: 'inventory.default_minimum_stock',
} as const;

export type SettingKey = (typeof SETTING_KEYS)[keyof typeof SETTING_KEYS];

/**
 * Keys the public site is allowed to read.
 *
 * This is an allow-list, not a deny-list: a future setting is private until
 * someone consciously adds it here.  Nothing about credentials, costs, margins
 * or internal inventory policy may ever appear in this array.
 */
export const PUBLIC_SETTING_KEYS: SettingKey[] = [
  SETTING_KEYS.storeName,
  SETTING_KEYS.storeNameAr,
  SETTING_KEYS.storeTagline,
  SETTING_KEYS.storeTaglineAr,
  SETTING_KEYS.storeDescription,
  SETTING_KEYS.storeDescriptionAr,
  SETTING_KEYS.storeLogoUrl,
  SETTING_KEYS.storeWhatsappNumber,
  SETTING_KEYS.storePhone,
  SETTING_KEYS.storeEmail,
  SETTING_KEYS.storeAddress,
  SETTING_KEYS.storeAddressAr,
  SETTING_KEYS.storeOpeningHours,
  SETTING_KEYS.storeOpeningHoursAr,
  SETTING_KEYS.currencyCode,
  SETTING_KEYS.currencySymbol,
  SETTING_KEYS.socialFacebook,
  SETTING_KEYS.socialInstagram,
];

/**
 * Seeded on first run so the system is immediately usable.
 * `whatsapp_number` is intentionally blank — the owner must set the real one
 * rather than shipping a placeholder number that silently sends orders nowhere.
 */
export const DEFAULT_SETTINGS: Record<SettingKey, string> = {
  [SETTING_KEYS.storeName]: 'Electrical & Sanitary Supplies Store',
  [SETTING_KEYS.storeNameAr]: 'متجر المستلزمات الكهربائية والصحية',
  [SETTING_KEYS.storeTagline]: 'Electrical & sanitary supplies for every project',
  [SETTING_KEYS.storeTaglineAr]: 'مستلزمات كهربائية وصحية لكل الأعمال',
  [SETTING_KEYS.storeDescription]:
    'Your local supplier for electrical parts, sanitary fittings and plumbing supplies.',
  [SETTING_KEYS.storeDescriptionAr]:
    'مورّدك المحلي لقطع الكهرباء والتجهيزات الصحية ومستلزمات السباكة.',
  [SETTING_KEYS.storeLogoUrl]: '',
  [SETTING_KEYS.storeLogoPublicId]: '',
  [SETTING_KEYS.storeWhatsappNumber]: '',
  [SETTING_KEYS.storePhone]: '',
  [SETTING_KEYS.storeEmail]: '',
  [SETTING_KEYS.storeAddress]: '',
  [SETTING_KEYS.storeAddressAr]: '',
  // Written exactly as a customer should read it, because three surfaces render this
  // one string verbatim (home, footer, contact). A day range that each of them then
  // prefixed would read "Open Open …" / "مفتوح مفتوح …" on whichever one forgot not to.
  [SETTING_KEYS.storeOpeningHours]: 'Open daily, 8:00 – 16:00',
  [SETTING_KEYS.storeOpeningHoursAr]: 'مفتوح كل يوم، 8:00 – 16:00',
  [SETTING_KEYS.currencyCode]: 'USD',
  [SETTING_KEYS.currencySymbol]: '$',
  [SETTING_KEYS.socialFacebook]: '',
  [SETTING_KEYS.socialInstagram]: '',
  [SETTING_KEYS.defaultMinimumStock]: '5',
};
