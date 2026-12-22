import { describe, expect, it } from 'vitest';
import { loggableUrl } from './loggable-url';

describe('loggableUrl', () => {
  it('drops invitation tokens', () => {
    expect(loggableUrl('/api/v1/invitations/s3cret')).toBe('/api/v1/invitations/[redacted]');
    expect(loggableUrl('/api/v1/invitations/s3cret/accept')).toBe(
      '/api/v1/invitations/[redacted]/accept',
    );
  });

  it('drops places and typed text but keeps the rest', () => {
    expect(loggableUrl('/api/v1/locations/reverse?lat=27.71&lng=85.32')).toBe(
      '/api/v1/locations/reverse?lat=-&lng=-',
    );
    expect(loggableUrl('/api/v1/events?q=chess&page=2')).toBe('/api/v1/events?q=-&page=2');
    expect(loggableUrl('/api/v1/health/ready')).toBe('/api/v1/health/ready');
  });
});
