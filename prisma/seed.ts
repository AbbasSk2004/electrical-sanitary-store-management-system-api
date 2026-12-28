import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { PrismaService } from '../src/prisma/prisma.service';

import { AppModule } from '../src/app.module';
import { AuthService } from '../src/auth/auth.service';
import { normalizeUsername } from '../src/auth/username.util';
import { CategoriesService } from '../src/categories/categories.service';
import { DEFAULT_SETTINGS, SETTING_KEYS } from '../src/common/constants/settings.constants';
import { ExpensesService } from '../src/expenses/expenses.service';
import { ProductsService } from '../src/products/products.service';
import { PurchasesService } from '../src/purchases/purchases.service';
import { SalesService } from '../src/sales/sales.service';
import { SettingKey } from '../src/common/constants/settings.constants';
import { SettingsService } from '../src/settings/settings.service';
import { SuppliersService } from '../src/suppliers/suppliers.service';

/**
 * Development seed.
 *
 * ## Why this runs the real application services
 *
 * It would be shorter to `INSERT` rows directly, and it would also be wrong. This
 * seed goes through `PurchasesService` and `SalesService`, which means the sample
 * data is produced by exactly the code paths the owner will use: weighted average
 * costs are genuinely calculated, stock movements are genuinely written, and sale
 * lines genuinely carry the cost that applied when the goods left.
 *
 * The practical benefit is that a successful seed **is** a smoke test of the whole
 * business layer. If it completes, purchases, sales, stock movements and costing
 * all work end to end.
 *
 * ## Bilingual demo data
 *
 * The catalogue is English-primary and bilingual: `name` / `description` / `unit`
 * carry the English display text, and the `*Ar` columns carry the Arabic
 * translation. A request in English reads the base columns; a request in Arabic
 * (`?lang=ar` or `Accept-Language: ar`) reads the `*Ar` columns, falling back to
 * the base columns when a translation is missing.
 *
 * ## Safety
 *
 * It refuses to run against a database that already holds products, so it can never
 * overwrite a real shop's records. Use `npm run db:reset` to start over.
 */

/**
 * Sample catalogue for a Beirut electrical & sanitary shop, written in both
 * languages the storefront speaks. Brand names stay in Latin inside the `brand`
 * field (they are trademarks, and the storefront shows them as a badge).
 */
const SEED_CATEGORIES = [
  {
    name: 'Circuit Breakers',
    nameAr: 'قواطع كهربائية',
    description: 'MCBs, RCDs and distribution-board protection.',
    descriptionAr: 'قواطع آلية وقواطع تفاضلية وحماية لوحات التوزيع.',
  },
  {
    name: 'Cables & Wires',
    nameAr: 'كابلات وأسلاك',
    description: 'Installation cables, flexible cords and reels.',
    descriptionAr: 'أسلاك التمديدات وكابلات مرنة وقساطل.',
  },
  {
    name: 'Switches & Sockets',
    nameAr: 'مفاتيح ومقابس',
    description: 'Wall switches, sockets and plates.',
    descriptionAr: 'مفاتيح حائط ومقابس كهربائية وواجهات.',
  },
  {
    name: 'Lighting',
    nameAr: 'إنارة',
    description: 'Bulbs, floodlights, battens and outdoor lighting.',
    descriptionAr: 'لمبات وكشافات وإضاءة موجهة وتجهيزات خارجية.',
  },
  {
    name: 'Plumbing & Sanitary',
    nameAr: 'صحية وسباكة',
    description: 'Mixers, valves, pipes and fittings.',
    descriptionAr: 'خلاطات وصمامات وأنابيب ووصلات.',
  },
  {
    name: 'Tools & Accessories',
    nameAr: 'أدوات وملحقات',
    description: 'Hand tools, tape, clips and consumables.',
    descriptionAr: 'أدوات يدوية وأشرطة وطرفيات ومستهلكات.',
  },
];

const SEED_SUPPLIERS = [
  {
    name: 'Beirut Electric Supply Co.',
    nameAr: 'مؤسسة بيروت للكهرباء',
    phone: '011234567',
    address: 'Sin El Fil, Beirut',
  },
  {
    name: 'Technoline Trading',
    nameAr: 'تكنولاين للتجارة',
    phone: '017654321',
    address: 'Dekwaneh, Metn',
  },
  {
    name: 'Dar Al-Sahiya Sanitary Co.',
    nameAr: 'دار الصحية ش.م.ل',
    phone: '013456789',
    address: 'Jal El Dib, Metn',
  },
];

const SEED_EXPENSE_CATEGORIES = [
  { name: 'Rent', nameAr: 'إيجار' },
  { name: 'Electricity', nameAr: 'كهرباء' },
  { name: 'Water', nameAr: 'ماء' },
  { name: 'Internet', nameAr: 'إنترنت' },
  { name: 'Transport', nameAr: 'نقل' },
  { name: 'Maintenance', nameAr: 'صيانة' },
  { name: 'Other', nameAr: 'أخرى' },
];

interface SeedProduct {
  sku: string;
  /** English display name (the base/default column). */
  name: string;
  /** Arabic translation. */
  nameAr: string;
  brand?: string;
  /** English unit of sale. */
  unit: string;
  /** Arabic translation of the unit. */
  unitAr: string;
  costPrice: string;
  sellingPrice: string;
  minimumStock: number;
  openingStockQuantity: number;
  /** English description. */
  description: string;
  /** Arabic translation of the description. */
  descriptionAr: string;
  /** English category name — the key into the categories created above. */
  category: string;
  /**
   * File name (without `.jpg`) of the demo photo under the storefront's
   * `public/demo/products/` directory. Referenced as an absolute URL; the image
   * file itself is served by the frontend, never by this API.
   */
  imageSlug: string;
}

interface SeedSale {
  daysAgo: number;
  hour: number;
  notes: string;
  /** Named only when a later step needs to point at this sale (a customer return). */
  key?: string;
  lines: Array<{ sku: string; quantity: number; unitPrice?: string }>;
}

const SEED_PRODUCTS: SeedProduct[] = [
  {
    sku: 'SCH-16A-1P',
    name: 'Schneider Single-Pole MCB 16A',
    nameAr: 'قاطع شنايدر أحادي القطب 16 أمبير',
    brand: 'Schneider',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '4.2500',
    sellingPrice: '7.50',
    minimumStock: 20,
    openingStockQuantity: 120,
    description:
      'Single-pole miniature circuit breaker, 16A, 6 kA breaking capacity. For lighting and socket circuits.',
    descriptionAr:
      'قاطع آلي أحادي القطب، 16 أمبير، قدرة قطع 6 كيلو أمبير. لدارات الإنارة والمقابس المنزلية.',
    category: 'Circuit Breakers',
    imageSlug: 'breaker-16a',
  },
  {
    sku: 'SCH-32A-2P',
    name: 'Schneider Double-Pole MCB 32A',
    nameAr: 'قاطع شنايدر ثنائي القطب 32 أمبير',
    brand: 'Schneider',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '9.8000',
    sellingPrice: '16.00',
    minimumStock: 10,
    openingStockQuantity: 45,
    description:
      'Double-pole miniature circuit breaker, 32A. For water heaters and air-conditioning units.',
    descriptionAr: 'قاطع آلي ثنائي القطب، 32 أمبير. لسخانات المياه ووحدات التكييف.',
    category: 'Circuit Breakers',
    imageSlug: 'breaker-32a',
  },
  {
    sku: 'CBL-25-100',
    name: 'Copper Installation Cable 2.5mm² — 100m Roll',
    nameAr: 'سلك نحاس للتمديدات 2.5 مم² — لفّة 100 متر',
    brand: 'Libancable',
    unit: 'roll',
    unitAr: 'لفّة',
    costPrice: '38.5000',
    sellingPrice: '55.00',
    minimumStock: 5,
    openingStockQuantity: 18,
    description: 'Single-core copper cable insulated with PVC, 2.5mm², 100 m roll.',
    descriptionAr: 'سلك نحاس أحادي القلب معزول بـ PVC، 2.5 مم²، لفّة 100 متر.',
    category: 'Cables & Wires',
    imageSlug: 'cable-2-5',
  },
  {
    sku: 'CBL-15-100',
    name: 'Copper Installation Cable 1.5mm² — 100m Roll',
    nameAr: 'سلك نحاس للتمديدات 1.5 مم² — لفّة 100 متر',
    brand: 'Libancable',
    unit: 'roll',
    unitAr: 'لفّة',
    costPrice: '26.0000',
    sellingPrice: '39.00',
    minimumStock: 5,
    openingStockQuantity: 22,
    description:
      'Single-core copper cable insulated with PVC, 1.5mm², 100 m roll. For lighting circuits.',
    descriptionAr: 'سلك نحاس أحادي القلب معزول بـ PVC، 1.5 مم²، لفّة 100 متر. لدارات الإنارة.',
    category: 'Cables & Wires',
    imageSlug: 'cable-1-5',
  },
  {
    sku: 'LEG-2G-1W',
    name: 'Legrand Two-Gang One-Way Switch',
    nameAr: 'مفتاح ليغراند بضغطتين واتجاه واحد',
    brand: 'Legrand',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '3.1000',
    sellingPrice: '5.75',
    minimumStock: 25,
    openingStockQuantity: 90,
    description: 'Two-gang one-way wall switch with white plate, 10A.',
    descriptionAr: 'مفتاح حائط بضغطتين واتجاه واحد مع واجهة بيضاء، 10 أمبير.',
    category: 'Switches & Sockets',
    imageSlug: 'wall-switch',
  },
  {
    sku: 'SKT-SCH-16',
    name: 'Schuko Earthed Socket',
    nameAr: 'مقبس شوكو مؤرَّض',
    brand: 'Legrand',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '4.9000',
    sellingPrice: '8.50',
    minimumStock: 20,
    openingStockQuantity: 64,
    description: 'Earthed Schuko socket 16A, German standard, with mounting plate.',
    descriptionAr: 'مقبس مؤرَّض 16 أمبير، معيار ألماني، مع واجهة تثبيت.',
    category: 'Switches & Sockets',
    imageSlug: 'wall-socket',
  },
  {
    sku: 'LED-BAT-36',
    name: 'LED Batten Light 120cm 36W',
    nameAr: 'كشاف LED خطي 120 سم 36 واط',
    brand: 'Philips',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '11.2000',
    sellingPrice: '19.00',
    minimumStock: 12,
    openingStockQuantity: 38,
    description:
      '36W LED batten, 120 cm, neutral white 4000K. Replaces a 2×36W fluorescent fitting.',
    descriptionAr:
      'كشاف LED بقدرة 36 واط، 120 سم، أبيض محايد 4000K. يغني عن وحدة فلورسنت 2×36 واط.',
    category: 'Lighting',
    imageSlug: 'led-batten',
  },
  {
    sku: 'LED-E27-12',
    name: 'LED Bulb E27 12W Daylight',
    nameAr: 'لمبة LED بقاعدة E27 قدرة 12 واط ضوء نهاري',
    brand: 'Philips',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '1.8000',
    sellingPrice: '3.50',
    minimumStock: 40,
    openingStockQuantity: 15,
    description:
      '12W LED bulb, E27 base, daylight 6500K. Direct replacement for a 100W incandescent bulb.',
    descriptionAr:
      'لمبة LED بقدرة 12 واط، قاعدة E27، ضوء نهاري 6500K. بديل مباشر للامبة متوهجة 100 واط.',
    category: 'Lighting',
    imageSlug: 'led-bulb',
  },
  {
    sku: 'TAP-PVC-BK',
    name: 'PVC Insulation Tape — Black',
    nameAr: 'شريط عازل PVC — أسود',
    brand: '3M',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '0.4500',
    sellingPrice: '1.00',
    minimumStock: 50,
    openingStockQuantity: 4,
    description: 'Self-adhesive PVC electrical insulation tape, 19 mm × 20 m, black.',
    descriptionAr: 'شريط عازل كهربائي لاصق من PVC، 19 مم × 20 م، أسود.',
    category: 'Tools & Accessories',
    imageSlug: 'pvc-tape',
  },
  {
    sku: 'CLP-25-100',
    name: 'Cable Clips 2.5mm (Box of 100)',
    nameAr: 'مشابك كابلات 2.5 مم (علبة 100)',
    unit: 'box',
    unitAr: 'علبة',
    costPrice: '1.2000',
    sellingPrice: '2.50',
    minimumStock: 20,
    openingStockQuantity: 55,
    description: 'Plastic nail-in cable clips for 2.5mm² cable, box of 100.',
    descriptionAr: 'مشابك بلاستيكية لكابلات 2.5 مم²، بالتسمير، علبة 100.',
    category: 'Tools & Accessories',
    imageSlug: 'cable-clips',
  },
  {
    sku: 'PLM-BM-01',
    name: 'Single-Lever Basin Mixer Tap — Chrome',
    nameAr: 'خلاط مغسلة بذراع واحد كروم',
    brand: 'Grohe',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '28.0000',
    sellingPrice: '45.00',
    minimumStock: 6,
    openingStockQuantity: 14,
    description: 'Single-lever basin mixer, polished chrome, with pop-up waste.',
    descriptionAr: 'خلاط مغسلة بذراع واحد، كروم مصقول، مع سيفون منبثق.',
    category: 'Plumbing & Sanitary',
    imageSlug: 'basin-mixer',
  },
  {
    sku: 'PLM-BV-12',
    name: 'Brass Ball Valve 1/2 inch',
    nameAr: 'صمام كروي نحاسي 1/2 إنش',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '3.4000',
    sellingPrice: '6.50',
    minimumStock: 30,
    openingStockQuantity: 72,
    description: 'Full-bore brass ball valve, 1/2 inch, female thread, lever handle.',
    descriptionAr: 'صمام كروي نحاسي مفتوح بالكامل، 1/2 إنش، سنّ أنثوي، بمقبض رافعة.',
    category: 'Plumbing & Sanitary',
    imageSlug: 'ball-valve',
  },
  {
    sku: 'PLM-PPR-20',
    name: 'PPR Pipe 20mm — 4m Length',
    nameAr: 'أنبوب PPR 20 مم — طول 4 أمتار',
    unit: 'length',
    unitAr: 'طول',
    costPrice: '2.9000',
    sellingPrice: '5.00',
    minimumStock: 40,
    openingStockQuantity: 160,
    description: 'PPR pipe for hot and cold water, 20 mm diameter, 4 m length.',
    descriptionAr: 'أنبوب PPR للماء الساخن والبارد، قطر 20 مم، طول 4 أمتار.',
    category: 'Plumbing & Sanitary',
    imageSlug: 'ppr-pipe',
  },
  {
    sku: 'PLM-HOSE-40',
    name: 'Braided Flexible Hose 1/2 inch — 40cm',
    nameAr: 'خرطوم مرن مجدول 1/2 إنش — 40 سم',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '1.5000',
    sellingPrice: '3.00',
    minimumStock: 40,
    openingStockQuantity: 95,
    description: 'Stainless-steel braided flexible hose, 1/2 inch × 1/2 inch, 40 cm.',
    descriptionAr: 'خرطوم مرن مجدول من الفولاذ المقاوم للصدأ، 1/2 إنش × 1/2 إنش، 40 سم.',
    category: 'Plumbing & Sanitary',
    imageSlug: 'braided-hose',
  },
  // The four below exist for their *names* as much as their prices: a long name
  // and a long description are what break a table cell, a card and a WhatsApp
  // message, and none of the short entries above would have shown that.
  {
    sku: 'SCH-RCD-4P-40-30',
    name: 'Schneider 4-Pole RCD 40A 30mA — Earth Leakage Protection',
    nameAr: 'قاطع تفاضلي شنايدر رباعي المسارات 40 أمبير 30 ميلي أمبير — حماية من التسرب الأرضي',
    brand: 'Schneider',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '42.0000',
    sellingPrice: '68.00',
    minimumStock: 4,
    openingStockQuantity: 10,
    description:
      '4-pole residual current device (RCD), 40A, 30mA sensitivity, protecting people from earth leakage and electric shock on circuits feeding more than one sub-circuit.',
    descriptionAr:
      'قاطع تفاضلي (RCD) رباعي المسارات، 40 أمبير، حساسية 30 ميلي أمبير، يحمي الأشخاص من ' +
      'التسرب الأرضي والصدمة الكهربائية في الدارات التي تتغذى على أكثر من دائرة فرعية.',
    category: 'Circuit Breakers',
    imageSlug: 'rcd-breaker',
  },
  {
    sku: 'SKT-SCH-2G-IP44',
    name: 'Schuko Double Socket with Splash Cover',
    nameAr: 'مقبس شوكو مزدوج مع غطاء واقٍ من الرطوبة',
    brand: 'Legrand',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '8.2000',
    sellingPrice: '14.50',
    minimumStock: 15,
    openingStockQuantity: 40,
    description:
      'Double earthed socket 16A with IP44 splash-proof cover. For bathrooms, kitchens, balconies and areas exposed to spray.',
    descriptionAr:
      'مقبس مزدوج مؤرَّض 16 أمبير مع غطاء واقٍ بدرجة حماية IP44. للحمّامات والمطابخ ' +
      'والشرفات والأماكن المكشوفة من الرذاذ.',
    category: 'Switches & Sockets',
    imageSlug: 'outdoor-socket',
  },
  {
    sku: 'LED-FLD-50-IP65',
    name: 'Outdoor LED Floodlight 50W — Black Aluminium',
    nameAr: 'كشاف LED خارجي مقاوم للماء 50 واط بجسم من الألمنيوم الأسود',
    brand: 'Philips',
    unit: 'piece',
    unitAr: 'قطعة',
    costPrice: '18.5000',
    sellingPrice: '31.00',
    minimumStock: 8,
    openingStockQuantity: 26,
    description:
      '50W LED floodlight, 6500K white light, IP65 rated against water and dust, die-cast aluminium body and impact-resistant glass. For construction yards and shop entrances.',
    descriptionAr:
      'كشاف ليد (فلود) بقدرة 50 واط، ضوء أبيض 6500K، بدرجة حماية IP65 ضد الماء والغبار، ' +
      'بجسم من الألمنيوم المصبوب وزجاج مقاوم للصدمات. لساحات البناء ومداخل المتاجر.',
    category: 'Lighting',
    imageSlug: 'led-floodlight',
  },
  {
    sku: 'PLM-SHW-THERM',
    name: 'Thermostatic Shower Mixer Set with Riser Rail & Hand Shower',
    nameAr: 'خلاط دش حراري أحادي الذراع مع عمود ومسّاك ومبدّل أوضاع',
    brand: 'Grohe',
    unit: 'set',
    unitAr: 'طقم',
    costPrice: '62.0000',
    sellingPrice: '98.00',
    minimumStock: 3,
    openingStockQuantity: 7,
    description:
      'Polished chrome thermostatic shower mixer set, with temperature control valve, anti-scald safety, adjustable riser rail, shower arm and mode diverter. Includes connection hoses and mounting fittings.',
    descriptionAr:
      'طقم خلاط دش حراري كروم مصقول، مع صمّام تحكّم في الحرارة وأمن ضد الحرق، وعمود غسّال ' +
      'بارتفاع متغيّر وذراع دش ومبدّل أوضاع. يشمل خراطيم التوصيل ووصلات التثبيت.',
    category: 'Plumbing & Sanitary',
    imageSlug: 'shower-mixer',
  },
];

/**
 * Public base URL of the storefront, where the demo product photos are served.
 *
 * The photos live in the frontend (`public/demo/products/`) and are referenced by
 * absolute URL — the API never serves image files itself. Overridable so a
 * different demo host or port can be used without touching this file.
 */
const DEMO_PUBLIC_URL = (process.env.DEMO_PUBLIC_URL ?? 'http://localhost:3000').replace(
  /\/+$/,
  '',
);

/** Where the frontend serves the demo photos from, for the missing-file warning. */
const DEMO_PRODUCTS_DIR = resolve(__dirname, '../../frontend/public/demo/products');

/** Dates relative to now, so the sample history always looks recent. */
function daysAgo(days: number, hour = 10): Date {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(hour, 0, 0, 0);
  return date;
}

async function seed(): Promise<void> {
  const logger = new Logger('Seed');
  const app = await NestFactory.createApplicationContext(AppModule, {
    // `log` is included so the seed reports its progress; Nest's startup banner is
    // not, because it would bury the useful lines.
    logger: ['error', 'warn', 'log'],
  });

  const config = app.get(ConfigService);
  const prisma = app.get(PrismaService);

  try {
    const existingProducts = await prisma.product.count();
    if (existingProducts > 0) {
      logger.error(
        `Refusing to seed: the database already contains ${existingProducts} product(s). ` +
          'Run `npm run db:reset` if you really want to start over.',
      );
      process.exitCode = 1;
      return;
    }

    // ── Admin ─────────────────────────────────────────────────────────────────
    // Normalised exactly like the login DTO normalises input, so an ADMIN_USERNAME
    // of "Owner" still produces an account that "owner" can sign into.
    const username = normalizeUsername(config.getOrThrow<string>('seedAdmin.username'));
    const password = config.getOrThrow<string>('seedAdmin.password');
    const authService = app.get(AuthService);

    await prisma.admin.upsert({
      where: { username },
      update: {},
      create: {
        username,
        passwordHash: await authService.hashPassword(password),
        isActive: true,
      },
    });
    logger.log(`Admin account ready: "${username}"`);

    // ── Settings ──────────────────────────────────────────────────────────────
    //
    // The demo storefront is English-primary with an Arabic translation beside
    // every customer-facing text. Everything that could be mistaken for a real
    // shop is deliberately not: "Demo Street" is not a street, and the all-zero
    // phone and WhatsApp numbers cannot belong to anybody. A development dataset
    // that used a real number would send a tester's enquiry — or, worse, a
    // customer's — to a stranger.
    //
    // Every other setting (logo, currency, social links, reorder default) comes
    // from `DEFAULT_SETTINGS` rather than being repeated here, so the storefront,
    // the admin placeholder and the seed cannot drift apart.
    const settings: Record<SettingKey, string> = {
      ...DEFAULT_SETTINGS,
      [SETTING_KEYS.storeName]: 'Store Management System',
      [SETTING_KEYS.storeNameAr]: 'نظام إدارة المتجر',
      [SETTING_KEYS.storeTagline]: 'Electrical & plumbing supplies for home and workshop',
      [SETTING_KEYS.storeTaglineAr]: 'كهربائيات وصحية للبيت والورشة',
      [SETTING_KEYS.storeDescription]:
        'Electrical parts, lighting and sanitary fittings for homes, shops and contractors. ' +
        'Browse the catalogue and order on WhatsApp — cash on pickup or delivery.',
      [SETTING_KEYS.storeDescriptionAr]:
        'قطع كهربائية وتجهيزات صحية للمنازل والمتاجر والمقاولين. ' +
        'تصفّح الكتالوج واطلب عبر واتساب — الدفع نقداً عند الاستلام أو التوصيل.',
      [SETTING_KEYS.storeAddress]: 'Demo Street, Ashrafieh, Beirut, Lebanon (demo address)',
      [SETTING_KEYS.storeAddressAr]: 'شارع الاختبار، الأشرفية، بيروت، لبنان (عنوان تجريبي)',
      [SETTING_KEYS.storePhone]: '07 000 000',
      [SETTING_KEYS.storeWhatsappNumber]: '96170000000',
      [SETTING_KEYS.storeEmail]: 'demo@example.com',
      [SETTING_KEYS.storeOpeningHours]: 'Open daily, 8:00 – 16:00',
      [SETTING_KEYS.storeOpeningHoursAr]: 'مفتوح كل يوم، 8:00 – 16:00',
    };

    for (const [key, value] of Object.entries(settings)) {
      await prisma.setting.upsert({
        where: { key },
        update: {},
        create: { key, value },
      });
    }
    logger.log('Store settings seeded');

    // ── Expense categories ────────────────────────────────────────────────────
    const expensesService = app.get(ExpensesService);
    const expenseCategories = await expensesService.findCategories();
    const existingCategoryNames = new Set(expenseCategories.map((row) => row.name));

    for (const category of SEED_EXPENSE_CATEGORIES) {
      if (!existingCategoryNames.has(category.name)) {
        await expensesService.createCategory(category);
      }
    }
    logger.log(`${SEED_EXPENSE_CATEGORIES.length} expense categories ready`);

    // ── Categories ────────────────────────────────────────────────────────────
    const categoriesService = app.get(CategoriesService);
    const categoryIdByName = new Map<string, string>();

    for (const [index, category] of SEED_CATEGORIES.entries()) {
      const created = await categoriesService.create({ ...category, sortOrder: index });
      categoryIdByName.set(category.name, created.id);
    }
    logger.log(`${SEED_CATEGORIES.length} categories created`);

    // ── Suppliers ─────────────────────────────────────────────────────────────
    const suppliersService = app.get(SuppliersService);
    const suppliers = [];
    for (const supplier of SEED_SUPPLIERS) {
      suppliers.push(await suppliersService.create(supplier));
    }
    logger.log(`${suppliers.length} suppliers created`);

    // ── Products, each with the stock already on the shelf and one demo photo ─
    const productsService = app.get(ProductsService);
    const productIdBySku = new Map<string, string>();
    let imagesAttached = 0;
    const missingImages: string[] = [];

    for (const product of SEED_PRODUCTS) {
      const created = await productsService.create({
        name: product.name,
        nameAr: product.nameAr,
        categoryId: categoryIdByName.get(product.category) as string,
        sku: product.sku,
        brand: product.brand,
        unit: product.unit,
        unitAr: product.unitAr,
        description: product.description,
        descriptionAr: product.descriptionAr,
        costPrice: product.costPrice,
        sellingPrice: product.sellingPrice,
        minimumStock: product.minimumStock,
        openingStockQuantity: product.openingStockQuantity,
      });

      productIdBySku.set(product.sku, created.id);

      // The demo photo is served by the storefront, not by this API. The URL is
      // stored even when the file has not been downloaded yet — a missing file is
      // a cosmetic gap on the storefront, not a reason to leave products photoless.
      const fileName = `${product.imageSlug}.jpg`;
      if (!existsSync(resolve(DEMO_PRODUCTS_DIR, fileName))) {
        missingImages.push(fileName);
      }

      await productsService.addImage(created.id, {
        imageUrl: `${DEMO_PUBLIC_URL}/demo/products/${fileName}`,
        isPrimary: true,
      });
      imagesAttached += 1;
    }

    logger.log(`${productIdBySku.size} products created with opening stock movements`);
    logger.log(`${imagesAttached} product images attached (primary, one per product)`);
    if (missingImages.length > 0) {
      logger.warn(
        `Demo photo file(s) not found yet in ${DEMO_PRODUCTS_DIR}: ${missingImages.join(', ')}. ` +
          'The image URLs were still seeded; the storefront will show them once the files exist.',
      );
    }

    // ── Purchases: stock in, weighted average cost recalculated ───────────────
    const purchasesService = app.get(PurchasesService);
    const requireProduct = (sku: string): string => {
      const id = productIdBySku.get(sku);
      if (!id) {
        throw new Error(`Seed product "${sku}" was not created`);
      }
      return id;
    };

    const monthlyRestock = await purchasesService.create({
      supplierId: suppliers[0].id,
      purchaseDate: daysAgo(21, 9).toISOString(),
      notes: 'Monthly stock replenishment — electrical. Paid cash on delivery.',
      items: [
        // Bought above the opening cost, so the weighted average genuinely moves.
        { productId: requireProduct('SCH-16A-1P'), quantity: 100, unitCost: '4.4000' },
        { productId: requireProduct('CBL-25-100'), quantity: 10, unitCost: '40.0000' },
        { productId: requireProduct('LED-E27-12'), quantity: 200, unitCost: '1.9500' },
        { productId: requireProduct('TAP-PVC-BK'), quantity: 300, unitCost: '0.5000' },
      ],
    });

    await purchasesService.create({
      supplierId: suppliers[2].id,
      purchaseDate: daysAgo(14, 11).toISOString(),
      notes: 'Sanitary order — cash.',
      items: [
        { productId: requireProduct('PLM-BM-01'), quantity: 10, unitCost: '29.5000' },
        { productId: requireProduct('PLM-PPR-20'), quantity: 50, unitCost: '3.0000' },
      ],
    });

    await purchasesService.create({
      supplierId: suppliers[1].id,
      purchaseDate: daysAgo(16, 10).toISOString(),
      notes: 'New arrival — RCDs and outdoor floodlights.',
      items: [
        { productId: requireProduct('SCH-RCD-4P-40-30'), quantity: 20, unitCost: '42.5000' },
        { productId: requireProduct('SKT-SCH-2G-IP44'), quantity: 60, unitCost: '8.4000' },
        { productId: requireProduct('LED-FLD-50-IP65'), quantity: 40, unitCost: '19.0000' },
        { productId: requireProduct('PLM-SHW-THERM'), quantity: 12, unitCost: '63.0000' },
      ],
    });

    // Two cable rolls arrived damaged and went back to the supplier. The return
    // reverses the cost that was actually paid on the purchase line, which is why
    // it carries no price of its own.
    await purchasesService.createReturn(monthlyRestock.purchase.id, {
      returnDate: daysAgo(11, 10).toISOString(),
      reason: 'Two rolls arrived damaged from the supplier — returned unused.',
      items: [{ productId: requireProduct('CBL-25-100'), quantity: 2 }],
    });

    logger.log('3 purchases and 1 purchase return recorded — weighted average cost recalculated');

    // ── Sales: stock out, cost frozen per line ────────────────────────────────
    const salesService = app.get(SalesService);

    const salePlan: SeedSale[] = [
      {
        daysAgo: 9,
        hour: 10,
        notes: 'Cash sale — walk-in customer.',
        lines: [
          { sku: 'SCH-16A-1P', quantity: 6 },
          { sku: 'CBL-25-100', quantity: 2 },
        ],
      },
      {
        key: 'electrician',
        daysAgo: 7,
        hour: 15,
        notes: 'Cash sale — electrician, site job.',
        lines: [
          { sku: 'SCH-32A-2P', quantity: 4 },
          { sku: 'SCH-RCD-4P-40-30', quantity: 3 },
          { sku: 'LEG-2G-1W', quantity: 12 },
          { sku: 'SKT-SCH-16', quantity: 8 },
          { sku: 'SKT-SCH-2G-IP44', quantity: 10 },
          { sku: 'TAP-PVC-BK', quantity: 20 },
        ],
      },
      {
        daysAgo: 5,
        hour: 12,
        notes: 'Cash sale — plumber, apartment renovation.',
        lines: [
          { sku: 'PLM-PPR-20', quantity: 30 },
          { sku: 'PLM-BV-12', quantity: 10 },
          { sku: 'PLM-HOSE-40', quantity: 12 },
          { sku: 'PLM-SHW-THERM', quantity: 2 },
        ],
      },
      {
        daysAgo: 3,
        hour: 17,
        // Demonstrates a negotiated price: the batten sold below catalogue value.
        // The cost recorded on the line is unaffected, which is the whole point of
        // capturing `unitCostAtSale` rather than deriving profit from the price.
        notes: 'Cash sale — bulk order, price agreed on the spot.',
        lines: [
          { sku: 'LED-BAT-36', quantity: 8, unitPrice: '17.50' },
          { sku: 'CBL-15-100', quantity: 3 },
        ],
      },
      {
        daysAgo: 1,
        hour: 11,
        notes: 'Cash sale — walk-in customer, paid on delivery.',
        lines: [
          { sku: 'LED-E27-12', quantity: 24 },
          { sku: 'LED-FLD-50-IP65', quantity: 6 },
          { sku: 'CLP-25-100', quantity: 6 },
          { sku: 'PLM-BM-01', quantity: 2 },
        ],
      },
      {
        // Today, so the dashboard's "today" cards have something to show.
        // These quantities are chosen to leave the catalogue in the two states the
        // owner most needs to see demonstrated: the clips sell out completely, and
        // the battens fall below their reorder level.
        daysAgo: 0,
        hour: 9,
        notes: 'Cash sale — contractor, small job.',
        lines: [
          { sku: 'LED-BAT-36', quantity: 22 },
          { sku: 'CLP-25-100', quantity: 49 },
          { sku: 'PLM-BV-12', quantity: 5 },
        ],
      },
    ];

    const createdSaleIds = new Map<string, string>();
    const requireSale = (key: string): string => {
      const id = createdSaleIds.get(key);
      if (!id) {
        throw new Error(`Seed sale "${key}" was not created`);
      }
      return id;
    };

    for (const sale of salePlan) {
      const created = await salesService.create({
        saleDate: daysAgo(sale.daysAgo, sale.hour).toISOString(),
        notes: sale.notes,
        items: sale.lines.map((line) => ({
          productId: requireProduct(line.sku),
          quantity: line.quantity,
          ...(line.unitPrice ? { unitPrice: line.unitPrice } : {}),
        })),
      });

      if (sale.key) {
        createdSaleIds.set(sale.key, created.sale.id);
      }
    }

    // The electrician's customer brought two sockets back the next day — the wrong
    // finish. Price and cost both come from the original line, so the reversal
    // matches what was booked rather than a number invented now.
    await salesService.createReturn(requireSale('electrician'), {
      returnDate: daysAgo(6, 10).toISOString(),
      reason: 'Customer returned two pieces — wrong finish.',
      items: [{ productId: requireProduct('SKT-SCH-16'), quantity: 2 }],
    });

    logger.log(
      `${salePlan.length} sales and 1 customer return recorded — stock decreased, cost captured per line`,
    );

    // ── Expenses ──────────────────────────────────────────────────────────────
    const refreshedCategories = await expensesService.findCategories();
    const expenseCategoryIdByName = new Map(refreshedCategories.map((row) => [row.name, row.id]));

    const expensePlan = [
      {
        category: 'Rent',
        amount: '450.00',
        description: 'Shop rent — current month',
        descriptionAr: 'إيجار المتجر — الشهر الحالي',
        days: 12,
      },
      {
        category: 'Electricity',
        amount: '78.50',
        description: 'Electricity bill — current month',
        descriptionAr: 'فاتورة كهرباء — الشهر الحالي',
        days: 8,
      },
      {
        category: 'Internet',
        amount: '35.00',
        description: 'Internet subscription — current month',
        descriptionAr: 'اشتراك إنترنت — الشهر الحالي',
        days: 6,
      },
      {
        category: 'Transport',
        amount: '22.00',
        description: 'Delivery van fuel',
        descriptionAr: 'وقود سيارة التوصيل',
        days: 4,
      },
      {
        category: 'Maintenance',
        amount: '60.00',
        description: 'Shop front mesh repair',
        descriptionAr: 'تصليح شبك المتجر',
        days: 2,
      },
    ];

    for (const expense of expensePlan) {
      await expensesService.create({
        expenseCategoryId: expenseCategoryIdByName.get(expense.category) as string,
        amount: expense.amount,
        description: expense.description,
        descriptionAr: expense.descriptionAr,
        expenseDate: daysAgo(expense.days, 9).toISOString(),
      });
    }

    logger.log(`${expensePlan.length} expenses recorded`);

    // ── Summary ───────────────────────────────────────────────────────────────
    const storeName = (await app.get(SettingsService).getAdminSettings()).storeName;

    logger.log('──────────────────────────────────────────────────────────────');
    logger.log(`Seed complete for "${storeName}"`);
    logger.log(`Sign in at the admin UI as "${username}".`);
    logger.log('The address, phone and WhatsApp number are fictional test values.');
    logger.log('Replace them in Admin → Settings before going live, or the');
    logger.log('storefront\'s "Order via WhatsApp" button sends nothing anywhere.');
    logger.log('──────────────────────────────────────────────────────────────');
  } finally {
    await app.close();
  }
}

seed().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
