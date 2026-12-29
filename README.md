# Volunteer Atlas

**A Smart Multi-Tenant Volunteer Management Platform**

> Built for **CSC337: Advanced Web Technologies** (Fall 2026) — migrating a single-tenant Laravel 12 application into a production-grade, multi-tenant SaaS platform with Next.js, Express, PostgreSQL, Redis, Socket.IO, Apache Kafka, JSON-RPC 2.0, and full observability.

---

## Live Deployment Links

| Service | URL |
| :--- | :--- |
| **Frontend (Next.js App Router on Vercel)** | https://volunteer-atlas-web.vercel.app |
| **Backend API (Express + Socket.IO on Render)** | https://volunteer-atlas-api.onrender.com |
| **Interactive Swagger / OpenAPI Docs** | https://volunteer-atlas-api.onrender.com/api/docs/ |
| **Health & Readiness Probe (`/healthz`)** | https://volunteer-atlas-api.onrender.com/healthz |
| **GitHub Repository** | https://github.com/rehankhansahu/volunteer-atlas |

> **Organization Admin Access:** The admin login/register page (`/admin/login`) is intentionally not linked from the public UI, sitemap, or `robots.txt`; it is shared directly with organizations (and sent in verification, approval, and rejection emails).

---

## Domain Justification (Multi-Tenant SaaS)

**Volunteer Atlas** models each **Organization** (NGO, campus welfare society, civic institute) as an isolated **Tenant** (`tenant_id`), with distinct admins, volunteers, events, applications, role assignments, attendance records, and PDF certificates:

- **Multi-Tenant Isolation:** Shared PostgreSQL database with `tenant_id` foreign-key discriminators on tenant-scoped tables, tenant resolution via JWT `tenantId` claim + `x-tenant-id` header verification, and `403 CROSS_TENANT_ACCESS_DENIED` blocking cross-tenant access.
- **Real-Time Flows:** Socket.IO rooms (`tenant:{tenantId}:events`, `tenant:{tenantId}:event:{eventId}`, `tenant:{tenantId}:user:{userId}`) backed by the `@socket.io/redis-adapter` broadcast live application approvals/rejections and attendance updates.
- **Async Pipelines:** Apache Kafka topics (`volunteer.emails`, `volunteer.certificates`, `volunteer.audit`) partitioned by `tenantId` process confirmation emails (Brevo SMTP), A4 landscape PDF certificates (PDFKit), and persistent audit logs (`audit_logs`).
- **Caching & Concurrency:** Upstash Redis Cache-Aside (`X-Cache: HIT|MISS`, `X-Cache-Latency-Ms`) with write invalidation hooks, Redis-backed rate limiting, and HTTP `Cache-Control` + `ETag` (`304 Not Modified`).

---

## System Architecture

See [docs/architecture.md](docs/architecture.md) and [docs/api-notes.md](docs/api-notes.md) for full protocol and caching details.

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

---

## Multi-Tenant Entity-Relationship Diagram

See [docs/er-diagram.md](docs/er-diagram.md) and SQL migrations under `apps/api/src/db/migrations/`.

```mermaid
erDiagram
  TENANTS ||--o{ USERS : "has members"
  TENANTS ||--o{ EVENTS : "owns events"
  TENANTS ||--o{ AUDIT_LOGS : "records"
  USERS ||--o{ OAUTH_ACCOUNTS : "links"
  USERS ||--o{ REFRESH_TOKENS : "rotates"
  USERS ||--o{ EVENT_APPLICATIONS : "submits"
  EVENTS ||--o{ EVENT_APPLICATIONS : "receives"
  USERS ||--o{ ROLE_ASSIGNMENTS : "assigned"
  EVENTS ||--o{ ROLE_ASSIGNMENTS : "defines"
  USERS ||--o{ ATTENDANCE : "marked"
  EVENTS ||--o{ ATTENDANCE : "tracks"
  USERS ||--o{ CERTIFICATES : "earns"
  EVENTS ||--o{ CERTIFICATES : "issues"

  TENANTS {
    uuid id PK
    varchar name
    varchar slug UK
    varchar tagline
    boolean is_active
  }
  USERS {
    uuid id PK
    uuid tenant_id FK
    varchar role
    varchar name
    varchar username
    varchar email
    varchar phone
    varchar department
    varchar password_hash
  }
  EVENTS {
    uuid id PK
    uuid tenant_id FK
    uuid created_by FK
    varchar event_name
    date event_date
    varchar venue
    text description
    int required_volunteers
  }
  EVENT_APPLICATIONS {
    uuid id PK
    uuid tenant_id FK
    uuid volunteer_id FK
    uuid event_id FK
    varchar status
  }
  ROLE_ASSIGNMENTS {
    uuid id PK
    uuid tenant_id FK
    uuid volunteer_id FK
    uuid event_id FK
    varchar role_name
  }
  ATTENDANCE {
    uuid id PK
    uuid tenant_id FK
    uuid volunteer_id FK
    uuid event_id FK
    varchar attendance_status
  }
  CERTIFICATES {
    uuid id PK
    uuid tenant_id FK
    uuid volunteer_id FK
    uuid event_id FK
    varchar certificate_code UK
    date issue_date
    varchar pdf_status
  }
```

---

## PostgreSQL `EXPLAIN ANALYZE` Benchmark (Before vs. After Composite Indexing)

Captured live against Neon PostgreSQL 18.7 via `npm run db:benchmark --workspace=apps/api` on 15,000 multi-tenant rows inside a rolled-back transaction ([docs/explain-analyze.md](docs/explain-analyze.md)):

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, volunteer_id, event_id, status, created_at
FROM bench_applications
WHERE tenant_id = '11111111-1111-4111-8111-111111111111' AND status = 'pending'
ORDER BY created_at DESC
LIMIT 25;
```

### Before Composite Index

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

### After Composite Index `(tenant_id, status, created_at DESC)`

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

| Metric | Before Index | After Composite Index | Improvement |
| :--- | :--- | :--- | :--- |
| **Scan Strategy** | `Seq Scan` + `top-N heapsort` | `Index Scan` (pre-sorted, no sort node) | Eliminated sort & full scan |
| **Rows Discarded** | `14,250` rows | `0` rows | 100% selective index lookup |
| **Buffer Reads** | `212` buffers | `10` buffers (`8` hit, `2` read) | ~95.3% fewer buffer reads |
| **Execution Time** | `0.908 ms` | `0.058 ms` | **~15.6x faster** |

---

## Test Credentials (All 3 Roles Across 2 Seeded Tenants)

Pass the test credentials below (Bcrypt `cost = 12`). **Note:** SuperAdmin credentials are private and are not stored in the repository.

### Tenant 1 — `comsats-welfare` (COMSATS Welfare Society)

| Role | Email | Username | Password | Portal |
| :--- | :--- | :--- | :--- | :--- |
| `TENANT_ADMIN` | `admin@comsats-welfare.org` | `admin_cui` | `AtlasAdmin#2026` | `/admin/login` |
| `VOLUNTEER` | `ayesha.khan@comsats-welfare.org` | `—` | `AtlasVol#2026` | `/volunteer/login` |
| `VOLUNTEER` | `bilal.ahmed@comsats-welfare.org` | `—` | `AtlasVol#2026` | `/volunteer/login` |

### Tenant 2 — `alkhidmat-youth` (Al-Khidmat Youth Corps)

| Role | Email | Username | Password | Portal |
| :--- | :--- | :--- | :--- | :--- |
| `TENANT_ADMIN` | `admin@alkhidmat-youth.org` | `admin_ak` | `AtlasAdmin#2026` | `/admin/login` |
| `VOLUNTEER` | `zara.malik@alkhidmat-youth.org` | `—` | `AtlasVol#2026` | `/volunteer/login` |
| `VOLUNTEER` | `omar.farooq@alkhidmat-youth.org` | `—` | `AtlasVol#2026` | `/volunteer/login` |

---

## Tech Stack & Monorepo Layout

```text
volunteer-atlas/
├── apps/
│   ├── web/                  # Next.js 15 App Router, React 19, Tailwind CSS, shadcn/ui, TanStack Query, RHF + Zod, Playwright
│   └── api/                  # Express, TypeScript, PostgreSQL (pg), Upstash Redis, Socket.IO, KafkaJS, JSON-RPC 2.0, Pino, Vitest
├── docs/                     # Architecture diagram, ER diagram, EXPLAIN ANALYZE, API notes
├── .github/workflows/ci.yml  # Automated lint, typecheck, format check, Postgres/Redis integration tests, Playwright E2E
├── docker-compose.yml        # Local PostgreSQL, Redis, and Kafka services
└── README.md
```

### Module Highlights

- **Auth & Security:** Bcrypt (`12` rounds), short-lived JWT access tokens (`15m`), `httpOnly; SameSite=Strict` (`Secure` in production) rotating refresh cookies (`va_refresh_token`) with token-family reuse detection (`401 REFRESH_TOKEN_REUSED`), Google OAuth 2.0, Helmet, strict CORS allowlist, Zod validation, XSS sanitization, and BOLA/IDOR guards returning `403`.
- **REST `/api/v1` + JSON-RPC 2.0:** Resource routes for `/tenants`, `/auth`, `/users`, `/dashboard`, `/events` (with Gemini AI description generator), `/applications`, `/roles`, `/attendance`, and `/certificates` (PDFKit A4 certificates) plus batch operations via `POST /api/v1/rpc` (`approveApplication`, `bulkMarkAttendance`, `generateEventCertificates`).
- **Observability:** Pino structured JSON logs with `x-request-id` request correlation, recursive PII redaction (`[REDACTED_PII]`), and `/healthz` readiness checks covering PostgreSQL, Redis, and Kafka.

---

## Local Development & Verification

1. **Configure environment files** (never commit `.env` or `.env.local`):
   ```bash
   cp .env.example .env
   cp apps/api/.env.example apps/api/.env
   cp apps/web/.env.example apps/web/.env.local
   ```
2. **Start optional local Docker backing services** (or use managed cloud URLs in `.env`):
   ```bash
   docker compose up -d
   ```
3. **Install dependencies, migrate, seed, and run:**
   ```bash
   npm install
   npm run db:migrate --workspace=apps/api
   npm run db:seed --workspace=apps/api
   npm run dev
   ```
4. **Quality, Benchmark & Test Suite:**
   ```bash
   npm run format:check
   npm run lint
   npm run typecheck
   npm test
   npm run test:e2e --workspace=apps/web
   npm run db:benchmark --workspace=apps/api
   ```

---

## Google OAuth 2.0 Setup (Local & Live)

Volunteer Atlas uses Google OAuth 2.0 (`openid`, `email`, `profile`) routed through the Next.js same-origin proxy (`/api/v1/auth/oauth/google`) so CSRF nonce cookies (`va_oauth_nonce`) and `HttpOnly; Secure; SameSite=Strict` refresh cookies (`va_refresh_token`) remain strictly scoped to the frontend origin, and Google accounts are linked by stable `sub` ID (`oauth_accounts`) inside the selected tenant (`VOLUNTEER` role by default).

- **Authorized JavaScript origins (Google Cloud Console):**
  - `http://localhost:3000` (local)
  - `https://volunteer-atlas-web.vercel.app` (live)
- **Authorized redirect URIs (Google Cloud Console):**
  - `http://localhost:4000/api/v1/auth/oauth/google/callback` (local direct API)
  - `http://localhost:3000/api/v1/auth/oauth/google/callback` (local Next.js proxy)
  - `https://volunteer-atlas-web.vercel.app/api/v1/auth/oauth/google/callback` (live Vercel proxy)
- **Required Backend Env Vars (Render / `.env` — never commit secrets):**
  - `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`
  - `GOOGLE_CALLBACK_URL=https://volunteer-atlas-web.vercel.app/api/v1/auth/oauth/google/callback` (live)
  - `FRONTEND_URL=https://volunteer-atlas-web.vercel.app` (live)
  - `CORS_ORIGINS=https://volunteer-atlas-web.vercel.app` (strict allowlist, no wildcard)
- **OAuth Consent Screen Audience:**
  - In **Testing** mode, only Gmail accounts listed under **Test users** can sign in.
  - In **Published (In production)** mode, any Google account can sign in using the non-sensitive `openid`, `email`, and `profile` scopes.
- **Google Signup Profile Completion:**
  - New volunteers signing up via Google (`/volunteer/register` -> `Continue with Google`) must complete their `phone` and `department` on `/volunteer/complete-profile` (`PATCH /api/v1/auth/complete-profile`) before accessing volunteer endpoints (`403 PROFILE_INCOMPLETE`).

---

## Telegram & Activepieces Automation

- **Architecture:** `Volunteer Atlas` -> `Kafka (volunteer.automation)` -> `HMAC-SHA256 Signed Webhook` -> `Activepieces` -> `Telegram Bot`
- **Features:**
  - Volunteer account linking via one-time `https://t.me/<BotUsername>?start=<token>` deep links (`POST /api/v1/telegram/webhook` verified by `X-Telegram-Bot-Api-Secret-Token`).
  - Per-tenant automation settings at `/admin/automation` with HTTPS-only SSRF validation, one-time signing secrets, exponential-backoff retries, and delivery logs.
  - Protected 24-hour event reminder feed (`GET /api/v1/automation/reminders`, `x-automation-token` service header).
- **Full Setup & Rotation Guide:** See [docs/automation.md](docs/automation.md).

---

## Organization Self-Registration & Past-Volunteer Invitations

- **Organization Self-Registration (`/admin/login?tab=register`):**
  - Unified Admin Sign in & Register portal with Redis IP/email rate limiting, honeypot protection, 24-hour single-use email verification (`volunteer.emails` via Brevo HTTPS API), and Google OAuth organization registration (`PENDING_REVIEW` after org details submission).
  - Unapproved (`PENDING_REVIEW`) or `REJECTED` organizations are hidden from public tenant lists and blocked with `403 TENANT_NOT_APPROVED` across all operational API routes; admins see `/admin/registration-status`.
  - **SuperAdmin Review (`/admin/super/requests`):** Live pending count via Socket.IO (`org-registration:updated`), Approve or Reject (mandatory reason).
  - **Lazy Purge Policy:** Rejected organizations are purged immediately when the applicant clicks **Understood** (`POST /api/v1/org-registrations/acknowledge`), or lazily after `purge_after` (7 days) on API startup, login, registration, and SuperAdmin requests load — hard-deleting tenant rows and anonymizing PII in `audit_logs` (`REGISTRATION_REJECTED_PURGED`).
- **Past-Volunteer Event Invitations (`/admin/events/create`, `/admin/events/[id]/volunteers`):**
  - Eligible volunteers: active, non-opted-out volunteers in the same tenant with `present` attendance on a completed event who have not already applied.
  - **Free-Tier Limits:** Reuses existing `volunteer.emails` and `volunteer.audit` Kafka topics (staying within Aiven's 5-topic limit), enforces a `100` per-event batch cap and a `250/day` global Redis safety cap for Brevo (excess stays `QUEUED`), and uses signed HMAC tokens for `/volunteer/events/[id]?invite=...` and 1-click unsubscribe.
- **Emergency Read-Only Recovery:** If Platform Read-Only Mode needs to be cleared from a developer terminal without logging in, run `npx tsx apps/api/src/db/clear-read-only.ts` with `DATABASE_URL` and `REDIS_URL` configured.
- **Organization Data Export (TXT) & Archive History:** SuperAdmins can stream a sanitized, keyset-paginated (`500` rows/batch, `50 MB` cap, Redis lock + `10/hr` rate limit) organization export via `GET /api/v1/tenants/:id/export.txt?sections=...`. Purged organizations record only PII-free counts in `organization_archive_summary` (audit logs are exported separately via CSV on `/admin/audit-logs`):
  ```text
  VOLUNTEER ATLAS — ORGANIZATION DATA EXPORT
  Organization: <Org Name> | Slug: <slug> | Status: ACTIVE
  --- 1. ORGANIZATION & REGISTRATION REQUEST ---
  --- 2. ADMINS --- | --- 3. VOLUNTEERS --- | --- 4. EVENTS ---
  --- 5. CERTIFICATES --- | --- 6. SUMMARY ---
  ```
  - Optional `?sections=progress` appends `--- 7. PROGRESS TRACKING ---` without changing the default export.

---

## Progress Tracking, Notifications & Event Schedule (PKT)

- **Progress Tracking (`/volunteer/progress`, `/admin/progress`, `/admin/progress/[eventId]`):**
  - Runs completely alongside **Attendance** (attendance routes, QR check-in, `bulkMarkAttendance`, `attendance:updated`, and certificate/invitation `PRESENT` eligibility are unchanged).
  - Weighted `event_tasks` checklists (manual mode when no tasks exist), volunteer tick/untick, admin verification (verified tasks are locked from volunteer uncheck), `hours_contributed`, `admin_note`, JSON-RPC `bulkUpdateProgress`, Socket.IO `progress:updated`, and PII-free audit actions (`EVENT_TASKS_UPDATED`, `PROGRESS_TASK_COMPLETED`, `PROGRESS_TASK_VERIFIED`, `PROGRESS_UPDATED_BY_ADMIN`).
- **Volunteer Notification Bell (`/volunteer/notifications`):**
  - DB-backed `notifications` table (lazy retention: `>30 days` or `>200/user`) with real-time Socket.IO `notification:new` delivery to `tenant:{tenantId}:user:{userId}` (no new Kafka topic).
  - Top-bar bell with `99+` badge, `(n) Volunteer Atlas` tab title, mark read / mark all read (allowed during Read-Only Mode), and Web Audio API 2-note ping (no audio asset, unlocked on first user interaction, 2s debounce, `localStorage` mute toggle).
- **Event Start & End Date-Time (PKT / `Asia/Karachi`):**
  - `events.start_at` and `events.end_at` (`TIMESTAMPTZ` UTC) backfilled as `09:00–17:00 PKT` while preserving `event_date`.
  - Status (`UPCOMING`, `ONGOING`, `COMPLETED`) is derived at query time (no cron/scheduler).
  - Validation enforces `end > start`, `15 min – 14 days` duration, and future start on create; volunteer event details show non-blocking overlap warnings; QR check-in enforces `[start_at - 30m, end_at]` in production/development.

---

## Event Broker (`BROKER_DRIVER`: Redis Streams Default, Kafka Optional)

- **Default (`BROKER_DRIVER=redis`):** Uses **Redis Streams** on the existing free-tier Upstash Redis (`va:stream:<topic>`, `MAXLEN ~ 1000`, consumer groups, `XACK`, exponential backoff retries, dead-letter stream `va:stream:<topic>:dlq` after 5 failed attempts with `BROKER_MESSAGE_DLQ` audit log, and 24-hour idempotency keys).
  - **Command-efficient:** Zero tight `BLOCK` polling loops. Events dispatch in-process immediately after durable `XADD`; pending/stuck messages are swept once on startup and every 5 minutes (~48 idle commands/hour, <7% of Upstash's 500,000 free monthly commands).
  - `/healthz` reports `broker: { driver: "redis-streams", ok: true }` and `status: "ready"` without requiring Kafka.
- **Optional (`BROKER_DRIVER=kafka`):** Legacy Kafka implementation (`kafka.client.ts`, `kafka.producer.ts`, `kafka.consumer.ts`) and `docker-compose.yml` remain intact for local demos. Activate by setting `BROKER_DRIVER=kafka` together with `KAFKA_BROKERS` and SASL/SSL credentials.

---

## Free-Tier Performance & Keep-Alive (`/ping`)

- **DB-free keep-alive endpoint:** `GET https://volunteer-atlas-api.onrender.com/ping` returns `200 { ok: true }` with **zero PostgreSQL or Redis calls** (rate-limited `60/min/IP`).
- **Recommended free external pinger:** Create a free monitor on **UptimeRobot** or **cron-job.org** hitting `https://volunteer-atlas-api.onrender.com/ping` every **10 minutes**. This keeps Render free tier awake (within `750` instance hours/month) while allowing **Neon Postgres** (`min: 0`, `idleTimeoutMillis: 30_000`) to scale to zero when idle.
- **Instant dropdown & email verify:** Organization dropdown uses Next.js ISR-cached `/api/public/tenants` (`revalidate = 60`), auth pages fire a silent best-effort `/ping` warmup, and `/admin/verify-email?token=...` renders immediately with automatic retries on `504` wake-up.

---

## SuperAdmin Delete Controls & Safety Rules

All destructive actions require **`SUPER_ADMIN`** (`401` unauthenticated, `403` otherwise, `503` in Read-Only Mode), run inside a single DB transaction protected by a Redis lock + `30 deletes/hour` rate limit, and write PII-free `audit_logs` entries:
- **Organizations (`DELETE /api/v1/tenants/:id`):** Root `comsats-welfare` is protected (`403 ROOT_TENANT_PROTECTED`). Requires TXT export download (`archiveDownloaded: true`) and typed `slug` confirmation (`confirmSlug`). Saves PII-free counts to `organization_archive_summary`, anonymizes old tenant audit entries, logs `TENANT_DELETED`, and clears Redis keys.
- **Users (`GET /api/v1/users/manage`, `DELETE /api/v1/users/:id` — `/admin/super/users`):** Cross-tenant search/filter/pagination. SuperAdmin cannot delete themselves or any `SUPER_ADMIN` (`403`). Issued certificates are **retained** with `volunteer_name_snapshot = 'Deleted Volunteer'` and `volunteer_id = NULL` so QR verification stays valid without PII. Revokes refresh tokens and disconnects live Socket.IO sockets.
- **Events (`DELETE /api/v1/events/:id`):** SuperAdmin cross-tenant delete with `confirmEventName` check when certificates exist; retained certificates switch to `event_name_snapshot = 'Deleted Event'` and `event_id = NULL`.
- **Archive Summary (`DELETE /api/v1/org-registrations/archive-history/:id`):** Deletes only the PII-free summary row.
