-- Telegram account linking + Tenant automation webhook settings & delivery logs

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS telegram_chat_id VARCHAR(64),
  ADD COLUMN IF NOT EXISTS telegram_linked_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_users_tenant_telegram
  ON users (tenant_id, telegram_chat_id)
  WHERE telegram_chat_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS telegram_link_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(128) NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_telegram_link_tokens_tenant_user
  ON telegram_link_tokens (tenant_id, user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS tenant_automation_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL UNIQUE REFERENCES tenants(id) ON DELETE CASCADE,
  webhook_url TEXT,
  signing_secret_encrypted TEXT,
  signing_secret_prefix VARCHAR(16),
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  application_approved BOOLEAN NOT NULL DEFAULT TRUE,
  application_rejected BOOLEAN NOT NULL DEFAULT TRUE,
  event_reminder BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS automation_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_type VARCHAR(64) NOT NULL,
  status VARCHAR(20) NOT NULL CHECK (status IN ('pending', 'success', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  response_code INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_automation_deliveries_tenant_created
  ON automation_deliveries (tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_deliveries_tenant_status
  ON automation_deliveries (tenant_id, status);
