import { describe, expect, it } from 'vitest';
import { ageOn, SECTOR_KINDS, walkDistanceLabel } from '../src';

describe('Walk Together rules', () => {
  it('counts age in whole years, birthday included', () => {
    const today = new Date('2026-12-15T00:00:00Z');
    expect(ageOn(new Date('2008-12-15T00:00:00Z'), today)).toBe(18);
    expect(ageOn(new Date('2008-12-16T00:00:00Z'), today)).toBe(17);
  });

  it('never shows a distance finer than whole kilometres, nor under 2 km', () => {
    expect(walkDistanceLabel(0.1)).toBe('Under 2 km');
    expect(walkDistanceLabel(1.9)).toBe('Under 2 km');
    expect(walkDistanceLabel(2.1)).toBe('About 3 km');
  });

  it('is a people sector', () => {
    expect(SECTOR_KINDS).toContain('people');
  });
});
