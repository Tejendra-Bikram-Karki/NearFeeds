/**
 * Short reply suggestions for chats, picked from what the other person last
 * wrote. Runs in the browser with simple rules: nothing is sent anywhere.
 */
const RULES: { test: RegExp; replies: string[] }[] = [
  {
    test: /\b(interview|meet|visit|come (in|by)|trial)\b/i,
    replies: ['Yes, that works for me.', 'What time suits you?', 'Can we do another day?'],
  },
  {
    test: /\b(salary|pay|wage|rate|how much|npr|rs\.?)\b/i,
    replies: ['What is the salary range?', 'That sounds fair.', 'Can we discuss it in person?'],
  },
  {
    test: /\b(cv|resume|experience|documents?|certificate)\b/i,
    replies: [
      'Sure, I will share my resume.',
      'I have relevant experience.',
      'My profile has the details.',
    ],
  },
  {
    test: /\b(where|location|address|area|near)\b/i,
    replies: ['Where exactly is it?', 'I live nearby.', 'Can you share the location?'],
  },
  {
    test: /\b(when|start|join|available|shift|time)\b/i,
    replies: ['I can start next week.', 'I am available mornings.', 'What are the hours?'],
  },
  {
    test: /\b(thank|thanks|dhanyabad|dhanyabaad)\b/i,
    replies: ['You are welcome!', 'Happy to help.', 'Talk soon.'],
  },
  {
    test: /\?\s*$/,
    replies: ['Yes', 'No, sorry', 'Let me check and get back to you.'],
  },
  {
    test: /\b(hi|hello|namaste|hey)\b/i,
    replies: ['Namaste! How can I help?', 'Hi! Thanks for reaching out.', 'Hello!'],
  },
];

const FALLBACK = ['Thanks!', 'Sounds good.', 'Can you tell me more?'];

/** Ways to open a first message to someone. */
export const OPENERS = [
  'Namaste! I saw your post nearby and wanted to connect.',
  'Hi! Are you still hiring?',
  'Hello! I am looking for work in this area.',
];

/** Up to 3 replies to the last message the other person sent. */
export function quickReplies(lastIncoming: string | null): string[] {
  if (!lastIncoming?.trim()) return [];
  return RULES.find((r) => r.test.test(lastIncoming))?.replies ?? FALLBACK;
}
