import { documentTotal, runStockWrite, type StockWriteContext } from '../inventory/stock-write';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StockMovementType } from '@prisma/client';

import { STOCK_REFERENCE_TYPES } from '../common/constants/stock.constants';
import {
  buildPaginatedResult,
  PaginatedResult,
  paginationSkip,
} from '../common/dto/pagination.dto';
import { localizedName, localizedUnit } from '../common/i18n/localize';
import { msg } from '../common/i18n/message.helper';
import {
  cost,
  lineAmount,
  lineReturns,
  reversalAmount,
  money,
  weightedAverageCost,
} from '../common/utils/money.util';
import { LockedProduct, StockLedgerService } from '../inventory/stock-ledger.service';
import { PrismaService } from '../prisma/prisma.service';
import { ListPurchaseReturnsQueryDto, ListPurchasesQueryDto } from './dto/list-purchases-query.dto';
import { CreatePurchaseDto, CreatePurchaseReturnDto } from './dto/purchase.dto';
import {
  PurchaseCreationResult,
  PurchaseDetail,
  PurchaseListItem,
  PurchaseReturnDetail,
  PurchaseReturnSummary,
} from './dto/purchase-response.dto';

/**
 * Purchasing.
 *
 * A purchase is where stock enters the shop and where the weighted average cost
 * is recalculated. Both of those must happen together or not at all, so the whole
 * operation runs inside one transaction:
 *
 *   1. validate the supplier and every product,
 *   2. **lock** the affected product rows (see `lockProductsForStockChange`),
 *   3. compute every line total and the document total on the server,
 *   4. write the purchase and its lines,
 *   5. for each line: recalculate the weighted average cost, then move the stock
 *      — the ledger writes the movement and the new on-hand quantity.
 *
 * If any step fails, the transaction rolls back and the shop's stock and costs are
 * exactly as they were. There is no state in which a purchase exists but its stock
 * does not, or stock moved without a document explaining why.
 */
@Injectable()
export class PurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly stockLedger: StockLedgerService,
  ) {}

  async create(
    dto: CreatePurchaseDto,
    context: StockWriteContext = {},
  ): Promise<PurchaseCreationResult> {
    return runStockWrite(this.prisma, context, ['purchase', dto], async (tx) => {
      const supplier = await tx.supplier.findUnique({
        where: { id: dto.supplierId },
        select: { id: true, name: true, nameAr: true, isActive: true },
      });

      if (!supplier) {
        throw new BadRequestException(msg('purchase.supplierMissing'));
      }

      const requestedIds = dto.items.map((item) => item.productId);

      // A repeated product would make the weighted average ambiguous: two lines at
      // different costs are not the same as one averaged line, and the owner almost
      // certainly meant to edit a line rather than add it twice.
      if (new Set(requestedIds).size !== requestedIds.length) {
        throw new BadRequestException(msg('purchase.duplicateProduct'));
      }

      const lockedProducts = await this.stockLedger.lockProductsForStockChange(tx, requestedIds);
      const productById = new Map(lockedProducts.map((product) => [product.id, product]));

      const missing = requestedIds.filter((id) => !productById.has(id));
      if (missing.length > 0) {
        throw new BadRequestException(msg('purchase.productsMissing', { count: missing.length }));
      }

      const lines = dto.items.map((item) => {
        const unitCost = cost(item.unitCost);
        return {
          productId: item.productId,
          quantity: item.quantity,
          unitCost,
          lineTotal: lineAmount(item.quantity, unitCost),
        };
      });

      const totalAmount = documentTotal(lines.map((line) => line.lineTotal));

      const purchase = await tx.purchase.create({
        data: {
          supplierId: dto.supplierId,
          purchaseDate: new Date(dto.purchaseDate),
          totalAmount,
          notes: dto.notes ?? null,
          items: {
            create: lines.map((line) => ({
              productId: line.productId,
              quantity: line.quantity,
              unitCost: line.unitCost,
              lineTotal: line.lineTotal,
            })),
          },
        },
        select: { id: true },
      });

      const costUpdates: PurchaseCreationResult['costUpdates'] = [];

      // Iterate in the locked order (ascending id) so concurrent purchases cannot
      // deadlock on each other's rows.
      for (const product of lockedProducts) {
        const line = lines.find((candidate) => candidate.productId === product.id);
        if (!line) {
          continue;
        }

        const newAverageCost = this.recalculateAverageCost(product, line.quantity, line.unitCost);

        // Cost first: the weighted average is computed from the quantity held
        // *before* this delivery arrived.
        await tx.product.update({
          where: { id: product.id },
          data: { costPrice: newAverageCost },
        });

        await this.stockLedger.increaseStock(tx, {
          productId: product.id,
          type: StockMovementType.PURCHASE,
          quantity: line.quantity,
          actorAdminId: context.adminId,
          referenceType: STOCK_REFERENCE_TYPES.purchase,
          referenceId: purchase.id,
        });

        costUpdates.push({
          productId: product.id,
          productName: localizedName(product),
          previousCost: product.costPrice.toString(),
          newCost: newAverageCost.toString(),
          quantityAdded: line.quantity,
        });
      }

      return { purchase: await this.findOne(purchase.id, tx), costUpdates };
    });
  }

  async findAll(query: ListPurchasesQueryDto): Promise<PaginatedResult<PurchaseListItem>> {
    const where = this.buildFilter(query);

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchase.findMany({
        where,
        select: this.listSelect(),
        orderBy: { purchaseDate: 'desc' },
        skip: paginationSkip(query),
        take: query.pageSize,
      }),
      this.prisma.purchase.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toListItem(row)),
      total,
      query,
    );
  }

  async findOne(id: string, db: Prisma.TransactionClient = this.prisma): Promise<PurchaseDetail> {
    const purchase = await db.purchase.findUnique({
      where: { id },
      select: {
        ...this.listSelect(),
        items: {
          select: {
            id: true,
            productId: true,
            quantity: true,
            unitCost: true,
            lineTotal: true,
            product: { select: { name: true, nameAr: true, sku: true, unit: true, unitAr: true } },
          },
          orderBy: { createdAt: 'asc' },
        },
        purchaseReturns: {
          select: {
            ...this.returnSummarySelect(),
            items: { select: { productId: true, quantity: true, lineTotal: true } },
          },
          orderBy: { returnDate: 'desc' },
        },
      },
    });

    if (!purchase) {
      throw new NotFoundException(msg('notFound.purchase'));
    }

    const priorReturns = lineReturns(purchase.purchaseReturns);
    return {
      ...this.toListItem(purchase),
      items: purchase.items.map((item) => ({
        ...priorReturns(item.productId),
        id: item.id,
        productId: item.productId,
        productName: localizedName(item.product),
        productSku: item.product.sku,
        productUnit: localizedUnit(item.product),
        quantity: item.quantity,
        unitCost: item.unitCost.toString(),
        lineTotal: item.lineTotal.toString(),
      })),
      returns: purchase.purchaseReturns.map((row) => this.toReturnSummary(row)),
    };
  }

  // ── Purchase returns ──────────────────────────────────────────────────────

  /**
   * Send goods back to the supplier.
   *
   * The unit cost comes from the original purchase line, never from the request:
   * a return reverses the cost that was actually paid. Quantities are validated
   * against what was bought minus what has already gone back, so the same carton
   * cannot be returned twice.
   *
   * The weighted average cost is deliberately left unchanged. Goods leave at the
   * average they were carried at, so the cost of what remains is unaffected — the
   * alternative (recomputing the average from the original invoice price) would
   * make the inventory valuation depend on the order returns happened to arrive in.
   */
  async createReturn(
    purchaseId: string,
    dto: CreatePurchaseReturnDto,
    context: StockWriteContext = {},
  ): Promise<PurchaseReturnDetail> {
    return runStockWrite(this.prisma, context, ['purchase-return', purchaseId, dto], async (tx) => {
      // Take the parent lock in a separate statement. A waiting return then
      // reads the preceding commit before it checks quantities or locks products.
      await tx.$queryRaw`SELECT id FROM "purchases" WHERE id = ${purchaseId} FOR UPDATE`;
      const purchase = await tx.purchase.findUnique({
        where: { id: purchaseId },
        select: {
          id: true,
          supplierId: true,
          items: { select: { productId: true, quantity: true, unitCost: true, lineTotal: true } },
        },
      });

      if (!purchase) {
        throw new NotFoundException(msg('notFound.purchase'));
      }

      const purchaseLines = new Map(purchase.items.map((item) => [item.productId, item]));

      const requestedIds = dto.items.map((item) => item.productId);
      if (new Set(requestedIds).size !== requestedIds.length) {
        throw new BadRequestException(msg('purchaseReturn.duplicateProduct'));
      }

      // How much of each product has already been returned against this purchase.
      const alreadyReturned = await tx.purchaseReturnItem.groupBy({
        by: ['productId'],
        where: { purchaseReturn: { purchaseId } },
        _sum: { quantity: true, lineTotal: true },
      });
      const returnedByProduct = new Map(alreadyReturned.map((row) => [row.productId, row._sum]));

      for (const item of dto.items) {
        const line = purchaseLines.get(item.productId);

        if (!line) {
          throw new BadRequestException(msg('purchaseReturn.productNotInPurchase'));
        }

        const available = line.quantity - (returnedByProduct.get(item.productId)?.quantity ?? 0);

        if (item.quantity > available) {
          throw new ConflictException(
            msg('purchaseReturn.tooMany', {
              requested: item.quantity,
              available,
              original: line.quantity,
            }),
          );
        }
      }

      const lockedProducts = await this.stockLedger.lockProductsForStockChange(tx, requestedIds);

      const lines = dto.items.map((item) => {
        const purchaseLine = purchaseLines.get(item.productId)!;
        const prior = returnedByProduct.get(item.productId);
        const returnedQuantity = prior?.quantity ?? 0;

        return {
          productId: item.productId,
          quantity: item.quantity,
          unitCost: cost(purchaseLine.unitCost),
          lineTotal: reversalAmount(
            purchaseLine.unitCost,
            purchaseLine.quantity,
            purchaseLine.lineTotal,
            returnedQuantity,
            prior?.lineTotal,
            item.quantity,
          ),
        };
      });

      const totalAmount = documentTotal(lines.map((line) => line.lineTotal));

      const purchaseReturn = await tx.purchaseReturn.create({
        data: {
          purchaseId,
          supplierId: purchase.supplierId,
          returnDate: new Date(dto.returnDate),
          totalAmount,
          reason: dto.reason,
          items: {
            create: lines.map((line) => ({
              productId: line.productId,
              quantity: line.quantity,
              unitCost: line.unitCost,
              lineTotal: line.lineTotal,
            })),
          },
        },
        select: { id: true },
      });

      for (const product of lockedProducts) {
        const line = lines.find((candidate) => candidate.productId === product.id);
        if (!line) {
          continue;
        }

        // Reducing stock can fail if the goods were already sold. That is correct
        // and the message says so: you cannot send back what is no longer there.
        await this.stockLedger.decreaseStock(
          tx,
          {
            productId: product.id,
            type: StockMovementType.PURCHASE_RETURN,
            quantity: line.quantity,
            actorAdminId: context.adminId,
            referenceType: STOCK_REFERENCE_TYPES.purchaseReturn,
            referenceId: purchaseReturn.id,
            reason: dto.reason,
          },
          // Read FOR UPDATE earlier in this transaction, so the resulting quantity
          // is known without another read.
          {
            productLabel: msg('purchaseReturn.movementLabel', { name: localizedName(product) }),
            lockedQuantity: product.stockQuantity,
          },
        );
      }

      return this.findOneReturn(purchaseReturn.id, tx);
    });
  }

  async findReturns(
    query: ListPurchaseReturnsQueryDto,
  ): Promise<PaginatedResult<PurchaseReturnSummary>> {
    const where: Prisma.PurchaseReturnWhereInput = {
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.from || query.to
        ? {
            returnDate: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.purchaseReturn.findMany({
        where,
        select: this.returnSummarySelect(),
        orderBy: { returnDate: 'desc' },
        skip: paginationSkip(query),
        take: query.pageSize,
      }),
      this.prisma.purchaseReturn.count({ where }),
    ]);

    return buildPaginatedResult(
      rows.map((row) => this.toReturnSummary(row)),
      total,
      query,
    );
  }

  async findOneReturn(
    id: string,
    db: Prisma.TransactionClient = this.prisma,
  ): Promise<PurchaseReturnDetail> {
    const purchaseReturn = await db.purchaseReturn.findUnique({
      where: { id },
      select: {
        ...this.returnSummarySelect(),
        items: {
          select: {
            id: true,
            productId: true,
            quantity: true,
            unitCost: true,
            lineTotal: true,
            product: { select: { name: true, nameAr: true, sku: true, unit: true, unitAr: true } },
          },
        },
      },
    });

    if (!purchaseReturn) {
      throw new NotFoundException(msg('notFound.purchaseReturn'));
    }

    return {
      ...this.toReturnSummary(purchaseReturn),
      items: purchaseReturn.items.map((item) => ({
        id: item.id,
        productId: item.productId,
        productName: localizedName(item.product),
        productSku: item.product.sku,
        productUnit: localizedUnit(item.product),
        quantity: item.quantity,
        unitCost: item.unitCost.toString(),
        lineTotal: item.lineTotal.toString(),
      })),
    };
  }

  // ── Internals ─────────────────────────────────────────────────────────────

  /**
   * Weighted average cost, delegated to the shared money utility.
   *
   * `previousCost` is recorded for the response only; the stored value comes from
   * `weightedAverageCost`, which is the single definition of the formula used by
   * this system.
   */
  private recalculateAverageCost(
    product: LockedProduct,
    incomingQuantity: number,
    incomingUnitCost: Prisma.Decimal,
  ): Prisma.Decimal {
    return weightedAverageCost({
      currentQuantity: product.stockQuantity,
      currentAverageCost: product.costPrice,
      incomingQuantity,
      incomingUnitCost,
    });
  }

  private buildFilter(query: ListPurchasesQueryDto): Prisma.PurchaseWhereInput {
    return {
      ...(query.supplierId ? { supplierId: query.supplierId } : {}),
      ...(query.productId ? { items: { some: { productId: query.productId } } } : {}),
      ...(query.from || query.to
        ? {
            purchaseDate: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    };
  }

  private listSelect() {
    return {
      id: true,
      purchaseDate: true,
      totalAmount: true,
      notes: true,
      createdAt: true,
      supplier: { select: { id: true, name: true, nameAr: true } },
      items: { select: { quantity: true } },
      purchaseReturns: { select: { totalAmount: true } },
    } satisfies Prisma.PurchaseSelect;
  }

  private returnSummarySelect() {
    return {
      id: true,
      purchaseId: true,
      returnDate: true,
      totalAmount: true,
      reason: true,
      createdAt: true,
      supplier: { select: { id: true, name: true, nameAr: true } },
      items: { select: { quantity: true } },
    } satisfies Prisma.PurchaseReturnSelect;
  }

  private toListItem(purchase: {
    id: string;
    purchaseDate: Date;
    totalAmount: Prisma.Decimal;
    notes: string | null;
    createdAt: Date;
    supplier: { id: string; name: string; nameAr: string | null } | null;
    items: Array<{ quantity: number }>;
    purchaseReturns: Array<{ totalAmount: Prisma.Decimal }>;
  }): PurchaseListItem {
    return {
      id: purchase.id,
      supplier: purchase.supplier
        ? { id: purchase.supplier.id, name: localizedName(purchase.supplier) }
        : null,
      purchaseDate: purchase.purchaseDate,
      totalAmount: purchase.totalAmount.toFixed(2),
      notes: purchase.notes,
      createdAt: purchase.createdAt,
      lineCount: purchase.items.length,
      totalUnits: purchase.items.reduce((total, item) => total + item.quantity, 0),
      returnedAmount: money(
        purchase.purchaseReturns.reduce(
          (total, current) => total.add(current.totalAmount),
          new Prisma.Decimal(0),
        ),
      ).toFixed(2),
    };
  }

  private toReturnSummary(row: {
    id: string;
    purchaseId: string | null;
    returnDate: Date;
    totalAmount: Prisma.Decimal;
    reason: string;
    createdAt: Date;
    supplier: { id: string; name: string; nameAr: string | null } | null;
    items: Array<{ quantity: number }>;
  }): PurchaseReturnSummary {
    return {
      id: row.id,
      purchaseId: row.purchaseId,
      supplier: row.supplier ? { id: row.supplier.id, name: localizedName(row.supplier) } : null,
      returnDate: row.returnDate,
      totalAmount: row.totalAmount.toFixed(2),
      reason: row.reason,
      createdAt: row.createdAt,
      itemCount: row.items.length,
      totalUnits: row.items.reduce((total, item) => total + item.quantity, 0),
    };
  }
}
