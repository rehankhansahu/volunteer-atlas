import { getRedisClient } from '../../cache/redis.js';
import { query } from '../../config/database.js';
import { emitPlatformReadOnly } from '../../sockets/socket.emitter.js';

export interface PlatformReadOnlyState {
  readOnly: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

const REDIS_KEY = 'platform:read_only_state';
const MEMORY_CACHE_TTL_MS = 5000;

let memoryState: PlatformReadOnlyState = {
  readOnly: false,
  updatedAt: null,
  updatedBy: null,
};
let lastFetchedAt = 0;

export async function getPlatformReadOnlyState(): Promise<PlatformReadOnlyState> {
  const now = Date.now();
  if (now - lastFetchedAt < MEMORY_CACHE_TTL_MS) {
    return memoryState;
  }

  const redis = getRedisClient();
  if (redis) {
    try {
      const raw = await redis.get(REDIS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<PlatformReadOnlyState>;
        memoryState = {
          readOnly: Boolean(parsed.readOnly),
          updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : null,
          updatedBy: typeof parsed.updatedBy === 'string' ? parsed.updatedBy : null,
        };
      }
      lastFetchedAt = now;
    } catch {
      // Fall back to in-memory state if Redis read fails
    }
  } else {
    lastFetchedAt = now;
  }

  return memoryState;
}

export async function setPlatformReadOnlyState(
  readOnly: boolean,
  actor: {
    userId: string;
    tenantId: string;
    actorLabel: string;
    requestId?: string | null;
  }
): Promise<PlatformReadOnlyState> {
  const nextState: PlatformReadOnlyState = {
    readOnly,
    updatedAt: new Date().toISOString(),
    updatedBy: actor.actorLabel,
  };

  memoryState = nextState;
  lastFetchedAt = Date.now();

  const redis = getRedisClient();
  if (redis) {
    try {
      await redis.set(REDIS_KEY, JSON.stringify(nextState));
    } catch {
      // Keep in-memory state updated even if Redis write fails
    }
  }

  emitPlatformReadOnly(nextState);

  try {
    await query(
      `INSERT INTO audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, request_id, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        actor.tenantId,
        actor.userId,
        readOnly ? 'PLATFORM_READ_ONLY_ENABLED' : 'PLATFORM_READ_ONLY_DISABLED',
        'platform',
        null,
        actor.requestId ?? null,
        JSON.stringify({ readOnly, updatedBy: actor.actorLabel }),
      ]
    );
  } catch {
    // Non-blocking audit insert
  }

  return nextState;
}

export function resetPlatformReadOnlyMemoryCacheForTests(): void {
  memoryState = { readOnly: false, updatedAt: null, updatedBy: null };
  lastFetchedAt = 0;
}
