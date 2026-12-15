/**
 * Walk Together: adults find people nearby to walk with. Safety defaults are
 * built in: 18+ only, an approximate area (never an exact position), both
 * people must say yes before they can chat, block and report everywhere, and
 * admins review reports and can suspend a walker.
 */
export const WALK_RULES = {
  minAge: 18,
  /** Walker areas are snapped to a grid this coarse (metres) before storage. */
  areaGridM: 1000,
  /** Distances shown to others are rounded up to whole kilometres, at least this. */
  minShownKm: 2,
  radiusKmOptions: [2, 5, 10, 25],
  defaultRadiusKm: 5,
  pageSize: 30,
  bioMax: 300,
  inviteMessageMax: 200,
  /** Pending invites expire after this many days. */
  inviteTtlDays: 14,
  /** Reports from this many different people suspend a walker until an admin looks. */
  autoSuspendReports: 3,
} as const;

export const WALK_PACES = ['relaxed', 'steady', 'brisk', 'hiking'] as const;
export type WalkPace = (typeof WALK_PACES)[number];

export const WALK_TIMES = ['early_morning', 'morning', 'midday', 'evening', 'night'] as const;
export type WalkTime = (typeof WALK_TIMES)[number];

export const WALK_PURPOSES = ['fitness', 'friendship', 'explore', 'pets', 'dating'] as const;
export type WalkPurpose = (typeof WALK_PURPOSES)[number];

export const WALK_REPORT_REASONS = [
  'unsafe_behaviour',
  'harassment',
  'fake_profile',
  'underage',
  'spam',
  'other',
] as const;
export type WalkReportReason = (typeof WALK_REPORT_REASONS)[number];

export const WALK_LABELS = {
  pace: {
    relaxed: 'Relaxed stroll',
    steady: 'Steady walk',
    brisk: 'Brisk walk',
    hiking: 'Hiking',
  },
  time: {
    early_morning: 'Early morning',
    morning: 'Morning',
    midday: 'Midday',
    evening: 'Evening',
    night: 'Night',
  },
  purpose: {
    fitness: 'Fitness',
    friendship: 'New friends',
    explore: 'Exploring the area',
    pets: 'Dog walks',
    dating: 'Open to dating',
  },
  reportReason: {
    unsafe_behaviour: 'Made me feel unsafe',
    harassment: 'Harassment or abuse',
    fake_profile: 'Fake profile or scam',
    underage: 'Looks under 18',
    spam: 'Spam or selling',
    other: 'Something else',
  },
} as const satisfies {
  pace: Record<WalkPace, string>;
  time: Record<WalkTime, string>;
  purpose: Record<WalkPurpose, string>;
  reportReason: Record<WalkReportReason, string>;
};

/** Safety tips shown before joining and on every walker page. */
export const WALK_SAFETY_TIPS = [
  'Meet in a busy, public place such as a park entrance or a café, in daylight.',
  'Tell a friend where you are going and who you are meeting.',
  'Keep your home address and workplace private until you trust someone.',
  'Leave whenever you feel uncomfortable. You owe nobody a walk.',
  'Block and report anyone who pressures you, asks for money or seems under 18.',
] as const;

/** Whole years between a birth date and today (UTC). */
export function ageOn(birthDate: Date, today = new Date()): number {
  let age = today.getUTCFullYear() - birthDate.getUTCFullYear();
  const beforeBirthday =
    today.getUTCMonth() < birthDate.getUTCMonth() ||
    (today.getUTCMonth() === birthDate.getUTCMonth() &&
      today.getUTCDate() < birthDate.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
}

/** "Under 2 km", "About 4 km": coarse on purpose, so nobody can be pinpointed. */
export function walkDistanceLabel(km: number): string {
  const shown = Math.max(WALK_RULES.minShownKm, Math.ceil(km));
  return shown <= WALK_RULES.minShownKm ? `Under ${shown} km` : `About ${shown} km`;
}
