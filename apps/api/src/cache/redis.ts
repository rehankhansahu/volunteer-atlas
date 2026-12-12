import Redis from 'ioredis';
import { loadEnv } from '../config/env.js';

let redisClient: Redis | null = null;

export function getRedisClient(): Redis | null {
  const env = loadEnv();
  if (!env.REDIS_URL) {
    return null;
  }

  if (!redisClient) {
    const isTls = env.REDIS_URL.startsWith('rediss://');
    redisClient = new Redis(env.REDIS_URL, {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: false,
      ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
    });

    redisClient.on('error', () => {
      // Handled gracefully per call; structured logging added in Phase 10
    });
  }

  return redisClient;
}

export async function pingRedis(): Promise<{ ok: boolean; latencyMs: number | null }> {
  const client = getRedisClient();
  if (!client) {
    return { ok: false, latencyMs: null };
  }
  const start = performance.now();
  try {
    const res = await client.ping();
    return { ok: res === 'PONG', latencyMs: Number((performance.now() - start).toFixed(2)) };
  } catch {
    return { ok: false, latencyMs: null };
  }
}

export async function closeRedis(): Promise<void> {
  if (redisClient) {
    const client = redisClient;
    redisClient = null;
    await client.quit().catch(() => client.disconnect());
  }
}
