/**
 * Events on Explore: anyone can host a hackathon, meetup, match, gig or
 * consultation near them. Organizers who are not verified wait for a
 * NearFeeds review before their event goes live; hosting can carry a fee
 * (Rs 300 out of the box) once an admin switches charging on.
 */
export const EVENT_RULES = {
  titleMax: 150,
  descriptionMax: 5000,
  audienceMax: 500,
  rulesMax: 3000,
  venueMax: 150,
  addressMax: 250,
  feeNoteMax: 200,
  maxTeam: 20,
  maxFacilities: 20,
  facilityMax: 60,
  maxFormFields: 15,
  maxCapacity: 1_000_000,
  /** An event can last up to this many days (festivals, exhibitions). */
  maxDays: 60,
  /** And be planned up to this far ahead. */
  maxDaysAhead: 730,
  pageSize: 24,
  /** The hosting fee before an admin changes the package, in paisa. */
  defaultHostingFeeMinor: 30_000,
  /** Distances offered on the events search; Custom covers the rest. */
  radiusStopsKm: [5, 10, 20, 50, 100],
  defaultRadiusKm: 20,
  participantsPageSize: 100,
} as const;

/** What kind of event it is. */
export const EVENT_TYPES = [
  'hackathon',
  'meetup',
  'workshop',
  'conference',
  'consulting',
  'sports',
  'music',
  'festival',
  'exhibition',
  'networking',
  'charity',
  'religious',
  'other',
] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_TYPE_LABELS: Record<EventType, string> = {
  hackathon: 'Hackathon',
  meetup: 'Meetup',
  workshop: 'Workshop or class',
  conference: 'Conference or talk',
  consulting: 'Consulting session',
  sports: 'Sports',
  music: 'Music or band',
  festival: 'Festival or fair',
  exhibition: 'Exhibition',
  networking: 'Networking',
  charity: 'Charity or volunteering',
  religious: 'Religious or cultural',
  other: 'Other',
};

/** Icon names (drawn by the web's Icon component) per event type. */
export const EVENT_TYPE_ICON = {
  hackathon: 'laptop',
  meetup: 'users',
  workshop: 'wrench',
  conference: 'mic',
  consulting: 'briefcase',
  sports: 'trophy',
  music: 'music',
  festival: 'ticket',
  exhibition: 'image',
  networking: 'network',
  charity: 'heart',
  religious: 'flower',
  other: 'calendar',
} as const satisfies Record<EventType, string>;
export type EventTypeIcon = (typeof EVENT_TYPE_ICON)[EventType];

export const EVENT_STATUSES = [
  'draft',
  'awaiting_payment',
  'pending_review',
  'published',
  'rejected',
  'cancelled',
  'removed',
] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];

export const EVENT_STATUS_LABELS: Record<EventStatus | 'ended', string> = {
  draft: 'Draft',
  awaiting_payment: 'Waiting for the hosting fee',
  pending_review: 'Waiting for review',
  published: 'Live',
  rejected: 'Not approved',
  cancelled: 'Cancelled',
  removed: 'Removed by NearFeeds',
  ended: 'Ended',
};

/** How someone answers an event. */
export const EVENT_RESPONSES = ['going', 'interested', 'not_interested'] as const;
export type EventResponse = (typeof EVENT_RESPONSES)[number];

export const EVENT_RESPONSE_LABELS: Record<EventResponse, string> = {
  going: 'Joining',
  interested: 'Interested',
  not_interested: 'Not interested',
};

/** Facilities organizers tick most often; they can add their own too. */
export const EVENT_FACILITY_SUGGESTIONS = [
  'Parking',
  'Food',
  'Drinking water',
  'Wi-Fi',
  'Power sockets',
  'Toilets',
  'Wheelchair access',
  'First aid',
  'Seating',
  'Certificates',
  'Prizes',
  'Swag',
] as const;

/** When to search: from now on, or a window. */
export const EVENT_WHEN = ['upcoming', 'today', 'this_week', 'this_month'] as const;
export type EventWhen = (typeof EVENT_WHEN)[number];

export const EVENT_WHEN_LABELS: Record<EventWhen, string> = {
  upcoming: 'Upcoming',
  today: 'Today',
  this_week: 'Next 7 days',
  this_month: 'Next 30 days',
};
