import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { localizedDescription, localizedName, localizedUnit } from '../common/i18n/localize';
import { msg } from '../common/i18n/message.helper';
import { money } from '../common/utils/money.util';
import { ExpensesService } from '../expenses/expenses.service';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import { DashboardQueryDto, OptionalReportPeriodDto } from './dto/report-query.dto';
import {
  DailySeriesPoint,
  DashboardReport,
  ExpenseReport,
  InventoryReport,
  ProfitReport,
  PurchaseReport,
  SalesReport,
  TopSellingProduct,
} from './dto/report-response.dto';

/** How many rows a "top products" style ranking returns. */
const TOP_PRODUCT_LIMIT = 5;
const REPORT_RANKING_LIMIT = 20;
/** Recent-activity lists on the dashboard. */
const RECENT_ACTIVITY_LIMIT = 5;

/** A single row of the raw daily-bucketing query. */
interface DailyAggregateRow {
  day: string | Date;
  total: string | Prisma.Decimal | null;
  units?: bigint | number | null;
}

/**
 * Reporting.
 *
 * ## One rule for this whole module
 *
 * Every figure is read from columns written **at the time of the transaction** —
 * `sale_items.cogs_line_total`, `sale_items.unit_cost_at_sale`,
 * `sale_returns.cogs_amount` — and never recomputed from `products.cost_price`.
 * That is what makes the profit report stable: when the owner changes a product's
 * cost next month, this month's numbers do not move.
 *
 * ## Why aggregates, not "load and add up"
 *
 * Totals are computed by the database with `aggregate`/`groupBy`/`SUM`. Pulling a
 * year of sales into Node to add them up would work today and become the slowest
 * screen in the application three years from now. The only arithmetic done in
 * TypeScript is subtracting two already-rounded totals, using decimals.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly expenses: ExpensesService,
    private readonly inventory: InventoryService,
  ) {}

  // ── Profit ────────────────────────────────────────────────────────────────

  /**
   * The profit chain.
   *
   * Returns are netted out of both revenue and cost, because a returned item
   * earned no revenue and carried no cost — and its cost is reversed at the figure
   * originally booked, so the arithmetic stays consistent.
   */
  private async salesSummary(query: OptionalReportPeriodDto) {
    const saleFilter = this.saleDateFilter(query);
    const returnFilter = this.saleReturnDateFilter(query);

    const [salesAggregate, saleItemsAggregate, returnsAggregate, returnItemsAggregate] =
      await this.prisma.$transaction(
        [
          this.prisma.sale.aggregate({
            where: saleFilter,
            _sum: { totalAmount: true },
            _count: { _all: true },
          }),
          this.prisma.saleItem.aggregate({
            where: { sale: saleFilter },
            _sum: { cogsLineTotal: true, quantity: true },
          }),
          this.prisma.saleReturn.aggregate({
            where: returnFilter,
            _sum: { totalAmount: true },
            _count: { _all: true },
          }),
          this.prisma.saleReturnItem.aggregate({
            where: { saleReturn: returnFilter },
            _sum: { cogsLineTotal: true, quantity: true },
          }),
        ],
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      );

    const grossSales = money(salesAggregate._sum.totalAmount ?? 0);
    const salesReturns = money(returnsAggregate._sum.totalAmount ?? 0);
    const netSales = money(grossSales.sub(salesReturns));

    const cogs = money(
      (saleItemsAggregate._sum.cogsLineTotal ?? new Prisma.Decimal(0)).sub(
        returnItemsAggregate._sum.cogsLineTotal ?? new Prisma.Decimal(0),
      ),
    );

    const saleCount = salesAggregate._count._all;
    const grossUnitsSold = saleItemsAggregate._sum.quantity ?? 0;
    const unitsReturned = returnItemsAggregate._sum.quantity ?? 0;
    return {
      period: { from: query.from ?? null, to: query.to ?? null },
      grossSales: grossSales.toFixed(2),
      salesReturns: salesReturns.toFixed(2),
      netSales: netSales.toFixed(2),
      cogs: cogs.toFixed(2),
      grossProfit: money(netSales.sub(cogs)).toFixed(2),
      saleCount,
      returnCount: returnsAggregate._count._all,
      grossUnitsSold,
      unitsReturned,
      unitsSold: grossUnitsSold - unitsReturned,
      averageSaleValue: saleCount === 0 ? '0.00' : money(grossSales.div(saleCount)).toFixed(2),
    };
  }

  async getProfitReport(query: OptionalReportPeriodDto): Promise<ProfitReport> {
    const [summary, expenses] = await Promise.all([
      this.salesSummary(query),
      this.expenses.getTotal(query.from, query.to),
    ]);
    const grossProfit = money(summary.grossProfit);
    const netSales = money(summary.netSales);
    const netProfit = money(grossProfit.sub(expenses));
    return {
      ...summary,
      expenses: expenses.toFixed(2),
      netProfit: netProfit.toFixed(2),
      grossMarginPercent: this.percentOf(grossProfit, netSales),
      netMarginPercent: this.percentOf(netProfit, netSales),
      hasSales: !netSales.isZero(),
    };
  }

  async getSalesReport(query: OptionalReportPeriodDto): Promise<SalesReport> {
    const [summary, daily] = await Promise.all([
      this.salesSummary(query),
      this.dailyActivity(query, 'sales'),
    ]);
    return { ...summary, daily };
  }

  // ── Purchases ─────────────────────────────────────────────────────────────

  async getPurchaseReport(query: OptionalReportPeriodDto): Promise<PurchaseReport> {
    const purchaseFilter = this.purchaseDateFilter(query);
    const returnFilter = this.purchaseReturnDateFilter(query);

    const [purchaseAggregate, purchaseItemsAggregate, returnAggregate, bySupplierRows, daily] =
      await Promise.all([
        this.prisma.purchase.aggregate({
          where: purchaseFilter,
          _sum: { totalAmount: true },
          _count: { _all: true },
        }),
        this.prisma.purchaseItem.aggregate({
          where: { purchase: purchaseFilter },
          _sum: { quantity: true },
        }),
        this.prisma.purchaseReturn.aggregate({
          where: returnFilter,
          _sum: { totalAmount: true },
          _count: { _all: true },
        }),
        this.prisma.purchase.groupBy({
          by: ['supplierId'],
          where: purchaseFilter,
          _sum: { totalAmount: true },
          _count: { _all: true },
        }),
        this.dailyActivity(query, 'purchases'),
      ]);

    const [suppliers, byProduct] = await Promise.all([
      this.prisma.supplier.findMany({
        where: { id: { in: bySupplierRows.map((row) => row.supplierId) } },
        select: { id: true, name: true, nameAr: true },
      }),
      this.buildPurchaseProductBreakdown(purchaseFilter),
    ]);

    const supplierNameById = new Map(
      suppliers.map((supplier) => [supplier.id, localizedName(supplier)]),
    );

    const totalPurchases = money(purchaseAggregate._sum.totalAmount ?? 0);
    const totalReturns = money(returnAggregate._sum.totalAmount ?? 0);

    return {
      period: { from: query.from ?? null, to: query.to ?? null },
      purchaseCount: purchaseAggregate._count._all,
      totalPurchases: totalPurchases.toFixed(2),
      unitsPurchased: purchaseItemsAggregate._sum.quantity ?? 0,
      returnCount: returnAggregate._count._all,
      totalReturns: totalReturns.toFixed(2),
      netPurchases: money(totalPurchases.sub(totalReturns)).toFixed(2),
      bySupplier: bySupplierRows
        .map((row) => ({
          supplierId: row.supplierId,
          supplierName: supplierNameById.get(row.supplierId) ?? msg('report.unknownSupplier'),
          total: money(row._sum.totalAmount ?? 0).toFixed(2),
          purchaseCount: row._count._all,
        }))
        .sort((a, b) => new Prisma.Decimal(b.total).comparedTo(a.total)),
      byProduct,
      daily: daily.map((row) => ({ date: row.date, purchases: row.sales, returns: row.returns })),
    };
  }

  // ── Inventory ─────────────────────────────────────────────────────────────

  async getInventoryReport(query: OptionalReportPeriodDto): Promise<InventoryReport> {
    const [
      summary,
      activeProducts,
      inactiveProducts,
      retailAggregate,
      lowStock,
      outOfStock,
      movements,
    ] = await Promise.all([
      this.inventory.getSummary(),
      this.prisma.product.count({ where: { isActive: true } }),
      this.prisma.product.count({ where: { isActive: false } }),
      this.prisma.$queryRaw<Array<{ retailValue: string | null }>>(Prisma.sql`
          SELECT COALESCE(SUM(stock_quantity * selling_price), 0) AS "retailValue"
          FROM products
          WHERE is_active = TRUE
        `),
      this.inventory.getLowStockProducts(REPORT_RANKING_LIMIT),
      this.prisma.product.findMany({
        where: { isActive: true, stockQuantity: { lte: 0 } },
        select: {
          id: true,
          name: true,
          nameAr: true,
          sku: true,
          stockQuantity: true,
          minimumStock: true,
        },
        orderBy: { name: 'asc' },
        take: REPORT_RANKING_LIMIT,
      }),
      this.prisma.stockMovement.groupBy({
        by: ['type'],
        where: this.movementDateFilter(query),
        _count: { _all: true },
        _sum: { quantity: true },
      }),
    ]);

    const retailValue = money(retailAggregate[0]?.retailValue ?? 0);
    const inventoryValue = money(summary.inventoryValue);

    return {
      totalProducts: summary.totalProducts + inactiveProducts,
      activeProducts,
      inactiveProducts,
      totalUnits: summary.totalUnits,
      inventoryValue: inventoryValue.toFixed(2),
      retailValue: retailValue.toFixed(2),
      // What the same stock would earn at catalogue prices. Not a forecast — it
      // assumes everything sells, which is exactly why it is labelled "potential".
      potentialGrossProfit: money(retailValue.sub(inventoryValue)).toFixed(2),
      lowStockCount: summary.lowStockCount,
      outOfStockCount: summary.outOfStockCount,
      lowStock: lowStock.map((item) => ({
        id: item.id,
        name: item.name,
        sku: item.sku,
        stockQuantity: item.stockQuantity,
        minimumStock: item.minimumStock,
        shortfall: item.shortfall,
      })),
      outOfStock: outOfStock.map((item) => ({
        id: item.id,
        name: localizedName(item),
        sku: item.sku,
        stockQuantity: item.stockQuantity,
        minimumStock: item.minimumStock,
      })),
      movementsByType: movements
        .map((row) => ({
          type: row.type,
          count: row._count._all,
          units: row._sum.quantity ?? 0,
        }))
        .sort((a, b) => a.type.localeCompare(b.type)),
    };
  }

  // ── Expenses ──────────────────────────────────────────────────────────────

  async getExpenseReport(query: OptionalReportPeriodDto): Promise<ExpenseReport> {
    const [total, byCategory, daily] = await Promise.all([
      this.expenses.getTotal(query.from, query.to),
      this.expenses.getCategoryBreakdown(query.from, query.to),
      this.dailySeries(query, 'expenses'),
    ]);

    return {
      period: { from: query.from ?? null, to: query.to ?? null },
      totalExpenses: total.toFixed(2),
      expenseCount: byCategory.reduce((count, row) => count + row.count, 0),
      byCategory,
      daily: daily.map((row) => ({ date: row.date, expenses: row.sales })),
    };
  }

  // ── Dashboard ─────────────────────────────────────────────────────────────

  /**
   * Everything the owner needs in one request.
   *
   * Deliberately one endpoint rather than six: the dashboard is the first screen
   * after login, and six round trips would make it the slowest page in the app
   * while adding nothing that a single fan-out of queries cannot provide. The
   * queries run in parallel.
   */
  async getDashboard(query: DashboardQueryDto): Promise<DashboardReport> {
    const periodQuery: OptionalReportPeriodDto = {
      from: query.from,
      to: query.to,
    };
    const chartQuery: OptionalReportPeriodDto = {
      from: query.chartFrom,
      to: query.chartTo,
      utcOffsetMinutes: query.utcOffsetMinutes,
      timeZone: query.timeZone,
    };

    const [
      profit,
      inventory,
      chart,
      topProducts,
      lowStock,
      recentSales,
      recentPurchases,
      recentExpenses,
      periodReturnsAggregate,
      periodPurchasesAggregate,
    ] = await Promise.all([
      this.getProfitReport(periodQuery),
      this.inventory.getSummary(),
      this.buildDashboardChart(chartQuery),
      this.getTopSellingProducts(chartQuery, TOP_PRODUCT_LIMIT),
      this.inventory.getLowStockProducts(TOP_PRODUCT_LIMIT),
      this.prisma.sale.findMany({
        select: {
          id: true,
          saleDate: true,
          totalAmount: true,
          items: { select: { quantity: true } },
        },
        orderBy: { saleDate: 'desc' },
        take: RECENT_ACTIVITY_LIMIT,
      }),
      this.prisma.purchase.findMany({
        select: {
          id: true,
          purchaseDate: true,
          totalAmount: true,
          supplier: { select: { name: true, nameAr: true } },
          items: { select: { quantity: true } },
        },
        orderBy: { purchaseDate: 'desc' },
        take: RECENT_ACTIVITY_LIMIT,
      }),
      this.prisma.expense.findMany({
        select: {
          id: true,
          expenseDate: true,
          amount: true,
          description: true,
          descriptionAr: true,
          expenseCategory: { select: { name: true, nameAr: true } },
        },
        orderBy: { expenseDate: 'desc' },
        take: RECENT_ACTIVITY_LIMIT,
      }),
      this.prisma.purchaseReturn.aggregate({
        where: this.purchaseReturnDateFilter(periodQuery),
        _sum: { totalAmount: true },
      }),
      this.prisma.purchase.aggregate({
        where: this.purchaseDateFilter(periodQuery),
        _sum: { totalAmount: true },
      }),
    ]);

    const purchases = money(periodPurchasesAggregate._sum.totalAmount ?? 0);
    const purchaseReturns = money(periodReturnsAggregate._sum.totalAmount ?? 0);
    return {
      period: { from: query.from, to: query.to },
      chartPeriod: { from: query.chartFrom, to: query.chartTo },
      cards: {
        sales: profit.grossSales,
        salesReturns: profit.salesReturns,
        netSales: profit.netSales,
        purchases: purchases.toFixed(2),
        purchaseReturns: purchaseReturns.toFixed(2),
        netPurchases: purchases.sub(purchaseReturns).toFixed(2),
        expenses: profit.expenses,
        cogs: profit.cogs,
        grossProfit: profit.grossProfit,
        netProfit: profit.netProfit,
        saleCount: profit.saleCount,
      },
      inventory: {
        totalProducts: inventory.totalProducts,
        totalUnits: inventory.totalUnits,
        inventoryValue: money(inventory.inventoryValue).toFixed(2),
        lowStockCount: inventory.lowStockCount,
        outOfStockCount: inventory.outOfStockCount,
      },
      chart,
      topProducts,
      lowStock: lowStock.map((item) => ({
        id: item.id,
        name: item.name,
        sku: item.sku,
        stockQuantity: item.stockQuantity,
        minimumStock: item.minimumStock,
        shortfall: item.shortfall,
      })),
      recentSales: recentSales.map((sale) => ({
        id: sale.id,
        saleDate: sale.saleDate,
        totalAmount: sale.totalAmount.toFixed(2),
        lineCount: sale.items.length,
        totalUnits: sale.items.reduce((total, item) => total + item.quantity, 0),
      })),
      recentPurchases: recentPurchases.map((purchase) => ({
        id: purchase.id,
        purchaseDate: purchase.purchaseDate,
        totalAmount: purchase.totalAmount.toFixed(2),
        supplierName: purchase.supplier ? localizedName(purchase.supplier) : null,
        totalUnits: purchase.items.reduce((total, item) => total + item.quantity, 0),
      })),
      recentExpenses: recentExpenses.map((expense) => ({
        id: expense.id,
        expenseDate: expense.expenseDate,
        amount: expense.amount.toFixed(2),
        description: localizedDescription(expense) ?? '',
        categoryName: expense.expenseCategory ? localizedName(expense.expenseCategory) : null,
      })),
    };
  }

  /** The dashboard trend: sales, purchases and expenses per local day. */
  private async buildDashboardChart(query: OptionalReportPeriodDto): Promise<DailySeriesPoint[]> {
    const [sales, purchases, expenses] = await Promise.all([
      this.dailyActivity(query, 'sales'),
      this.dailyActivity(query, 'purchases'),
      this.dailySeries(query, 'expenses'),
    ]);

    const byDate = new Map<string, DailySeriesPoint>();

    const ensure = (date: string): DailySeriesPoint => {
      const existing = byDate.get(date);
      if (existing) {
        return existing;
      }
      const created: DailySeriesPoint = {
        date,
        sales: '0.00',
        purchases: '0.00',
        netSales: '0.00',
        netPurchases: '0.00',
        expenses: '0.00',
      };
      byDate.set(date, created);
      return created;
    };

    for (const row of sales) {
      ensure(row.date).sales = row.sales;
      ensure(row.date).netSales = money(row.sales).sub(row.returns).toFixed(2);
    }
    for (const row of purchases) {
      ensure(row.date).purchases = row.sales;
      ensure(row.date).netPurchases = money(row.sales).sub(row.returns).toFixed(2);
    }
    for (const row of expenses) {
      ensure(row.date).expenses = row.sales;
    }

    return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  /** Rank after reversals, so a returned bestseller cannot displace a net seller. */
  async getTopSellingProducts(
    query: OptionalReportPeriodDto,
    limit = TOP_PRODUCT_LIMIT,
  ): Promise<TopSellingProduct[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        productId: string;
        sku: string | null;
        name: string;
        nameAr: string | null;
        unit: string;
        unitAr: string | null;
        units: bigint;
        revenue: Prisma.Decimal;
        cogs: Prisma.Decimal;
      }>
    >`
      WITH flows AS (
        SELECT i.product_id, i.quantity, i.line_total, i.cogs_line_total
        FROM sale_items i JOIN sales s ON s.id = i.sale_id
        ${this.periodClause(Prisma.sql`s.sale_date`, query)}
        UNION ALL
        SELECT i.product_id, -i.quantity, -i.line_total, -i.cogs_line_total
        FROM sale_return_items i JOIN sale_returns r ON r.id = i.sale_return_id
        ${this.periodClause(Prisma.sql`r.return_date`, query)}
      )
      SELECT p.id AS "productId", p.sku, p.name, p.name_ar AS "nameAr", p.unit, p.unit_ar AS "unitAr",
             sum(f.quantity) AS units, sum(f.line_total) AS revenue, sum(f.cogs_line_total) AS cogs
      FROM flows f JOIN products p ON p.id = f.product_id
      GROUP BY p.id HAVING sum(f.quantity) > 0
      ORDER BY units DESC, revenue DESC, p.id ASC LIMIT ${limit}
    `;
    return rows.map((row) => ({
      productId: row.productId,
      name: localizedName(row),
      sku: row.sku,
      unit: localizedUnit(row),
      unitsSold: Number(row.units),
      revenue: money(row.revenue).toFixed(2),
      cogs: money(row.cogs).toFixed(2),
      grossProfit: money(row.revenue).sub(row.cogs).toFixed(2),
    }));
  }

  private async buildPurchaseProductBreakdown(
    filter: Prisma.PurchaseWhereInput,
  ): Promise<PurchaseReport['byProduct']> {
    const grouped = await this.prisma.purchaseItem.groupBy({
      by: ['productId'],
      where: { purchase: filter },
      _sum: { quantity: true, lineTotal: true },
      orderBy: { _sum: { lineTotal: 'desc' } },
      take: REPORT_RANKING_LIMIT,
    });

    if (grouped.length === 0) {
      return [];
    }

    const products = await this.prisma.product.findMany({
      where: { id: { in: grouped.map((row) => row.productId) } },
      select: { id: true, name: true, nameAr: true, sku: true, unit: true, unitAr: true },
    });
    const productById = new Map(products.map((product) => [product.id, product]));

    return grouped.map((row) => {
      const product = productById.get(row.productId);
      return {
        productId: row.productId,
        name: product ? localizedName(product) : msg('report.deletedProduct'),
        sku: product?.sku ?? null,
        unit: product ? localizedUnit(product) : msg('report.defaultUnit'),
        unitsPurchased: row._sum.quantity ?? 0,
        total: money(row._sum.lineTotal ?? 0).toFixed(2),
      };
    });
  }

  private async dailyActivity(query: OptionalReportPeriodDto, kind: 'sales' | 'purchases') {
    const [gross, returns] = await Promise.all([
      this.dailySeries(query, kind),
      this.dailySeries(query, kind === 'sales' ? 'sale_returns' : 'purchase_returns'),
    ]);
    const days = new Map(gross.map((row) => [row.date, { ...row, returns: '0.00' }]));
    for (const row of returns) {
      const day = days.get(row.date) ?? { date: row.date, sales: '0.00', returns: '0.00' };
      day.returns = row.sales;
      days.set(day.date, day);
    }
    return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
  }

  private periodClause(column: Prisma.Sql, query: OptionalReportPeriodDto): Prisma.Sql {
    this.validateRange(query);
    const conditions: Prisma.Sql[] = [];
    if (query.from)
      conditions.push(Prisma.sql`${column} >= ${new Date(query.from).toISOString()}::timestamp`);
    if (query.to)
      conditions.push(Prisma.sql`${column} <= ${new Date(query.to).toISOString()}::timestamp`);
    return conditions.length ? Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}` : Prisma.empty;
  }

  // Only these static table and column fragments are selectable. Dates and
  // zone names remain bound parameters. Legacy clients can send a fixed offset.
  private async dailySeries(
    query: OptionalReportPeriodDto,
    table: 'sales' | 'purchases' | 'expenses' | 'sale_returns' | 'purchase_returns',
  ): Promise<Array<{ date: string; sales: string }>> {
    const date = {
      sales: Prisma.sql`sale_date`,
      purchases: Prisma.sql`purchase_date`,
      expenses: Prisma.sql`expense_date`,
      sale_returns: Prisma.sql`return_date`,
      purchase_returns: Prisma.sql`return_date`,
    }[table];
    const amount = table === 'expenses' ? Prisma.sql`amount` : Prisma.sql`total_amount`;
    const local = query.timeZone
      ? Prisma.sql`(${date} AT TIME ZONE 'UTC') AT TIME ZONE ${query.timeZone}`
      : Prisma.sql`${date} + ${query.utcOffsetMinutes ?? 0} * INTERVAL '1 minute'`;
    const rows = await this.prisma.$queryRaw<DailyAggregateRow[]>`
      SELECT to_char(${local}, 'YYYY-MM-DD') AS day, sum(${amount}) AS total
      FROM ${Prisma.raw(table)}
      ${this.periodClause(date, query)}
      GROUP BY day ORDER BY day
    `;
    return rows.map((row) => ({
      date: this.toDateString(row.day),
      sales: money(row.total ?? 0).toFixed(2),
    }));
  }

  private validateRange(query: OptionalReportPeriodDto) {
    if (query.from && query.to && new Date(query.from) > new Date(query.to)) {
      throw new BadRequestException(msg('report.invalidRange'));
    }
  }

  private toDateString(value: string | Date): string {
    if (typeof value === 'string') {
      return value.slice(0, 10);
    }
    return value.toISOString().slice(0, 10);
  }

  /** Percentage as a string, to one decimal place. Zero when the base is zero. */
  private percentOf(part: Prisma.Decimal, base: Prisma.Decimal): string {
    if (base.isZero()) {
      return '0.0';
    }
    return money(part.div(base).mul(100).toDecimalPlaces(1)).toFixed(1);
  }

  private saleDateFilter(query: OptionalReportPeriodDto): Prisma.SaleWhereInput {
    return this.buildDateFilter<Prisma.SaleWhereInput>('saleDate', query);
  }

  private saleReturnDateFilter(query: OptionalReportPeriodDto): Prisma.SaleReturnWhereInput {
    return this.buildDateFilter<Prisma.SaleReturnWhereInput>('returnDate', query);
  }

  private purchaseDateFilter(query: OptionalReportPeriodDto): Prisma.PurchaseWhereInput {
    return this.buildDateFilter<Prisma.PurchaseWhereInput>('purchaseDate', query);
  }

  private purchaseReturnDateFilter(
    query: OptionalReportPeriodDto,
  ): Prisma.PurchaseReturnWhereInput {
    return this.buildDateFilter<Prisma.PurchaseReturnWhereInput>('returnDate', query);
  }

  private movementDateFilter(query: OptionalReportPeriodDto): Prisma.StockMovementWhereInput {
    return this.buildDateFilter<Prisma.StockMovementWhereInput>('createdAt', query);
  }

  /**
   * Build the `{ field: { gte, lte } }` fragment for a date range.
   *
   * `field` is a literal union of column names written in this file — never a
   * request value — so no caller can steer it.
   */
  private buildDateFilter<T>(
    field: 'saleDate' | 'returnDate' | 'purchaseDate' | 'createdAt',
    query: OptionalReportPeriodDto,
  ): T {
    this.validateRange(query);
    if (!query.from && !query.to) {
      return {} as T;
    }

    return {
      [field]: {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      },
    } as T;
  }
}
