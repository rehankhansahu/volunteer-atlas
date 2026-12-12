# Volunteer Atlas — System Architecture

```mermaid
flowchart TB
  User["Browser / Client (Light & Dark Theme)"] -->|HTTPS| Web["Next.js 15 App Router (Vercel)<br/>RSC, SSR/ISR, TanStack Query, RHF+Zod"]
  Web -->|Same-Origin Proxy /api/v1/*| API["Express API + Socket.IO + JSON-RPC 2.0 (Render)"]
  User -->|WebSocket JWT| API

  API -->|Pooled SQL / tenant_id| PG[("PostgreSQL 18 (Neon)<br/>Composite Indexes + Pooling")]
  API -->|Cache-Aside + Rate Limit + Pub/Sub| Redis[("Redis TLS (Upstash)<br/>TTL & Invalidation Hooks")]
  API -->|SASL_SSL / tenantId key| Kafka["Apache Kafka (Aiven)<br/>volunteer.emails | volunteer.certificates | volunteer.audit"]

  API -->|AI Description Gen| Gemini["Google Gemini API (gemini-3.5-flash-lite)"]
  API -->|OAuth 2.0 OIDC| Google["Google OAuth 2.0"]

  Kafka -->|Email Consumer| SMTP["Brevo SMTP Relay (Transactional Emails)"]
  Kafka -->|PDF Consumer| PDF["PDFKit A4 Certificate Renderer"]
  Kafka -->|Audit Consumer| PG
```

## Multi-Tenant Request Lifecycle

1. **Authentication & Tenant Resolution:** Client sends `Authorization: Bearer <JWT>` (with `tenantId`, `role`, `sub` claims) and `x-tenant-id` header. `resolveTenant()` blocks any cross-tenant mismatch with `403 CROSS_TENANT_ACCESS_DENIED`.
2. **RBAC & BOLA Enforcement:** `requireRole()` enforces `SUPER_ADMIN` / `TENANT_ADMIN` / `VOLUNTEER`; `requireOwnershipOrAdmin()` verifies resource `tenant_id` and `volunteer_id` (`403 BOLA_FORBIDDEN`).
3. **Caching & HTTP Headers:** Cache-Aside reads check Upstash Redis first (`X-Cache: HIT|MISS`) and emit `Cache-Control` + `ETag` (`304 Not Modified`). Writes invalidate tenant version counters and dashboard keys.
4. **Real-Time & Async Pipelines:** Mutations broadcast live Socket.IO events to isolated `tenant:{id}:*` rooms (via Redis Pub/Sub adapter) and publish Kafka events partitioned by `tenantId`.
