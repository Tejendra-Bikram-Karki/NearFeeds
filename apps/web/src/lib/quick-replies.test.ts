import { describe, expect, it } from 'vitest';
import { quickReplies } from './quick-replies';

describe('quickReplies', () => {
  it('suggests nothing without an incoming message', () => {
    expect(quickReplies(null)).toEqual([]);
    expect(quickReplies('  ')).toEqual([]);
  });

  it('matches what the message is about', () => {
    expect(quickReplies('Can you come for an interview on Sunday?')[0]).toBe(
      'Yes, that works for me.',
    );
    expect(quickReplies('The salary is NPR 25,000')).toContain('That sounds fair.');
    expect(quickReplies('Dhanyabad!')).toContain('You are welcome!');
    expect(quickReplies('Are you free?')).toContain('Yes');
  });

  it('falls back to general replies', () => {
    expect(quickReplies('Okay.')).toEqual(['Thanks!', 'Sounds good.', 'Can you tell me more?']);
  });
});
