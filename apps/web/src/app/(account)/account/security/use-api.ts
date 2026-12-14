'use client';

import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '../../../../lib/api-client';

/** Loads a GET endpoint; `reload` fetches it again after a change. */
export function useApi<T>(path: string) {
  const [state, setState] = useState<{ data: T | null; error: ApiError | null }>({
    data: null,
    error: null,
  });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api<{ data: T }>(path).then(
      (res) => {
        if (!cancelled) setState({ data: res.data, error: null });
      },
      (e: unknown) => {
        if (cancelled) return;
        setState((prev) => ({
          data: prev.data,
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
