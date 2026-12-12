# Volunteer Atlas

**A Smart Multi-Tenant Volunteer Management Platform**

> Built for **CSC337: Advanced Web Technologies** — migrating a single-tenant Laravel 12 application into a production-grade, multi-tenant SaaS architecture.

## Architecture Overview

- **Frontend (`apps/web`):** Next.js (App Router), React Server Components, SSR/ISR, Suspense, TanStack Query, React Hook Form + Zod, Tailwind CSS + shadcn/ui (preserving the original visual design system and light/dark CSS tokens).
- **Backend (`apps/api`):** Node.js + Express (TypeScript) in a strict layered architecture (`routes/controllers -> services -> domain -> repositories`).
- **Database:** PostgreSQL with `tenant_id` multi-tenant isolation, composite indexes, and connection pooling.
- **Caching & Rate Limiting:** Redis Cache-Aside with explicit TTLs, invalidation hooks, Redis-backed rate limiting, and HTTP `Cache-Control` / `ETag`.
- **Real-Time & Async:** Socket.IO with Redis Pub/Sub adapter (isolated tenant/event rooms), Apache Kafka producers & consumers (confirmation emails, PDF certificates, audit logs), and JSON-RPC 2.0 batch operations.
- **Security & Observability:** Argon2/Bcrypt password hashing, short-lived JWT + rotating `httpOnly; Secure; SameSite=Strict` refresh tokens, Google OAuth 2.0, 3-role RBAC + BOLA/IDOR guards, Helmet, Zod validation, Pino JSON logs with `x-request-id` and PII redaction.

## Monorepo Layout

```text
volunteer-atlas/
├── apps/
│   ├── web/               # Next.js App Router frontend
│   └── api/               # Express + Socket.IO + Kafka backend
├── docs/                  # Architecture diagrams, ER diagram, EXPLAIN ANALYZE
├── .github/workflows/     # CI pipelines
├── docker-compose.yml     # Local PostgreSQL, Redis, and Kafka services
└── README.md
```

## Quick Start (Local)

1. Copy environment templates:
   - `cp .env.example .env`
   - `cp apps/api/.env.example apps/api/.env`
   - `cp apps/web/.env.example apps/web/.env.local`
2. Start local backing services (optional if using managed cloud DB/Redis/Kafka):
   ```bash
   docker compose up -d
   ```
3. Install dependencies and verify checks:
   ```bash
   npm install
   npm run lint
   npm run typecheck
   npm run format:check
   ```

*(Architecture diagrams, `EXPLAIN ANALYZE` benchmarks, and test credentials for all 3 roles across 2 tenants will be added as the build progresses.)*
