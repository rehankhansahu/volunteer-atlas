-- 009_superadmin_delete_cert_anonymize.sql
-- Additive migration: preserve verified certificates on user/event delete and add missing FK/search indexes.

-- 1. Snapshot columns for anonymized certificate verification
ALTER TABLE certificates
  ADD COLUMN IF NOT EXISTS volunteer_name_snapshot VARCHAR(150),
  ADD COLUMN IF NOT EXISTS event_name_snapshot VARCHAR(255),
  ADD COLUMN IF NOT EXISTS organization_name_snapshot VARCHAR(150);

-- Backfill existing certificates so snapshot columns are never empty
UPDATE certificates c
SET volunteer_name_snapshot = COALESCE(c.volunteer_name_snapshot, u.name),
    event_name_snapshot = COALESCE(c.event_name_snapshot, e.event_name),
    organization_name_snapshot = COALESCE(c.organization_name_snapshot, t.name)
FROM users u, events e, tenants t
WHERE c.volunteer_id = u.id
  AND c.event_id = e.id
  AND c.tenant_id = t.id
  AND (
    c.volunteer_name_snapshot IS NULL
    OR c.event_name_snapshot IS NULL
    OR c.organization_name_snapshot IS NULL
  );

-- 2. Allow volunteer_id and event_id to become NULL (SET NULL instead of CASCADE) so verified certificate codes survive deletion
ALTER TABLE certificates
  ALTER COLUMN volunteer_id DROP NOT NULL,
  ALTER COLUMN event_id DROP NOT NULL;

ALTER TABLE certificates
  DROP CONSTRAINT IF EXISTS certificates_volunteer_id_fkey,
  DROP CONSTRAINT IF EXISTS certificates_event_id_fkey;

ALTER TABLE certificates
  ADD CONSTRAINT certificates_volunteer_id_fkey
    FOREIGN KEY (volunteer_id) REFERENCES users(id) ON DELETE SET NULL,
  ADD CONSTRAINT certificates_event_id_fkey
    FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE SET NULL;

-- 3. Missing indexes for fast cascade deletes and SuperAdmin user search/filtering
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_user_id
  ON audit_logs (actor_user_id);

CREATE INDEX IF NOT EXISTS idx_oauth_accounts_user_id
  ON oauth_accounts (user_id);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_user_id
  ON refresh_tokens (user_id);

CREATE INDEX IF NOT EXISTS idx_certificates_volunteer_id
  ON certificates (volunteer_id);

CREATE INDEX IF NOT EXISTS idx_certificates_event_id
  ON certificates (event_id);

CREATE INDEX IF NOT EXISTS idx_users_role_created
  ON users (role, created_at DESC);
