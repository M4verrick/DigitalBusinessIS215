import { useCallback, useEffect, useRef, useState } from 'react';

const BASE = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8092';

let token: string | null = null;
let onSignedOut: () => void = () => {};

export function setToken(value: string | null) {
  token = value;
}
export function whenSignedOut(fn: () => void) {
  onSignedOut = fn;
}

// Difference between the salon server's clock and this device's clock, in ms.
let clockSkew = 0;
export function serverNow(): Date {
  return new Date(Date.now() + clockSkew);
}
export async function syncClock() {
  const health = await api<{ now: string }>('/api/health');
  clockSkew = Date.parse(health.now) - Date.now();
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError('Cannot reach the salon server. Check your connection and try again.', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token) onSignedOut();
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status}).`, res.status);
  return data as T;
}

// Loads `path` when the screen mounts and whenever `path` changes; `path = null` skips loading.
// Data is only returned for the current path, and a slow answer to an older request is dropped,
// so switching from one day to another can never show the first day's free times.
export function useApi<T>(path: string | null) {
  const [result, setResult] = useState<{ path: string; data: T | null; error: string | null } | null>(null);
  const [loading, setLoading] = useState(path !== null);
  const latest = useRef(0);

  const reload = useCallback(async () => {
    const request = ++latest.current;
    if (path === null) return;
    setLoading(true);
    try {
      const data = await api<T>(path);
      if (request === latest.current) setResult({ path, data, error: null });
    } catch (err) {
      if (request === latest.current) setResult((r) => ({ path, data: r?.path === path ? r.data : null, error: (err as Error).message }));
    } finally {
      if (request === latest.current) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    reload();
  }, [reload]);

  const current = result?.path === path ? result : null;
  return { data: current?.data ?? null, error: current?.error ?? null, loading, reload };
}

export function money(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}
