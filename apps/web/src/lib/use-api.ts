'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from './api-client';

/** Loads a GET endpoint; `reload` fetches it again after a change. A null path loads nothing. */
export function useApi<T, M = Record<string, unknown>>(path: string | null) {
  const [state, setState] = useState<{ data: T | null; meta: M | null; error: ApiError | null }>({
    data: null,
    meta: null,
    error: null,
  });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    if (path === null) return;
    api<{ data: T; meta?: M }>(path).then(
      (res) => {
        if (!cancelled) setState({ data: res.data, meta: res.meta ?? null, error: null });
      },
      (e: unknown) => {
        if (cancelled) return;
        setState((prev) => ({
          data: prev.data,
          meta: prev.meta,
          error: e instanceof ApiError ? e : new ApiError(500, 'INTERNAL_ERROR', 'Failed to load.'),
        }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [path, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}
