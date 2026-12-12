import type { Response } from 'express';
import { getRedisClient } from './redis.js';

export interface CacheAsideResult<T> {
  value: T;
  hit: boolean;
  key: string;
  latencyMs: number;
}

/**
 * Executes the Cache-Aside pattern against Redis with explicit TTLs.
 * Falls back transparently to the fetcher if Redis is unavailable.
 */
export async function cacheAside<T>(options: {
  key: string;
  ttlSeconds: number;
  fetcher: () => Promise<T>;
}): Promise<CacheAsideResult<T>> {
  const start = performance.now();
  const redis = getRedisClient();

  if (redis) {
    try {
      const cached = await redis.get(options.key);
      if (cached !== null) {
        const parsed = JSON.parse(cached) as T;
        return {
          value: parsed,
          hit: true,
          key: options.key,
          latencyMs: Number((performance.now() - start).toFixed(2)),
        };
      }
    } catch {
      // Fall through to origin fetcher on transient Redis errors
    }
  }

  const fresh = await options.fetcher();

  if (redis) {
    try {
      await redis.set(options.key, JSON.stringify(fresh), 'EX', options.ttlSeconds);
    } catch {
      // Non-fatal cache write failure
    }
  }

  return {
    value: fresh,
    hit: false,
    key: options.key,
    latencyMs: Number((performance.now() - start).toFixed(2)),
  };
}

export function attachCacheHeaders(
  res: Response,
  meta: { hit: boolean; key: string; latencyMs: number }
): void {
  res.setHeader('X-Cache', meta.hit ? 'HIT' : 'MISS');
  res.setHeader('X-Cache-Key', meta.key);
  res.setHeader('X-Cache-Latency-Ms', String(meta.latencyMs));
}
