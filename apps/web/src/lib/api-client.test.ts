import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './api-client';

const csrfFailed = () =>
  new Response(
    JSON.stringify({ type: 'about:blank', title: 'Forbidden', status: 403, code: 'CSRF_FAILED' }),
    { status: 403, headers: { 'content-type': 'application/problem+json' } },
  );

describe('api', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('retries a write once when the CSRF cookie changed under it', async () => {
    const jar = { cookie: 'nf_csrf=old' };
    vi.stubGlobal('document', jar);
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () => {
        jar.cookie = 'nf_csrf=new'; // a parallel response replaced the cookie
        return csrfFailed();
      })
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: 1 }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api('/discovery/jobs', { body: {} })).resolves.toEqual({ data: 1 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1]![1].headers['x-csrf-token']).toBe('new');
  });

  it('gives up after one retry', async () => {
    vi.stubGlobal('document', { cookie: 'nf_csrf=t' });
    const fetchMock = vi.fn().mockImplementation(async () => csrfFailed());
    vi.stubGlobal('fetch', fetchMock);

    await expect(api('/discovery/jobs', { body: {} })).rejects.toMatchObject({
      status: 403,
      code: 'CSRF_FAILED',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
