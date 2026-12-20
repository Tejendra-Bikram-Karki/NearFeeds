import {
  EVENT_STATUS_LABELS,
  type EventResponse,
  type EventStatus,
  type EventType,
  formatMinor,
  type SectorField,
} from '@nearfeeds/constants';
import type { OrderStatus, PaymentMethod, ProductKind } from '@nearfeeds/constants';

/** An event in a list. */
export interface EventCard {
  id: string;
  type: EventType;
  title: string;
  venueName: string;
  areaLabel: string;
  startsAt: string;
  endsAt: string;
  timezone: string;
  entryFeeMinor: number;
  currency: string;
  capacity: number | null;
  posterUrl: string | null;
  goingCount: number;
  interestedCount: number;
  registrationOpen: boolean;
  status: EventStatus;
  ended: boolean;
  distanceKm: number | null;
  pin: { lat: number; lng: number };
  host: { name: string; organizationSlug: string | null };
}

export interface EventPage {
  data: EventCard[];
  total: number;
  page: number;
  pageSize: number;
}

export interface MyEventAnswer {
  response: EventResponse;
  fullName: string | null;
  phone: string | null;
  email: string | null;
  answers: Record<string, unknown>;
}

/** One event, as its page shows it. */
export interface EventDetail extends EventCard {
  description: string;
  audience: string | null;
  team: { name: string; role: string | null }[];
  addressLine: string | null;
  countryCode: string | null;
  feeNote: string | null;
  facilities: string[];
  rules: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  formFields: SectorField[];
  statusReason: string | null;
  publishedAt: string | null;
  cancelledAt: string | null;
  posterDocumentId: string | null;
  organizationId: string | null;
  host: {
    name: string;
    organizationSlug: string | null;
    person: string;
    verified: boolean;
  };
  me: MyEventAnswer | null;
  canManage: boolean;
  full: boolean;
}

export interface PersonalOrder {
  id: string;
  number: string;
  kind: ProductKind;
  title: string;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  baseCurrency: string | null;
  baseSubtotalMinor: number | null;
  baseTaxMinor: number | null;
  status: OrderStatus;
  method: PaymentMethod | null;
  targetType: string | null;
  targetId: string | null;
  failureReason: string | null;
  expiresAt: string;
  createdAt: string;
}

/** What the organizer sees on their event page. */
export interface ManagedEvent extends EventDetail {
  paidAt: string | null;
  submittedAt: string | null;
  reviewedAt: string | null;
  notInterestedCount: number;
  hostingFee: { required: boolean; priceMinor: number; currency: string; label: string };
  orders: PersonalOrder[];
  isHost: boolean;
}

export interface MyHostedEvent extends EventCard {
  statusReason: string | null;
  paidAt: string | null;
}

export interface Participant {
  id: string;
  response: EventResponse;
  fullName: string;
  accountName: string;
  phone: string | null;
  email: string | null;
  answers: Record<string, unknown>;
  checkedInAt: string | null;
  createdAt: string;
}

export interface ParticipantList {
  formFields: SectorField[];
  counts: { going: number; interested: number; notInterested: number; checkedIn: number };
  data: Participant[];
}

/** "Sat, 27 Dec · 10:00 – 16:00" in the event's own time zone. */
export function eventWhen(e: Pick<EventCard, 'startsAt' | 'endsAt' | 'timezone'>): string {
  const tz = safeZone(e.timezone);
  const start = new Date(e.startsAt);
  const end = new Date(e.endsAt);
  const day = (d: Date) =>
    d.toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      timeZone: tz,
    });
  const time = (d: Date) =>
    d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz });
  return day(start) === day(end)
    ? `${day(start)} · ${time(start)} – ${time(end)}`
    : `${day(start)}, ${time(start)} – ${day(end)}, ${time(end)}`;
}

/** The big date tile: { month: 'DEC', day: '27' }. */
export function dateTile(e: Pick<EventCard, 'startsAt' | 'timezone'>) {
  const tz = safeZone(e.timezone);
  const d = new Date(e.startsAt);
  return {
    month: d.toLocaleDateString('en-GB', { month: 'short', timeZone: tz }).toUpperCase(),
    day: d.toLocaleDateString('en-GB', { day: 'numeric', timeZone: tz }),
  };
}

export function safeZone(tz: string): string {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    return 'UTC';
  }
}

export const feeLabel = (e: Pick<EventCard, 'entryFeeMinor' | 'currency'>) =>
  e.entryFeeMinor === 0 ? 'Free entry' : formatMinor(e.entryFeeMinor, e.currency);

/** Draft, Live, Ended... */
export function eventStatusLabel(e: Pick<EventCard, 'status' | 'ended'>): string {
  if (e.status === 'published' && e.ended) return EVENT_STATUS_LABELS.ended;
  return EVENT_STATUS_LABELS[e.status];
}

export function eventStatusTone(
  e: Pick<EventCard, 'status' | 'ended'>,
): 'success' | 'warning' | 'danger' | 'neutral' | 'info' {
  if (e.status === 'published') return e.ended ? 'neutral' : 'success';
  if (e.status === 'pending_review' || e.status === 'awaiting_payment') return 'warning';
  if (e.status === 'rejected' || e.status === 'removed' || e.status === 'cancelled')
    return 'danger';
  return 'info';
}

/** "2 days to go", "Happening now", "Starts in 3 hours". */
export function countdown(e: Pick<EventCard, 'startsAt' | 'endsAt'>, now = Date.now()): string {
  const start = new Date(e.startsAt).getTime();
  const end = new Date(e.endsAt).getTime();
  if (now >= end) return 'Ended';
  if (now >= start) return 'Happening now';
  const hours = Math.round((start - now) / 3_600_000);
  if (hours < 1) return 'Starting soon';
  if (hours < 24) return `Starts in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'Tomorrow' : `In ${days} days`;
}
