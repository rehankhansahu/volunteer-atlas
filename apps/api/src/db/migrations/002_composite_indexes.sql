-- Composite indexes optimized for multi-tenant (tenant_id) query scoping and sorting
CREATE INDEX IF NOT EXISTS idx_users_tenant_role_created
  ON users (tenant_id, role, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_events_tenant_date_created
  ON events (tenant_id, event_date ASC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_applications_tenant_status_created
  ON event_applications (tenant_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_applications_tenant_event_status
  ON event_applications (tenant_id, event_id, status);

CREATE INDEX IF NOT EXISTS idx_applications_tenant_volunteer_created
  ON event_applications (tenant_id, volunteer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_role_assignments_tenant_event
  ON role_assignments (tenant_id, event_id, volunteer_id);

CREATE INDEX IF NOT EXISTS idx_role_assignments_tenant_volunteer
  ON role_assignments (tenant_id, volunteer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_attendance_tenant_event_status
  ON attendance (tenant_id, event_id, attendance_status);

CREATE INDEX IF NOT EXISTS idx_attendance_tenant_volunteer
  ON attendance (tenant_id, volunteer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_certificates_tenant_volunteer_issue
  ON certificates (tenant_id, volunteer_id, issue_date DESC);

CREATE INDEX IF NOT EXISTS idx_certificates_tenant_event
  ON certificates (tenant_id, event_id);

CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created
  ON audit_logs (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_refresh_tokens_family_revoked
  ON refresh_tokens (family_id, revoked_at);
