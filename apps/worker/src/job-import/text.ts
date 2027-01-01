import type { EMPLOYMENT_TYPES } from '@nearfeeds/constants';

type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  bull: '•',
  middot: '·',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  copy: '©',
  reg: '®',
  trade: '™',
  euro: '€',
  pound: '£',
};

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (whole, code: string) => {
    if (code[0] !== '#') return ENTITIES[code.toLowerCase()] ?? whole;
    const n = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n > 31 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
  });
}

/** A job description as plain text: paragraphs and bullets kept, markup dropped. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, '')
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<li\b[^>]*>/gi, '\n• ')
      .replace(/<br\s*\/?>|<\/(div|tr|ul|ol)>/gi, '\n')
      .replace(/<\/?(p|h[1-6]|section|article|table)\b[^>]*>/gi, '\n\n')
      .replace(/<\/?[a-z][^>]*>/gi, ''),
  )
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/•\s*\n+/g, '• ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export const clip = (s: string, max: number) =>
  s.length <= max ? s : `${s.slice(0, max - 1).trimEnd()}…`;

/** Job title and source category words, tried in order, to a NearFeeds category. */
const CATEGORY_RULES: [RegExp, string][] = [
  [
    /\b(nurs\w*|doctor|physician|pharmac\w*|medical|clinical|health|therapist|dental)\b/,
    'healthcare',
  ],
  [/\b(teacher|teaching|tutor|lecturer|professor|instructor|education)\b/, 'education-teaching'],
  [/\b(human resources?|hr|recruit\w*|talent acquisition|people operations)\b/, 'human-resources'],
  [/\b(legal|lawyer|attorney|paralegal|counsel)\b/, 'legal'],
  [
    /\b(customer (service|support|success|care)|support (agent|specialist|representative|associate)|help ?desk|call cent(er|re))\b/,
    'customer-service',
  ],
  [
    /\b(sales|marketing|seo|account executive|business development|growth|advertis\w*)\b/,
    'sales-marketing',
  ],
  [
    /\b(design\w*|ux|ui|graphic\w*|video|editor|writer|content|animator|photograph\w*|media)\b/,
    'design-media',
  ],
  [/\b(account(ant|ing|s)|financ\w*|audit\w*|bookkeep\w*|tax|payroll)\b/, 'accounting-finance'],
  [/\b(bank\w*|insurance|loan|teller)\b/, 'banking-insurance'],
  [
    /\b(software|developer|programm(er|ing)|engineering manager|devops|sre|data|cloud|qa|front-?end|back-?end|full-?stack|web|mobile|android|ios|machine learning|ai|it|cyber\w*|information technology|systems?|network)\b/,
    'it-software',
  ],
  [/\b(driver|driving|delivery|courier|logistics|rider)\b/, 'delivery-driving'],
  [
    /\b(hotel|chef|cook|waiter|waitress|barista|restaurant|hospitality|tourism|travel|trek\w*)\b/,
    'hospitality-tourism',
  ],
  [/\b(clean\w*|housekeep\w*|janitor)\b/, 'cleaning-housekeeping'],
  [
    /\b(construction|civil|architect\w*|electric\w*|mechanical|plumb\w*|engineer\w*)\b/,
    'construction-engineering',
  ],
  [/\b(security|guard)\b/, 'security'],
  [/\b(agricultur\w*|farm\w*|livestock|forestry)\b/, 'agriculture'],
  [/\b(manufactur\w*|factory|production|machine operator)\b/, 'manufacturing'],
  [/\b(shop|retail|cashier|store)\b/, 'retail-shop'],
  [/\b(beaut\w*|salon|spa|hairdress\w*)\b/, 'beauty-wellness'],
  [
    /\b(admin\w*|office|secretary|receptionist|assistant|operations|project manage\w*)\b/,
    'administration',
  ],
  [/\b(ngo|humanitarian|development|programme|m&e|monitoring)\b/, 'ngo-development'],
];

/** The title decides first; the source's own categories only when it says nothing. */
export function categorySlug(title: string, categories: string[]): string {
  for (const text of [title, categories.join(' ')]) {
    const plain = text.toLowerCase().replace(/[-_/]/g, ' ');
    const hit = CATEGORY_RULES.find(([rule]) => rule.test(plain));
    if (hit) return hit[1];
  }
  return 'other';
}

export function employmentType(raw: string): EmploymentType {
  const t = raw.toLowerCase();
  if (/part/.test(t)) return 'part_time';
  if (/intern(?!ational)|trainee/.test(t)) return 'internship';
  if (/freelanc/.test(t)) return 'freelance';
  if (/temp|volunteer|seasonal/.test(t)) return 'temporary';
  if (/contract|consult/.test(t)) return 'contract';
  return 'full_time';
}

const PER_MONTH: Record<string, number> = {
  weekly: 52 / 12,
  fortnightly: 26 / 12,
  monthly: 1,
  annual: 1 / 12,
};

/** NearFeeds shows monthly pay. Hourly pay has no honest monthly figure, so it gives null. */
export function monthlyPay(amount: unknown, period: unknown): number | null {
  const n = typeof amount === 'string' && amount.trim() ? Number(amount) : amount;
  const factor = PER_MONTH[typeof period === 'string' && period ? period : 'annual'];
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0 || !factor) return null;
  const month = Math.round(n * factor);
  return month >= 1 && month <= 100_000_000 ? month : null;
}

/** Dates as ISO text, or Unix seconds or milliseconds. */
export function toDate(raw: unknown): Date | null {
  const n = typeof raw === 'string' && /^\d{9,13}$/.test(raw.trim()) ? Number(raw) : raw;
  const date =
    typeof n === 'number'
      ? new Date(n > 1e11 ? n : n * 1000)
      : typeof n === 'string' && n.trim()
        ? new Date(n)
        : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

/** Only web links; anything else (javascript:, mailto:) is dropped. */
export function webUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    const url = new URL(raw.trim());
    return /^https?:$/.test(url.protocol) && url.href.length <= 1000 ? url.href : null;
  } catch {
    return null;
  }
}
