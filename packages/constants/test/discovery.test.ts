import { describe, expect, it } from 'vitest';
import { clampRadiusKm, MAX_RADIUS_KM, MIN_RADIUS_KM, nextRadiusStop } from '../src/discovery';

describe('nextRadiusStop', () => {
  it('returns the next larger stop', () => {
    expect(nextRadiusStop(5)).toBe(10);
    expect(nextRadiusStop(7)).toBe(10);
    expect(nextRadiusStop(0)).toBe(1);
  });

  it('returns null at the largest stop', () => {
    expect(nextRadiusStop(100)).toBeNull();
    expect(nextRadiusStop(250)).toBeNull();
  });
});

describe('clampRadiusKm', () => {
  it('keeps values inside the supported range', () => {
    expect(clampRadiusKm(0.2)).toBe(MIN_RADIUS_KM);
    expect(clampRadiusKm(5000)).toBe(MAX_RADIUS_KM);
    expect(clampRadiusKm(12.5)).toBe(12.5);
  });

  it('treats non-numbers as the minimum', () => {
    expect(clampRadiusKm(Number.NaN)).toBe(MIN_RADIUS_KM);
  });
});
