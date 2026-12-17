-- Allow anonymized REGISTRATION_REJECTED_PURGED audit entries after tenant hard-delete
ALTER TABLE audit_logs
  ALTER COLUMN tenant_id DROP NOT NULL;
