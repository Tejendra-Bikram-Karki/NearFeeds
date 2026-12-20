import type { Prisma, PrismaClient } from '@nearfeeds/database';

type Db = Prisma.TransactionClient | PrismaClient;

/**
 * Whether an organizer's events skip review: NearFeeds verified them as an
 * organizer, or the event is hosted by a Business Verified organization.
 */
export async function hostTrusted(
  db: Db,
  event: { hostUserId: string; organizationId: string | null },
): Promise<boolean> {
  const [organizer, org] = await Promise.all([
    db.eventOrganizer.findUnique({
      where: { userId: event.hostUserId },
      select: { status: true },
    }),
    event.organizationId
      ? db.organization.findUnique({
          where: { id: event.organizationId },
          select: { verification: true, status: true },
        })
      : null,
  ]);
  if (organizer?.status === 'verified') return true;
  return org?.verification === 'verified' && org.status === 'active';
}

/**
 * Called once the hosting fee is paid: the event goes live for trusted
 * organizers, or to review for everyone else. Safe to call twice.
 */
export async function releasePaidEvent(db: Db, eventId: string): Promise<void> {
  const event = await db.event.findUnique({
    where: { id: eventId },
    select: { id: true, status: true, hostUserId: true, organizationId: true, paidAt: true },
  });
  if (!event) return;
  const now = new Date();
  if (event.status !== 'awaiting_payment') {
    if (!event.paidAt) await db.event.update({ where: { id: event.id }, data: { paidAt: now } });
    return;
  }
  const trusted = await hostTrusted(db, event);
  await db.event.updateMany({
    where: { id: event.id, status: 'awaiting_payment' },
    data: trusted
      ? { paidAt: now, status: 'published', publishedAt: now, statusReason: null }
      : { paidAt: now, status: 'pending_review', statusReason: null },
  });
}
