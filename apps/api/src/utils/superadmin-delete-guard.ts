import crypto from 'node:crypto';
import { getRedisClient } from '../cache/redis.js';
import { AppError } from './errors.js';

const DELETE_LOCK_KEY = 'lock:superadmin:heavy_delete';
const DELETE_LOCK_TTL_SEC = 120;
const DELETE_RATE_MAX_PER_HOUR = 30;
const DELETE_RATE_WINDOW_SEC = 3600;

let memLockToken: string | null = null;
let memLockExpiresAt = 0;
const memRateMap = new Map<string, { count: number; expiresAt: number }>();

export async function checkSuperAdminDeleteRateLimit(
  actorUserId: string,
  maxPerHour = DELETE_RATE_MAX_PER_HOUR
): Promise<void> {
  const redis = getRedisClient();
  const key = `ratelimit:superadmin_delete:${actorUserId}`;
  if (redis) {
    try {
      const count = await redis.incr(key);
      if (count === 1) await redis.expire(key, DELETE_RATE_WINDOW_SEC);
      if (count > maxPerHour) {
        throw new AppError(
          429,
          'DELETE_RATE_LIMITED',
          `Delete limit exceeded (${maxPerHour} deletes per hour). Please wait before retrying.`
        );
      }
      return;
    } catch (err) {
      if (err instanceof AppError) throw err;
    }
  }

  const now = Date.now();
  const existing = memRateMap.get(actorUserId);
  if (!existing || existing.expiresAt <= now) {
    memRateMap.set(actorUserId, { count: 1, expiresAt: now + DELETE_RATE_WINDOW_SEC * 1000 });
    return;
  }
  existing.count += 1;
  if (existing.count > maxPerHour) {
    throw new AppError(
      429,
      'DELETE_RATE_LIMITED',
      `Delete limit exceeded (${maxPerHour} deletes per hour). Please wait before retrying.`
    );
  }
}

export async function acquireSuperAdminDeleteLock(): Promise<string> {
  const token = crypto.randomBytes(16).toString('hex');
  const redis = getRedisClient();
  if (redis) {
    try {
      const ok = await redis.set(DELETE_LOCK_KEY, token, 'EX', DELETE_LOCK_TTL_SEC, 'NX');
      if (ok !== 'OK') {
        throw new AppError(
          409,
          'DELETE_IN_PROGRESS',
          'Another delete operation is currently running. Please wait a moment and retry.'
        );
      }
      return token;
    } catch (err) {
      if (err instanceof AppError) throw err;
    }
  }

  const now = Date.now();
  if (memLockToken && memLockExpiresAt > now) {
    throw new AppError(
      409,
      'DELETE_IN_PROGRESS',
      'Another delete operation is currently running. Please wait a moment and retry.'
    );
  }
  memLockToken = token;
  memLockExpiresAt = now + DELETE_LOCK_TTL_SEC * 1000;
  return token;
}

export async function releaseSuperAdminDeleteLock(token: string): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    try {
      const cur = await redis.get(DELETE_LOCK_KEY);
      if (cur === token) await redis.del(DELETE_LOCK_KEY);
      return;
    } catch {
      // fall through
    }
  }
  if (memLockToken === token) {
    memLockToken = null;
    memLockExpiresAt = 0;
  }
}

export function resetSuperAdminDeleteStateForTests(): void {
  memLockToken = null;
  memLockExpiresAt = 0;
  memRateMap.clear();
}
