import { createDirectPool } from '../config/database.js';

/**
 * Measures real PostgreSQL EXPLAIN (ANALYZE, BUFFERS) execution plans
 * before and after applying our composite index on 10,000 tenant-scoped rows.
 * All benchmark rows are created inside a rolled-back transaction so no test clutter remains.
 */
async function runExplainBenchmark(): Promise<void> {
  const pool = createDirectPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Create a temporary benchmark table mirroring event_applications + 10,000 rows across 5 tenants
    await client.query(`
      CREATE TEMP TABLE bench_applications (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id UUID NOT NULL,
        volunteer_id UUID NOT NULL,
        event_id UUID NOT NULL,
        status VARCHAR(20) NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      ) ON COMMIT DROP;
    `);

    const targetTenantId = '11111111-1111-4111-8111-111111111111';
    await client.query(
      `
      INSERT INTO bench_applications (tenant_id, volunteer_id, event_id, status, created_at)
      SELECT
        CASE WHEN g % 5 = 0 THEN $1::uuid ELSE gen_random_uuid() END,
        gen_random_uuid(),
        gen_random_uuid(),
        CASE WHEN g % 4 = 0 THEN 'pending' WHEN g % 4 = 1 THEN 'approved' ELSE 'rejected' END,
        NOW() - (g || ' minutes')::interval
      FROM generate_series(1, 15000) AS g;
      `,
      [targetTenantId]
    );
    await client.query('ANALYZE bench_applications;');

    const benchmarkQuery = `
      EXPLAIN (ANALYZE, BUFFERS)
      SELECT id, volunteer_id, event_id, status, created_at
      FROM bench_applications
      WHERE tenant_id = '${targetTenantId}' AND status = 'pending'
      ORDER BY created_at DESC
      LIMIT 25;
    `;

    const beforeRes = await client.query<{ 'QUERY PLAN': string }>(benchmarkQuery);
    const beforePlan = beforeRes.rows.map((r) => r['QUERY PLAN']).join('\n');

    await client.query(`
      CREATE INDEX idx_bench_applications_tenant_status_created
        ON bench_applications (tenant_id, status, created_at DESC);
    `);
    await client.query('ANALYZE bench_applications;');

    const afterRes = await client.query<{ 'QUERY PLAN': string }>(benchmarkQuery);
    const afterPlan = afterRes.rows.map((r) => r['QUERY PLAN']).join('\n');

    await client.query('ROLLBACK');

    process.stdout.write('=== EXPLAIN ANALYZE BEFORE COMPOSITE INDEX ===\n');
    process.stdout.write(beforePlan + '\n\n');
    process.stdout.write('=== EXPLAIN ANALYZE AFTER COMPOSITE INDEX ===\n');
    process.stdout.write(afterPlan + '\n');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  runExplainBenchmark().catch((err: unknown) => {
    process.stderr.write(`Benchmark failed: ${String(err)}\n`);
    process.exit(1);
  });
}
