import { describe, expect, it } from 'vitest';
import { compactCount, EARN_RULES, isBusinessKind } from '../src';

describe('earn', () => {
  it('shortens counts for the reel rail', () => {
    expect(compactCount(0)).toBe('0');
    expect(compactCount(999)).toBe('999');
    expect(compactCount(1000)).toBe('1K');
    expect(compactCount(1250)).toBe('1.3K');
    expect(compactCount(25_400)).toBe('25K');
    expect(compactCount(1_500_000)).toBe('1.5M');
    expect(compactCount(42_000_000)).toBe('42M');
  });

  it('keeps the reward rules sensible', () => {
    expect(EARN_RULES.adMinWatchMs).toBeGreaterThanOrEqual(5000);
    expect(EARN_RULES.dailyPointsCap).toBeGreaterThanOrEqual(EARN_RULES.rewardPointsMax);
  });

  it('treats only places, offers and tours as business sectors', () => {
    expect(['job', 'place', 'offer', 'tour', 'people', 'media'].filter(isBusinessKind)).toEqual([
      'place',
      'offer',
      'tour',
    ]);
  });
});
