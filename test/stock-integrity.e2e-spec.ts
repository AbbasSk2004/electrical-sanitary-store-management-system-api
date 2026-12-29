import { randomUUID } from 'node:crypto';
import { createHarness, Harness, Session, signIn, write, TEST_ADMIN_USERNAME } from './harness';

describe('PostgreSQL stock integrity and reporting', () => {
  let harness: Harness;
  let session: Session;
  let categoryId: string;
  let supplierId: string;
  let productId: string;
  let counter = 0;
  const now = () => new Date().toISOString();
  const post = (route: string, body: object, key?: string) => {
    const req = write(session, 'post', '/api/admin/' + route);
    if (key !== undefined) req.set('Idempotency-Key', key);
    return req.send(body);
  };
  const sale = (quantity = 2, saleDate = now()) => ({
    saleDate,
    items: [{ productId, quantity, unitPrice: '7.50' }],
  });
  const purchase = (quantity = 2, purchaseDate = now(), unitCost = '4.0000') => ({
    supplierId,
    purchaseDate,
    items: [{ productId, quantity, unitCost }],
  });
  const refund = (quantity = 2, returnDate = now()) => ({
    returnDate,
    reason: 'Partial return',
    items: [{ productId, quantity }],
  });
  const product = () => harness.prisma.product.findUniqueOrThrow({ where: { id: productId } });
  const movements = () => harness.prisma.stockMovement.findMany({ where: { productId } });

  beforeAll(async () => {
    harness = await createHarness();
    session = await signIn(harness);
    categoryId = (
      await post('categories', {
        name: 'Stock ' + harness.unique,
        description: 'Stock items',
      }).expect(201)
    ).body.data.id;
    supplierId = (await post('suppliers', { name: 'Vendor ' + harness.unique }).expect(201)).body
      .data.id;
  });
  beforeEach(async () => {
    productId = (
      await post('products', {
        name: 'Ledger ' + harness.unique + ' ' + ++counter,
        categoryId,
        unit: 'piece',
        description: 'Ledger item',
        costPrice: '4.00',
        sellingPrice: '7.50',
        openingStockQuantity: 10,
      }).expect(201)
    ).body.data.id;
  });
  afterAll(async () => {
    if (harness) await harness.close();
  });

  it.each(['sales', 'purchases'])(
    'serializes competing returns on %s even with spare stock',
    async (kind) => {
      const selling = kind === 'sales';
      const original = await post(kind, selling ? sale() : purchase()).expect(201);
      const id = selling ? original.body.data.sale.id : original.body.data.purchase.id;
      const route = kind + '/' + id + '/returns';
      const responses = await Promise.all(
        Array.from({ length: 4 }, () => post(route, refund(), randomUUID())),
      );
      expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
      expect((await product()).stockQuantity).toBe(10);
      expect(await movements()).toHaveLength(3);
    },
  );

  it.each(['sales', 'purchases', 'sale return', 'purchase return', 'adjustment'])(
    'replays concurrent %s requests exactly once and rejects a changed command',
    async (kind) => {
      let route = kind;
      let body: object;
      if (kind === 'sales') body = sale();
      else if (kind === 'purchases') body = purchase();
      else if (kind === 'adjustment') {
        route = 'inventory/adjustments';
        body = { productId, countedQuantity: 12, reason: 'Recount' };
      } else {
        const selling = kind === 'sale return';
        const create = await post(
          selling ? 'sales' : 'purchases',
          selling ? sale() : purchase(),
        ).expect(201);
        route = selling
          ? 'sales/' + create.body.data.sale.id + '/returns'
          : 'purchases/' + create.body.data.purchase.id + '/returns';
        body = refund();
      }
      const key = randomUUID();
      const before = (await movements()).length;
      const [first, again] = await Promise.all([
        post(route, body, key).expect(201),
        post(route, body, key).expect(201),
      ]);
      expect(again.body.data).toEqual(first.body.data);
      const changed =
        kind === 'adjustment'
          ? { ...body, countedQuantity: 15 }
          : kind.includes('return')
            ? { ...body, reason: 'Different reason' }
            : { ...body, notes: 'Different payload' };
      await post(route, changed, key).expect(409);
      expect(await movements()).toHaveLength(before + 1);
      expect(await harness.prisma.stockRequest.count({ where: { key } })).toBe(1);
    },
  );

  it('replays the committed response after the document has changed', async () => {
    const key = randomUUID(),
      body = sale();
    const original = await post('sales', body, key).expect(201);
    await post('sales/' + original.body.data.sale.id + '/returns', refund(1)).expect(201);
    const replay = await post('sales', { items: body.items, saleDate: body.saleDate }, key).expect(
      201,
    );
    expect(replay.body.data).toEqual(original.body.data);
    await post('purchases', purchase(), key).expect(409);
  });

  it('rolls back failed reservations and rejects malformed keys', async () => {
    const key = randomUUID();
    await post('sales', sale(11), key).expect(409);
    expect(await harness.prisma.stockRequest.count({ where: { key } })).toBe(0);
    await post('sales', sale(1), key).expect(201);
    await post('sales', sale(), 'bad key').expect(400);
    expect((await product()).stockQuantity).toBe(9);
  });

  it('keeps a completed weighted purchase cost when a stale editor tries to overwrite it', async () => {
    const [receipt, edit] = await Promise.all([
      post('purchases', purchase(10, now(), '8.00')),
      write(session, 'patch', '/api/admin/products/' + productId).send({
        costPrice: '6.50',
        expectedCostPrice: '4',
      }),
    ]);
    expect(receipt.status).toBe(201);
    expect([200, 409]).toContain(edit.status);
    expect((await product()).costPrice.toFixed(2)).toBe(edit.status === 200 ? '7.25' : '6.00');
    await write(session, 'patch', '/api/admin/products/' + productId)
      .send({ costPrice: '3', expectedCostPrice: '4' })
      .expect(409);
  });

  it('rejects overflowing amounts and stock without recording a partial document', async () => {
    const key = randomUUID();
    const largeSale = sale(2);
    largeSale.items[0].unitPrice = '9999999999.99';
    await post('sales', largeSale, key).expect(400);
    await post('purchases', purchase(101, now(), '99999999.9999'), key).expect(400);
    await post('purchases', purchase(2_147_483_648, now(), '0'), key).expect(400);
    await post('purchases', purchase(2_147_483_647, now(), '0'), key).expect(409);
    expect(await harness.prisma.stockRequest.count({ where: { key } })).toBe(0);
    expect(await harness.prisma.purchaseItem.count({ where: { productId } })).toBe(0);
    expect((await product()).costPrice.toFixed(2)).toBe('4.00');
    expect((await product()).stockQuantity).toBe(10);
    expect(await movements()).toHaveLength(1);
  });

  it('returns localized nested quantity and money errors in the requested language', async () => {
    const body = sale(0);
    body.items[0].unitPrice = '10.';
    const [ar, en] = await Promise.all(
      ['ar', 'en'].map((language) =>
        write(session, 'post', '/api/admin/sales')
          .set('Accept-Language', language)
          .send(body)
          .expect(400),
      ),
    );
    expect(ar.body.errors['items.0.quantity']).toContain('أدخل عدداً صحيحاً موجباً');
    expect(ar.body.errors['items.0.unitPrice'][0]).toContain('مبلغاً موجباً');
    expect(en.body.errors['items.0.quantity']).toContain('Enter a positive whole number');
    expect(en.body.errors['items.0.unitPrice'][0]).toContain('positive amount');
  });

  it('rejects a direct negative write at the database boundary', async () => {
    await expect(
      harness.prisma.$executeRaw`UPDATE products SET stock_quantity = -1 WHERE id = ${productId}`,
    ).rejects.toThrow(/products_stock_nonnegative/);
    expect((await product()).stockQuantity).toBe(10);
  });

  it('reports a projection discrepancy without repairing it and identifies the authenticated actor', async () => {
    const route = '/api/admin/inventory/reconciliation?pageSize=100';
    const rows = async () =>
      (await session.agent.get(route).expect(200)).body.data.items as Array<{ productId: string }>;
    const admin = await harness.prisma.admin.findUniqueOrThrow({
      where: { username: TEST_ADMIN_USERNAME },
    });
    const history = await session.agent
      .get('/api/admin/inventory/movements?productId=' + productId)
      .expect(200);
    expect(history.body.data.items[0]).toMatchObject({
      quantityBefore: 0,
      quantity: 10,
      quantityAfter: 10,
      actorAdminId: admin.id,
    });
    expect((await rows()).some((r) => r.productId === productId)).toBe(false);
    await harness.prisma.product.update({
      where: { id: productId },
      data: { stockQuantity: 12, isActive: false },
    });
    try {
      expect((await rows()).find((r) => r.productId === productId)).toMatchObject({
        stockQuantity: 12,
        ledgerQuantity: 10,
        difference: 2,
      });
      expect((await product()).stockQuantity).toBe(12);
    } finally {
      await harness.prisma.product.update({
        where: { id: productId },
        data: { stockQuantity: 10, isActive: true },
      });
    }
  });

  it('preserves cents when three partial reversals consume one four-place line', async () => {
    await write(session, 'patch', '/api/admin/products/' + productId)
      .send({ costPrice: '0.335' })
      .expect(200);
    const buy = await post('purchases', purchase(3, now(), '0.335')).expect(201);
    const sell = await post('sales', sale(3)).expect(201);
    const salesCredits: string[] = [],
      purchaseCredits: string[] = [];
    const salePath = '/api/admin/sales/' + sell.body.data.sale.id;
    const purchasePath = '/api/admin/purchases/' + buy.body.data.purchase.id;
    for (let i = 0; i < 3; i++) {
      salesCredits.push(
        (await post('sales/' + sell.body.data.sale.id + '/returns', refund(1)).expect(201)).body
          .data.cogsAmount,
      );
      purchaseCredits.push(
        (await post('purchases/' + buy.body.data.purchase.id + '/returns', refund(1)).expect(201))
          .body.data.totalAmount,
      );
      const [saleView, purchaseView] = await Promise.all([
        session.agent.get(salePath).expect(200),
        session.agent.get(purchasePath).expect(200),
      ]);
      expect(saleView.body.data.items[0]).toMatchObject({
        returnedQuantity: i + 1,
        returnedAmount: ['7.50', '15.00', '22.50'][i],
      });
      expect(purchaseView.body.data.items[0]).toMatchObject({
        returnedQuantity: i + 1,
        returnedAmount: ['0.34', '0.67', '1.01'][i],
      });
    }
    expect(salesCredits).toEqual(['0.34', '0.33', '0.34']);
    expect(purchaseCredits).toEqual(salesCredits);
    expect(sell.body.data.sale.totals.cogs).toBe('1.01');
    expect(buy.body.data.purchase.totalAmount).toBe('1.01');
  });

  it('reconciles the dashboard, ranking, costs and return-only days across a local midnight', async () => {
    // Keep fixtures outside real dates and distinct across reruns.
    let first = Date.UTC(2150, 0, 1, 21, 59, 59, 999);
    while (await harness.prisma.sale.count({ where: { saleDate: new Date(first) } }))
      first += 86_400_000;
    const from = new Date(first).toISOString(),
      to = new Date(first + 1).toISOString();
    const params = { from, to, timeZone: 'Africa/Johannesburg', utcOffsetMinutes: 0 };
    const saleDoc = (await post('sales', sale(3, from)).expect(201)).body.data.sale;
    const purchaseDoc = (await post('purchases', purchase(2, from, '10.25')).expect(201)).body.data
      .purchase;
    await post('sales/' + saleDoc.id + '/returns', refund(1, to)).expect(201);
    await post('purchases/' + purchaseDoc.id + '/returns', refund(1, to)).expect(201);
    const expenseCategoryId = (
      await post('expenses/categories', { name: 'Fees ' + harness.unique }).expect(201)
    ).body.data.id;
    await post('expenses', {
      expenseCategoryId,
      amount: '1.25',
      description: 'Delivery',
      expenseDate: to,
    }).expect(201);
    const report = async (name: string, query: object = params) =>
      (
        await session.agent
          .get('/api/admin/reports/' + name)
          .query(query)
          .expect(200)
      ).body.data;
    const profit = await report('profit'),
      sales = await report('sales'),
      purchases = await report('purchases');
    const dashboard = await report('dashboard', { ...params, chartFrom: from, chartTo: to });
    for (const summary of [profit, sales]) {
      expect(summary).toMatchObject({
        grossSales: '22.50',
        salesReturns: '7.50',
        netSales: '15.00',
        cogs: '8.00',
        grossProfit: '7.00',
        grossUnitsSold: 3,
        unitsSold: 2,
        unitsReturned: 1,
        averageSaleValue: '22.50',
      });
    }
    expect(profit).toMatchObject({ expenses: '1.25', netProfit: '5.75' });
    expect(purchases).toMatchObject({
      totalPurchases: '20.50',
      totalReturns: '10.25',
      netPurchases: '10.25',
    });
    expect(dashboard.cards).toMatchObject({
      netSales: profit.netSales,
      netPurchases: purchases.netPurchases,
      cogs: profit.cogs,
      grossProfit: profit.grossProfit,
      netProfit: profit.netProfit,
    });
    expect(dashboard.topProducts[0]).toMatchObject({
      productId,
      unitsSold: 2,
      revenue: '15.00',
      cogs: '8.00',
      grossProfit: '7.00',
    });
    expect(sales.daily).toHaveLength(2);
    expect(sales.daily[1]).toMatchObject({ sales: '0.00', returns: '7.50' });
    expect(purchases.daily[1]).toMatchObject({ purchases: '0.00', returns: '10.25' });
    expect(dashboard.chart[1]).toMatchObject({
      netSales: '-7.50',
      netPurchases: '-10.25',
      expenses: '1.25',
    });
    await session.agent.get('/api/admin/reports/sales').query({ from: to, to: from }).expect(400);
  });
});
