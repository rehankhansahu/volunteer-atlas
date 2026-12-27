import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { loadEnv } from './env.js';

let runtimePool: Pool | null = null;

function createPool(connectionString: string, maxConnections = 10): Pool {
  const useSsl = !connectionString.includes('sslmode=disable');
  return new Pool({
    connectionString,
    min: 0,
    max: maxConnections,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: useSsl ? { rejectUnauthorized: false } : undefined,
  });
}

/**
 * Returns the shared runtime connection pool (prefers DATABASE_URL_POOLED when provided).
 */
export function getPool(): Pool {
  if (!runtimePool) {
    const env = loadEnv();
    const connectionString = env.DATABASE_URL_POOLED ?? env.DATABASE_URL;
    if (!connectionString) {
      throw new Error('DATABASE_URL or DATABASE_URL_POOLED must be configured');
    }
    runtimePool = createPool(connectionString, 15);
  }
  return runtimePool;
}

/**
 * Creates a dedicated direct connection pool for schema migrations and EXPLAIN ANALYZE benchmarks.
 */
export function createDirectPool(): Pool {
  const env = loadEnv();
  const connectionString = env.DATABASE_URL ?? env.DATABASE_URL_POOLED;
  if (!connectionString) {
    throw new Error('DATABASE_URL must be configured');
  }
  return createPool(connectionString, 5);
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function closePool(): Promise<void> {
  if (runtimePool) {
    await runtimePool.end();
    runtimePool = null;
  }
}
