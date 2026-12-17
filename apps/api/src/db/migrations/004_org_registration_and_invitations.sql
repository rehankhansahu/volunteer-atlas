-- Feature A: Organization Admin self-registration, approval, rejection & lazy purge
-- Feature B: Past-volunteer event invitations & opt-out support

ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS status VARCHAR(40) NOT NULL DEFAULT 'ACTIVE'
  CHECK (status IN ('PENDING_EMAIL_VERIFICATION', 'PENDING_REVIEW', 'ACTIVE', 'REJECTED', 'SUSPENDED'));

UPDATE tenants
SET status = CASE WHEN is_active THEN 'ACTIVE' ELSE 'SUSPENDED' END
WHERE status = 'ACTIVE' AND is_active = FALSE;

CREATE INDEX IF NOT EXISTS idx_tenants_status ON tenants (status);

CREATE TABLE IF NOT EXISTS tenant_registration_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  org_name VARCHAR(150) NOT NULL,
  org_type VARCHAR(40) NOT NULL CHECK (org_type IN ('NGO', 'Society', 'Institute', 'Other')),
  city VARCHAR(100) NOT NULL,
  country VARCHAR(100) NOT NULL,
  official_email VARCHAR(255) NOT NULL UNIQUE,
  phone VARCHAR(30) NOT NULL,
  website VARCHAR(500),
  description TEXT NOT NULL,
  planned_event_types VARCHAR(255) NOT NULL,
  first_planned_event VARCHAR(255) NOT NULL,
  expected_volunteers INTEGER NOT NULL CHECK (expected_volunteers >= 1),
  applicant_name VARCHAR(150) NOT NULL,
  applicant_email VARCHAR(255) NOT NULL,
  status VARCHAR(40) NOT NULL DEFAULT 'PENDING_EMAIL_VERIFICATION'
    CHECK (status IN ('PENDING_EMAIL_VERIFICATION', 'PENDING_REVIEW', 'APPROVED', 'REJECTED')),
  verification_token_hash VARCHAR(128),
  verification_expires_at TIMESTAMPTZ,
  email_verified_at TIMESTAMPTZ,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  decision VARCHAR(20) CHECK (decision IN ('APPROVED', 'REJECTED')),
  decision_reason TEXT,
  notice_acknowledged_at TIMESTAMPTZ,
  purge_after TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_tenant_reg_req_status_submitted
  ON tenant_registration_requests (status, submitted_at DESC);

CREATE INDEX IF NOT EXISTS idx_tenant_reg_req_purge_after
  ON tenant_registration_requests (purge_after)
  WHERE purge_after IS NOT NULL;

ALTER TABLE events
  ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'UPCOMING'
  CHECK (status IN ('UPCOMING', 'COMPLETED'));

UPDATE events
SET status = 'COMPLETED'
WHERE event_date < CURRENT_DATE;

CREATE INDEX IF NOT EXISTS idx_events_tenant_status_date
  ON events (tenant_id, status, event_date);

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS invitations_opt_out BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS event_invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  volunteer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'QUEUED'
    CHECK (status IN ('QUEUED', 'SENT', 'FAILED', 'OPENED', 'APPLIED', 'UNSUBSCRIBED')),
  sent_at TIMESTAMPTZ,
  applied_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_event_invitations_event_volunteer UNIQUE (event_id, volunteer_id)
);

CREATE INDEX IF NOT EXISTS idx_event_invitations_tenant_event_status
  ON event_invitations (tenant_id, event_id, status);
