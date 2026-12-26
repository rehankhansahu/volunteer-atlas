-- 008_progress_notifications_event_times.sql
-- Additive migration: Progress Tracking tables, Notifications table, and Event start_at/end_at (UTC).
-- Does NOT modify attendance table or alter existing event_date values.

-- 1. Progress Tracking (completely independent of attendance)
CREATE TABLE IF NOT EXISTS event_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  title VARCHAR(200) NOT NULL,
  description TEXT,
  weight INTEGER NOT NULL DEFAULT 1 CHECK (weight >= 1 AND weight <= 100),
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_event_tasks_tenant_event_sort
  ON event_tasks (tenant_id, event_id, sort_order, created_at);

CREATE TABLE IF NOT EXISTS volunteer_event_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  volunteer_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(20) NOT NULL DEFAULT 'NOT_STARTED'
    CHECK (status IN ('NOT_STARTED', 'IN_PROGRESS', 'COMPLETED')),
  progress_percent INTEGER NOT NULL DEFAULT 0 CHECK (progress_percent >= 0 AND progress_percent <= 100),
  hours_contributed NUMERIC(6, 2) CHECK (hours_contributed IS NULL OR (hours_contributed >= 0 AND hours_contributed <= 1000)),
  admin_note TEXT,
  updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_volunteer_event_progress UNIQUE (event_id, volunteer_id)
);

CREATE INDEX IF NOT EXISTS idx_vol_event_progress_tenant_event_status
  ON volunteer_event_progress (tenant_id, event_id, status);

CREATE INDEX IF NOT EXISTS idx_vol_event_progress_tenant_volunteer
  ON volunteer_event_progress (tenant_id, volunteer_id);

CREATE TABLE IF NOT EXISTS volunteer_task_completions (
  progress_id UUID NOT NULL REFERENCES volunteer_event_progress(id) ON DELETE CASCADE,
  task_id UUID NOT NULL REFERENCES event_tasks(id) ON DELETE CASCADE,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_by VARCHAR(20) NOT NULL CHECK (completed_by IN ('VOLUNTEER', 'ADMIN')),
  verified_by_admin BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (progress_id, task_id)
);

CREATE INDEX IF NOT EXISTS idx_vol_task_completions_task
  ON volunteer_task_completions (task_id);

-- 2. Notifications (DB + Socket.IO; no Kafka topic needed)
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(60) NOT NULL,
  title VARCHAR(180) NOT NULL,
  body VARCHAR(500) NOT NULL,
  link VARCHAR(255),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_read_created
  ON notifications (user_id, read_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_tenant_created
  ON notifications (tenant_id, created_at DESC);

-- 3. Event start_at and end_at (TIMESTAMPTZ stored in UTC; backfill existing event_date at 09:00-17:00 PKT)
ALTER TABLE events
  ADD COLUMN IF NOT EXISTS start_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS end_at TIMESTAMPTZ;

UPDATE events
SET start_at = ((event_date::text || ' 09:00:00')::timestamp AT TIME ZONE 'Asia/Karachi'),
    end_at   = ((event_date::text || ' 17:00:00')::timestamp AT TIME ZONE 'Asia/Karachi')
WHERE start_at IS NULL OR end_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_events_tenant_start_end
  ON events (tenant_id, start_at, end_at);
