import crypto from 'node:crypto';
import { getRedisClient } from './redis.js';

export const CACHE_TTL = {
  PUBLIC_TENANTS: 300,
  EVENTS_LIST: 60,
  EVENT_DETAIL: 60,
  ADMIN_DASHBOARD: 45,
} as const;

export function hashQueryParams(params: Record<string, unknown>): string {
  const normalized = Object.keys(params)
    .sort()
    .reduce<Record<string, unknown>>((acc, key) => {
      if (params[key] !== undefined) acc[key] = params[key];
      return acc;
    }, {});
  return crypto.createHash('sha1').update(JSON.stringify(normalized)).digest('hex').slice(0, 12);
}

export async function getTenantEventsVersion(tenantId: string): Promise<string> {
  const redis = getRedisClient();
  if (!redis) return '0';
  try {
    const ver = await redis.get(`tenant:${tenantId}:events:ver`);
    return ver ?? '0';
  } catch {
    return '0';
  }
}

export function buildPublicTenantsKey(): string {
  return 'tenants:public';
}

export function buildEventsListKey(
  tenantId: string,
  version: string,
  volunteerId: string | undefined,
  queryParams: Record<string, unknown>
): string {
  const scope = volunteerId ? `vol:${volunteerId}` : 'all';
  return `tenant:${tenantId}:events:v${version}:${scope}:${hashQueryParams(queryParams)}`;
}

export function buildEventDetailKey(
  tenantId: string,
  eventId: string,
  volunteerId?: string
): string {
  return `tenant:${tenantId}:events:detail:${eventId}:${volunteerId ?? 'all'}`;
}

export function buildAdminDashboardKey(tenantId: string): string {
  return `tenant:${tenantId}:dashboard:admin`;
}

export async function invalidatePublicTenantsCache(): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    await redis.del(buildPublicTenantsKey()).catch(() => undefined);
  }
  const frontendUrl = process.env.FRONTEND_URL?.replace(/\/+$/, '');
  if (frontendUrl && process.env.NODE_ENV !== 'test') {
    const headers: Record<string, string> = {};
    if (process.env.REVALIDATE_SECRET) {
      headers['x-revalidate-secret'] = process.env.REVALIDATE_SECRET;
    }
    void fetch(`${frontendUrl}/api/revalidate/tenants`, {
      method: 'POST',
      headers,
      signal: AbortSignal.timeout(4000),
    }).catch(() => undefined);
  }
}

export async function invalidateTenantEventsCache(
  tenantId: string,
  eventId?: string
): Promise<void> {
  const redis = getRedisClient();
  if (!redis) return;
  const ops: Promise<unknown>[] = [
    redis.incr(`tenant:${tenantId}:events:ver`),
    redis.del(buildAdminDashboardKey(tenantId)),
  ];
  if (eventId) {
    ops.push(redis.del(buildEventDetailKey(tenantId, eventId, undefined)));
  }
  await Promise.allSettled(ops);
}

export async function invalidateTenantDashboardCache(tenantId: string): Promise<void> {
  const redis = getRedisClient();
  if (!redis) return;
  await redis.del(buildAdminDashboardKey(tenantId)).catch(() => undefined);
}
