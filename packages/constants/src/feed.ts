/** What a feed post is about. Each kind gets its own colour and filter. */
export const POST_KINDS = ['update', 'hiring', 'seeking', 'question'] as const;
export type PostKind = (typeof POST_KINDS)[number];

export const POST_KIND_LABELS: Record<PostKind, string> = {
  update: 'Update',
  hiring: 'Hiring nearby',
  seeking: 'Looking for work',
  question: 'Ask nearby',
};

/** Shown as the composer prompt for each kind. */
export const POST_KIND_PROMPTS: Record<PostKind, string> = {
  update: 'Share news, a win or something useful for people around you',
  hiring: 'Who are you looking for, and where?',
  seeking: 'What work are you looking for, and what can you do?',
  question: 'Ask people nearby: salaries, employers, places to learn…',
};

export const REACTION_TYPES = ['like', 'celebrate', 'support', 'insightful'] as const;
export type ReactionType = (typeof REACTION_TYPES)[number];

export const REACTION_LABELS: Record<ReactionType, string> = {
  like: 'Like',
  celebrate: 'Celebrate',
  support: 'Support',
  insightful: 'Insightful',
};

export const REACTION_EMOJI: Record<ReactionType, string> = {
  like: '👍',
  celebrate: '🎉',
  support: '🤝',
  insightful: '💡',
};

export const POST_BODY_MAX = 3000;
/** Photos on one post. */
export const POST_IMAGES_MAX = 4;
/** People notified from one post or comment; extra mentions still link. */
export const MENTIONS_MAX = 10;
/** People shown while typing @name or a name in "New message". */
export const PEOPLE_SUGGEST_LIMIT = 8;

/**
 * Mentions are stored in the text as `@[Display name](user-id)` and shown as a
 * link to the person's profile.
 */
export const MENTION_PATTERN =
  /@\[([^\]\n]{1,150})\]\(([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\)/g;

/** The people mentioned in a text, without duplicates, in order. */
export function mentionedUserIds(text: string): string[] {
  const ids = new Set<string>();
  for (const m of text.matchAll(MENTION_PATTERN)) ids.add(m[2]!);
  return [...ids];
}

/** Text with mentions shown as plain names (for notifications and emails). */
export const plainMentions = (text: string) => text.replace(MENTION_PATTERN, '$1');
export const COMMENT_BODY_MAX = 1000;
export const POST_REPORT_REASON_MAX = 500;
export const FEED_PAGE_SIZE = 20;
export const COMMENT_PAGE_SIZE = 50;
/** Feed radius choices in km. Null in the API means all of Nepal. */
export const FEED_RADIUS_KM = [5, 10, 25, 50] as const;
export const FEED_DEFAULT_RADIUS_KM = 25;
