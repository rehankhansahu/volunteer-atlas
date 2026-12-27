'use client';

let lastPingAt = 0;
const PING_COOLDOWN_MS = 60_000;

/**
 * Best-effort silent keep-alive ping to wake the Render free-tier API while the user fills a form.
 * Calls /ping (zero DB/Redis load) so Neon can remain asleep. Never throws or surfaces errors.
 */
export function warmupApiPing(): void {
  if (typeof window === 'undefined') return;
  const now = Date.now();
  if (now - lastPingAt < PING_COOLDOWN_MS) return;
  lastPingAt = now;

  const apiUrl = process.env.NEXT_PUBLIC_API_URL;
  const pingTarget = apiUrl
    ? `${apiUrl.replace(/\/api\/v1\/?$/, '').replace(/\/$/, '')}/ping`
    : '/api/v1/platform/status';

  void fetch(pingTarget, {
    method: 'GET',
    mode: 'cors',
    cache: 'no-store',
  }).catch(() => undefined);
}

export function isWakeableError(status?: number, err?: unknown): boolean {
  if (status === 502 || status === 503 || status === 504) return true;
  if (err instanceof TypeError) return true;
  return false;
}
