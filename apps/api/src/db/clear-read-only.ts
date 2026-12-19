import { closeRedis, getRedisClient } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';

const REDIS_KEY = 'platform:read_only_state';

export async function clearPlatformReadOnlyFlag(): Promise<void> {
  const redis = getRedisClient();

  const nextState = {
    readOnly: false,
    updatedAt: new Date().toISOString(),
    updatedBy: 'EMERGENCY_CLI',
  };

  if (redis) {
    await redis.set(REDIS_KEY, JSON.stringify(nextState));
  }

  try {
    const tenantRes = await query<{ id: string }>(
      `SELECT id FROM tenants WHERE slug = 'comsats-welfare' LIMIT 1`
    );
    const tenantId = tenantRes.rows[0]?.id;
    if (tenantId) {
      await query(
        `INSERT INTO audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, NULL, 'PLATFORM_READ_ONLY_CLEARED_CLI', 'platform', NULL, $2)`,
        [tenantId, JSON.stringify({ readOnly: false, updatedBy: 'EMERGENCY_CLI' })]
      );
    }
  } finally {
    await closeRedis();
    await closePool();
  }

  process.stdout.write('Platform Read-Only Mode cleared via emergency CLI.\n');
}

if (process.argv[1]?.includes('clear-read-only')) {
  clearPlatformReadOnlyFlag().catch((err) => {
    process.stderr.write(
      `Failed to clear Read-Only flag: ${err instanceof Error ? err.message : String(err)}\n`
    );
    process.exit(1);
  });
}
