import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_UNREACHABLE_EVENT, ApiError, OFFLINE_MESSAGE, api, friendlyError } from './api-client';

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

  it('treats a proxy error page as the service being down and tells the banner', async () => {
    const events: string[] = [];
    vi.stubGlobal('window', { dispatchEvent: (e: Event) => events.push(e.type) });
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(new Response('<html>Internal Server Error</html>', { status: 500 })),
    );

    await expect(api('/me')).rejects.toMatchObject({ status: 500, code: 'NETWORK_ERROR' });
    expect(events).toEqual([API_UNREACHABLE_EVENT]);
  });

  it('reports a refused connection as a network error', async () => {
    const events: string[] = [];
    vi.stubGlobal('window', { dispatchEvent: (e: Event) => events.push(e.type) });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fetch failed')));

    await expect(api('/me')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
    expect(events).toEqual([API_UNREACHABLE_EVENT]);
  });
});

describe('friendlyError', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('says there is no internet when the browser is offline', () => {
    vi.stubGlobal('navigator', { onLine: false });
    expect(friendlyError(new TypeError('Failed to fetch'))).toBe(OFFLINE_MESSAGE);
  });

  it('turns browser network errors into plain words when online', () => {
    vi.stubGlobal('navigator', { onLine: true });
    expect(friendlyError(new TypeError('Failed to fetch'))).toBe(
      'Could not reach NearFeeds. Check your connection.',
    );
  });

  it('keeps API messages and other errors as they are', () => {
    vi.stubGlobal('navigator', { onLine: true });
    expect(friendlyError(new ApiError(400, 'BAD_REQUEST', 'Choose a place.'))).toBe(
      'Choose a place.',
    );
    expect(friendlyError(new Error('The upload failed.'))).toBe('The upload failed.');
    expect(friendlyError('nope', 'Could not save.')).toBe('Could not save.');
  });
});
