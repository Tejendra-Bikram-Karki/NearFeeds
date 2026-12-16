import { Inject, Injectable, Logger } from '@nestjs/common';
import type { PrismaClient } from '@nearfeeds/database';
import { WORKER_PRISMA } from './database.provider';

/** Every few minutes: cancels unpaid orders past their deadline and ends lapsed boosts. */
export const HOUSEKEEPING_INTERVAL_MS = 5 * 60_000;

@Injectable()
export class Housekeeping {
  private readonly logger = new Logger(Housekeeping.name);

  constructor(@Inject(WORKER_PRISMA) private readonly prisma: PrismaClient) {}

  async run(): Promise<{ orders: number; promotions: number }> {
    const orders = await this.prisma.order.updateMany({
      where: { status: 'pending', expiresAt: { lt: new Date() } },
      data: { status: 'cancelled', failureReason: 'Expired before payment.' },
    });
    const promotions = await this.prisma.listing.updateMany({
      where: { promotedUntil: { lt: new Date() } },
      data: { promotionTier: null, promotedUntil: null },
    });
    if (orders.count || promotions.count) {
      this.logger.log({ orders: orders.count, promotions: promotions.count }, 'Housekeeping');
    }
    return { orders: orders.count, promotions: promotions.count };
  }
}
