import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client, createHarness, expectStatus, type Harness } from './support/harness';

describe('home stats', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  it('is public and returns numbers, categories, areas and fresh jobs', async () => {
    const res = await new Client(h.app).get('/stats/home').then(expectStatus(200));
    const d = res.body.data;
    expect(typeof d.liveJobs).toBe('number');
    expect(typeof d.companies).toBe('number');
    expect(d.categories.length).toBeGreaterThan(0);
    expect(d.categories[0]).toEqual(
      expect.objectContaining({ slug: expect.any(String), jobs: expect.any(Number) }),
    );
    expect(d.latest.length).toBeLessThanOrEqual(6);
    for (const a of d.areas)
      expect(a).toEqual({ district: expect.any(String), jobs: expect.any(Number) });
  });
});
