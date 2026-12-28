import {
  BadRequestException,
  ConflictException,
  createParamDecorator,
  ExecutionContext,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash } from 'node:crypto';
import type { Request } from 'express';
import { STOCK_TRANSACTION_OPTIONS } from '../common/constants/stock.constants';
import { msg } from '../common/i18n/message.helper';
import { sumMoney } from '../common/utils/money.util';
import { PrismaService } from '../prisma/prisma.service';

export interface StockWriteContext {
  adminId?: string;
  key?: string;
}

/** Valid individual prices can still overflow a NUMERIC(12,2) document.
 * All line amounts are nonnegative, so one bound covers the lines as well. */
export function documentTotal(lines: Prisma.Decimal[]): Prisma.Decimal {
  const total = sumMoney(lines);
  if (total.gte('10000000000')) throw new BadRequestException(msg('stock.amountLimit'));
  return total;
}

export const StockWrite = createParamDecorator(
  (_data: unknown, context: ExecutionContext): StockWriteContext => {
    const request = context.switchToHttp().getRequest<Request>();
    return { adminId: request.user!.id, key: request.get('Idempotency-Key') };
  },
);

// Object key order is immaterial. Preserve line order and the validated decimal strings.
function fingerprint(command: unknown): string {
  const json = JSON.stringify(command, (_name, value: unknown) => {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const fields = value as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(fields)
          .sort()
          .map((key) => [key, fields[key]]),
      );
    }
    return value;
  });
  return createHash('sha256').update(json).digest('hex');
}

export function runStockWrite<T extends object>(
  prisma: PrismaService,
  context: StockWriteContext,
  command: unknown,
  execute: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  const { adminId, key } = context;
  if (key !== undefined && (!adminId || !/^[A-Za-z0-9._:-]{1,128}$/.test(key))) {
    throw new BadRequestException(msg('stock.invalidKey'));
  }

  return prisma.$transaction(
    async (tx) => {
      if (!key || !adminId) return execute(tx);

      const payloadHash = fingerprint(command);
      const where = { adminId_key: { adminId, key } };
      // ON CONFLICT waits for a competing writer. READ COMMITTED gives the next
      // statement a fresh snapshot. A rolled-back claim can be acquired again.
      const claim = await tx.stockRequest.createMany({
        data: [{ adminId, key, payloadHash }],
        skipDuplicates: true,
      });
      if (!claim.count) {
        const saved = await tx.stockRequest.findUniqueOrThrow({ where });
        if (saved.payloadHash !== payloadHash || saved.response === null) {
          throw new ConflictException(msg('stock.keyConflict'));
        }
        // This is the original HTTP payload, including its original localized names.
        return saved.response as T;
      }
      const result = await execute(tx);
      const response = JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue;
      await tx.stockRequest.update({ where, data: { response } });
      return result;
    },
    {
      ...STOCK_TRANSACTION_OPTIONS,
      isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
    },
  );
}
