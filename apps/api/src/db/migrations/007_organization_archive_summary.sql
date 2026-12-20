-- 007_organization_archive_summary.sql
-- Lightweight PII-free archive summary recorded whenever a tenant is purged.

CREATE TABLE IF NOT EXISTS organization_archive_summary (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  org_name VARCHAR(150) NOT NULL,
  slug VARCHAR(120) NOT NULL,
  status VARCHAR(40) NOT NULL,
  purged_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  events_count INTEGER NOT NULL DEFAULT 0,
  volunteers_count INTEGER NOT NULL DEFAULT 0,
  certificates_count INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_org_archive_summary_purged_at
  ON organization_archive_summary (purged_at DESC);
