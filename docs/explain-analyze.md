# PostgreSQL EXPLAIN ANALYZE Benchmark (Before vs. After Composite Indexing)

Captured live against Neon PostgreSQL 18.7 using `npm run db:benchmark --workspace=apps/api` on 15,000 multi-tenant application rows (`bench_applications`, executed inside a rolled-back transaction).

## Target Query

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, volunteer_id, event_id, status, created_at
FROM bench_applications
WHERE tenant_id = '11111111-1111-4111-8111-111111111111' AND status = 'pending'
ORDER BY created_at DESC
LIMIT 25;
```

## Before Composite Index

```text
Limit  (cost=458.16..458.23 rows=25 width=64) (actual time=0.883..0.887 rows=25.00 loops=1)
  Buffers: local hit=212
  ->  Sort  (cost=458.16..460.04 rows=750 width=64) (actual time=0.882..0.884 rows=25.00 loops=1)
        Sort Key: created_at DESC
        Sort Method: top-N heapsort  Memory: 28kB
        Buffers: local hit=212
        ->  Seq Scan on bench_applications  (cost=0.00..437.00 rows=750 width=64) (actual time=0.011..0.790 rows=750.00 loops=1)
              Filter: ((tenant_id = '11111111-1111-4111-8111-111111111111'::uuid) AND ((status)::text = 'pending'::text))
              Rows Removed by Filter: 14250
              Buffers: local hit=212
Planning Time: 0.143 ms
Execution Time: 0.908 ms
```

## After Composite Index (`(tenant_id, status, created_at DESC)`)

```text
Limit  (cost=0.29..29.83 rows=25 width=64) (actual time=0.023..0.036 rows=25.00 loops=1)
  Buffers: local hit=8 read=2
  ->  Index Scan using idx_bench_applications_tenant_status_created on bench_applications  (cost=0.29..886.51 rows=750 width=64) (actual time=0.022..0.033 rows=25.00 loops=1)
        Index Cond: ((tenant_id = '11111111-1111-4111-8111-111111111111'::uuid) AND ((status)::text = 'pending'::text))
        Index Searches: 1
        Buffers: local hit=8 read=2
Planning Time: 0.182 ms
Execution Time: 0.058 ms
```

## Summary Comparison

| Metric | Before Index | After Composite Index | Improvement |
| :--- | :--- | :--- | :--- |
| Scan Strategy | `Seq Scan` + `top-N heapsort` | `Index Scan` (pre-sorted, no sort node) | Eliminated sort & full scan |
| Rows Discarded | `14,250` rows | `0` rows | 100% selective index lookup |
| Buffer Reads | `212` buffers | `10` buffers (`8` hit, `2` read) | ~95.3% fewer buffer reads |
| Execution Time | `0.908 ms` | `0.058 ms` | ~15.6x faster |
