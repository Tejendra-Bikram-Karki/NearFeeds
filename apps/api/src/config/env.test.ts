import { describe, expect, it } from 'vitest';
import { parseApiEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://nearfeeds:nearfeeds@localhost:5432/nearfeeds',
  REDIS_URL: 'redis://localhost:6379',
  MFA_ENCRYPTION_KEY: Buffer.alloc(32, 7).toString('base64'),
};

describe('parseApiEnv', () => {
  it('treats blank settings as not set', () => {
    const env = parseApiEnv({ ...base, GEOCODER_URL: '', S3_ENDPOINT: ' ', OVERPASS_URL: '' });
    expect(env.GEOCODER_URL).toBeUndefined();
    expect(env.S3_ENDPOINT).toBeUndefined();
    expect(env.OVERPASS_URL[0]).toBe('https://overpass-api.de/api/interpreter');
    expect(env.OVERPASS_URL.length).toBeGreaterThan(1);
    expect(env.API_PORT).toBe(4000);
  });

  it('names every missing or broken setting and says where to fix it', () => {
    const run = () => parseApiEnv({ ...base, MFA_ENCRYPTION_KEY: '', REDIS_URL: 'nope' });
    expect(run).toThrow(/MFA_ENCRYPTION_KEY: is missing/);
    expect(run).toThrow(/REDIS_URL: Invalid URL/);
    expect(run).toThrow(/\.env file at the repository root/);
  });

  it('accepts several Overpass mirrors, tried in order', () => {
    const env = parseApiEnv({ ...base, OVERPASS_URL: 'http://a.test/api, http://b.test/api' });
    expect(env.OVERPASS_URL).toEqual(['http://a.test/api', 'http://b.test/api']);
    expect(() => parseApiEnv({ ...base, OVERPASS_URL: 'not a url' })).toThrow(/OVERPASS_URL/);
  });
});
