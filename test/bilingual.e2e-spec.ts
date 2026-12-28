import request from 'supertest';

import { createHarness, Harness, Session, signIn, write } from './harness';

/**
 * Bilingual behaviour, end to end.
 *
 * English is the default for every response. Arabic is selected per request by
 * `?lang=ar` or `Accept-Language: ar` (with `x-locale` and the `store_locale`
 * cookie as fallbacks): messages come back in Arabic and catalogue/settings text
 * resolves the `*Ar` column, falling back to the base column when it is empty.
 */
describe('Bilingual responses (e2e)', () => {
  let harness: Harness;
  let session: Session;
  let categoryId: string;
  let bilingualProductId: string;
  let bilingualProductSlug: string;
  let englishOnlyProductSlug: string;

  beforeAll(async () => {
    harness = await createHarness();
    session = await signIn(harness);

    const category = await write(session, 'post', '/api/admin/categories')
      .send({
        name: `Bilingual Category ${harness.unique}`,
        nameAr: `تصنيف ثنائي اللغة ${harness.unique}`,
        description: 'English category description',
        descriptionAr: 'وصف التصنيف بالعربية',
      })
      .expect(201);
    categoryId = category.body.data.id;

    const bilingual = await write(session, 'post', '/api/admin/products')
      .send({
        name: `Bilingual Breaker ${harness.unique}`,
        nameAr: `قاطع ثنائي اللغة ${harness.unique}`,
        description: 'English product description',
        descriptionAr: 'وصف المنتج بالعربية',
        unit: 'piece',
        unitAr: 'قطعة',
        categoryId,
        sku: `BI-${harness.unique}`,
        costPrice: '4.2500',
        sellingPrice: '7.50',
        openingStockQuantity: 5,
      })
      .expect(201);
    bilingualProductId = bilingual.body.data.id;
    bilingualProductSlug = bilingual.body.data.slug;

    const englishOnly = await write(session, 'post', '/api/admin/products')
      .send({
        name: `English Only ${harness.unique}`,
        categoryId,
        sku: `EN-${harness.unique}`,
        costPrice: '1.0000',
        sellingPrice: '2.00',
        openingStockQuantity: 1,
      })
      .expect(201);
    englishOnlyProductSlug = englishOnly.body.data.slug;
  });

  afterAll(async () => {
    if (harness) {
      await harness.close();
    }
  });

  describe('the default locale is English', () => {
    it('returns English validation messages', async () => {
      const response = await write(session, 'post', '/api/admin/products').send({});

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('Validation failed');
      expect(response.body.errors.name).toContain('Name is required');
    });

    it('returns English catalogue names and descriptions', async () => {
      const response = await request(harness.server())
        .get(`/api/public/products/${bilingualProductSlug}`)
        .expect(200);

      expect(response.body.data.name).toBe(`Bilingual Breaker ${harness.unique}`);
      expect(response.body.data.description).toBe('English product description');
      expect(response.body.data.unit).toBe('piece');
      expect(response.body.data.category.name).toBe(`Bilingual Category ${harness.unique}`);
    });

    it('returns the base store settings', async () => {
      const response = await request(harness.server()).get('/api/public/settings').expect(200);

      expect(response.body.data.storeName).toBe('Electrical & Sanitary Supplies Store');
      expect(response.body.data.tagline).toBe('Electrical & sanitary supplies for every project');
    });
  });

  describe('Arabic via ?lang=ar', () => {
    it('returns Arabic catalogue names, descriptions and units', async () => {
      const response = await request(harness.server())
        .get(`/api/public/products/${bilingualProductSlug}?lang=ar`)
        .expect(200);

      expect(response.body.data.name).toBe(`قاطع ثنائي اللغة ${harness.unique}`);
      expect(response.body.data.description).toBe('وصف المنتج بالعربية');
      expect(response.body.data.unit).toBe('قطعة');
      expect(response.body.data.category.name).toBe(`تصنيف ثنائي اللغة ${harness.unique}`);
    });

    it('accepts ?lang=ar on query-validated routes', async () => {
      // `lang` is a locale selector, not a business parameter: the whitelisting
      // ValidationPipe must not reject it as an unknown property.
      const response = await request(harness.server())
        .get(`/api/public/products?lang=ar&search=${encodeURIComponent('قاطع ثنائي')}`)
        .expect(200);

      expect(response.body.data.items.length).toBeGreaterThan(0);
      expect(response.body.data.items[0].name).toContain('قاطع ثنائي اللغة');
    });

    it('falls back to the base column when no Arabic translation exists', async () => {
      const response = await request(harness.server())
        .get(`/api/public/products/${englishOnlyProductSlug}?lang=ar`)
        .expect(200);

      expect(response.body.data.name).toBe(`English Only ${harness.unique}`);
    });

    it('returns Arabic validation messages', async () => {
      const response = await write(session, 'post', '/api/admin/products')
        .set('Accept-Language', 'ar')
        .send({});

      expect(response.status).toBe(400);
      expect(response.body.message).toBe('فشل التحقق من صحة البيانات');
      expect(response.body.errors.name).toContain('الاسم مطلوب');
    });

    it('returns Arabic store settings', async () => {
      const response = await request(harness.server())
        .get('/api/public/settings?lang=ar')
        .expect(200);

      expect(response.body.data.storeName).toBe('متجر المستلزمات الكهربائية والصحية');
      expect(response.body.data.tagline).toBe('مستلزمات كهربائية وصحية لكل الأعمال');
      expect(response.body.data.address).toBe('');
    });
  });

  describe('Arabic via Accept-Language', () => {
    it('returns Arabic catalogue text and messages', async () => {
      const product = await request(harness.server())
        .get(`/api/public/products/${bilingualProductSlug}`)
        .set('Accept-Language', 'ar-LB,ar;q=0.9,en;q=0.5')
        .expect(200);
      expect(product.body.data.name).toBe(`قاطع ثنائي اللغة ${harness.unique}`);

      const validation = await write(session, 'post', '/api/admin/products')
        .set('Accept-Language', 'ar-LB')
        .send({});
      expect(validation.status).toBe(400);
      expect(validation.body.message).toBe('فشل التحقق من صحة البيانات');
    });

    it('lets ?lang= override Accept-Language', async () => {
      const response = await request(harness.server())
        .get(`/api/public/products/${bilingualProductSlug}?lang=en`)
        .set('Accept-Language', 'ar')
        .expect(200);

      expect(response.body.data.name).toBe(`Bilingual Breaker ${harness.unique}`);
    });
  });

  describe('Arabic via the x-locale header and store_locale cookie', () => {
    it('honours x-locale: ar', async () => {
      const response = await request(harness.server())
        .get(`/api/public/products/${bilingualProductSlug}`)
        .set('x-locale', 'ar')
        .expect(200);

      expect(response.body.data.name).toBe(`قاطع ثنائي اللغة ${harness.unique}`);
    });

    it('honours the store_locale cookie as a fallback', async () => {
      const response = await request(harness.server())
        .get(`/api/public/products/${bilingualProductSlug}`)
        .set('Cookie', 'store_locale=ar')
        .expect(200);

      expect(response.body.data.name).toBe(`قاطع ثنائي اللغة ${harness.unique}`);
    });
  });

  describe('admin settings edit both languages independently of the request locale', () => {
    it('returns raw base values alongside the *Ar fields even in Arabic mode', async () => {
      const response = await session.agent
        .get('/api/admin/settings')
        .set('Accept-Language', 'ar')
        .expect(200);

      // The admin form edits both languages at once, so the base fields must not
      // be swapped for the Arabic text when the request itself is Arabic.
      expect(response.body.data.storeName).toBe('Electrical & Sanitary Supplies Store');
      expect(response.body.data.storeNameAr).toBe('متجر المستلزمات الكهربائية والصحية');
      expect(response.body.data.taglineAr).toBe('مستلزمات كهربائية وصحية لكل الأعمال');
      expect(response.body.data.openingHoursAr).toBe('مفتوح كل يوم، 8:00 – 16:00');
      expect(response.body.data).toHaveProperty('descriptionAr');
      expect(response.body.data).toHaveProperty('addressAr');
    });

    it('saves the *Ar fields and serves them only in Arabic mode', async () => {
      const keys = [
        'store.name',
        'store.name_ar',
        'store.tagline_ar',
        'store.description_ar',
        'store.address_ar',
        'store.opening_hours_ar',
      ];
      const original = await harness.prisma.setting.findMany({
        where: { key: { in: keys } },
      });

      const arName = `متجر اختبار ${harness.unique}`;
      const arTagline = `شعار اختبار ${harness.unique}`;
      try {
        const updated = await write(session, 'patch', '/api/admin/settings')
          .send({
            taglineAr: arTagline,
            descriptionAr: 'وصف تجريبي بالعربية',
            addressAr: 'عنوان تجريبي بالعربية',
            openingHoursAr: 'مفتوح يومياً من 8 إلى 16',
          })
          .expect(200);
        expect(updated.body.data.taglineAr).toBe(arTagline);

        // Also set the Arabic store name through its own field.
        await write(session, 'patch', '/api/admin/settings')
          .send({ storeNameAr: arName })
          .expect(200);

        const english = await request(harness.server()).get('/api/public/settings').expect(200);
        expect(english.body.data.storeName).toBe('Electrical & Sanitary Supplies Store');
        expect(english.body.data.tagline).toBe('Electrical & sanitary supplies for every project');

        const arabic = await request(harness.server())
          .get('/api/public/settings?lang=ar')
          .expect(200);
        expect(arabic.body.data.storeName).toBe(arName);
        expect(arabic.body.data.tagline).toBe(arTagline);
        expect(arabic.body.data.description).toBe('وصف تجريبي بالعربية');
        expect(arabic.body.data.address).toBe('عنوان تجريبي بالعربية');
        expect(arabic.body.data.openingHours).toBe('مفتوح يومياً من 8 إلى 16');
      } finally {
        await harness.prisma.$transaction([
          harness.prisma.setting.deleteMany({ where: { key: { in: keys } } }),
          harness.prisma.setting.createMany({ data: original }),
        ]);
      }
    });

    it('validates the *Ar fields with the same limits as the base fields', async () => {
      const response = await write(session, 'patch', '/api/admin/settings')
        .set('Accept-Language', 'ar')
        .send({ storeNameAr: 'x'.repeat(121) });

      expect(response.status).toBe(400);
      expect(response.body.errors.storeNameAr).toContain('اسم المتجر طويل جداً (الحد 120 حرف)');
    });
  });

  describe('the admin product list is localized but still carries the Arabic text', () => {
    it('returns the Arabic name in Arabic mode and the English name by default', async () => {
      const english = await session.agent
        .get(
          `/api/admin/products?search=${encodeURIComponent(`Bilingual Breaker ${harness.unique}`)}`,
        )
        .expect(200);
      expect(english.body.data.items[0].name).toBe(`Bilingual Breaker ${harness.unique}`);
      expect(english.body.data.items[0].nameAr).toBe(`قاطع ثنائي اللغة ${harness.unique}`);

      const arabic = await session.agent
        .get(`/api/admin/products/${bilingualProductId}`)
        .set('Accept-Language', 'ar')
        .expect(200);
      expect(arabic.headers['content-language']).toBe('ar');
      expect(arabic.headers.vary).toContain('Accept-Language');
      expect(arabic.body.data.name).toBe(`قاطع ثنائي اللغة ${harness.unique}`);
      expect(arabic.body.data.description).toBe('وصف المنتج بالعربية');
    });
  });

  it('edits an expense category translation without replacing the English name', async () => {
    const path = '/api/admin/expenses/categories';
    const name = 'Shipping ' + harness.unique;
    const nameAr = 'الشحن';
    const created = await write(session, 'post', path)
      .set('Accept-Language', 'ar')
      .send({ name, nameAr })
      .expect(201);
    const { id } = created.body.data;
    expect(created.body.data).toMatchObject({ name: nameAr, nameEn: name, nameAr });

    const list = await session.agent.get(path).set('Accept-Language', 'ar').expect(200);
    expect(list.body.data).toContainEqual(expect.objectContaining({ id, nameEn: name, nameAr }));
    const updated = await write(session, 'patch', path + '/' + id)
      .set('Accept-Language', 'ar')
      .send({ nameAr: '  ' })
      .expect(200);
    expect(updated.body.data).toMatchObject({ name, nameEn: name, nameAr: null });
  });

  it('finds the same expense by either language of its description', async () => {
    const url = '/api/admin/expenses';
    const nameAr = 'فواتير الخدمات';
    const category = await write(session, 'post', url + '/categories')
      .send({ name: 'Utilities ' + harness.unique, nameAr })
      .expect(201);
    const description = 'Power bill ' + harness.unique;
    const descriptionAr = 'فاتورة الكهرباء ' + harness.unique;
    const saved = await write(session, 'post', url)
      .send({
        expenseCategoryId: category.body.data.id,
        description,
        descriptionAr,
        amount: '10.20',
        expenseDate: new Date().toISOString(),
      })
      .expect(201);
    const blocked = await write(session, 'delete', url + '/categories/' + category.body.data.id)
      .set('Accept-Language', 'ar')
      .expect(409);
    expect(blocked.body.message).toContain(nameAr);
    for (const search of [description, descriptionAr]) {
      const result = await session.agent
        .get(url)
        .set('Accept-Language', 'ar')
        .query({ search })
        .expect(200);
      expect(result.body.data.items).toHaveLength(1);
      expect(result.body.data.items[0]).toMatchObject({
        id: saved.body.data.id,
        description: descriptionAr,
        descriptionEn: description,
        descriptionAr,
        amount: '10.20',
      });
    }
  });

  it('keeps the original product text when an Arabic translation is cleared', async () => {
    const url = '/api/admin/products/' + bilingualProductId;
    const before = await session.agent.get(url).set('Accept-Language', 'ar').expect(200);
    expect(before.body.data.nameEn).toBe('Bilingual Breaker ' + harness.unique);
    expect(before.body.data.unitEn).toBe('piece');
    expect(before.body.data.descriptionEn).toBe('English product description');
    try {
      const result = await write(session, 'patch', url)
        .set('Accept-Language', 'ar')
        .send({ nameAr: '  ', unitAr: '', descriptionAr: '' })
        .expect(200);
      expect(result.body.data).toMatchObject({
        nameAr: null,
        unitAr: null,
        descriptionAr: null,
        name: before.body.data.nameEn,
        unit: 'piece',
        description: 'English product description',
      });
    } finally {
      const { nameAr, unitAr, descriptionAr } = before.body.data;
      await write(session, 'patch', url).send({ nameAr, unitAr, descriptionAr }).expect(200);
    }
  });
});
