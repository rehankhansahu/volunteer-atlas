import { query } from '../../config/database.js';

export interface TenantAutomationSettingsRow {
  id: string;
  tenant_id: string;
  webhook_url: string | null;
  signing_secret_encrypted: string | null;
  signing_secret_prefix: string | null;
  enabled: boolean;
  application_approved: boolean;
  application_rejected: boolean;
  event_reminder: boolean;
  updated_at: string;
}

export interface AutomationDeliveryRow {
  id: string;
  tenant_id: string;
  event_type: string;
  status: 'pending' | 'success' | 'failed';
  attempts: number;
  last_error: string | null;
  response_code: number | null;
  created_at: string;
  updated_at: string;
}

export interface UpcomingReminderRow {
  tenant_id: string;
  tenant_slug: string;
  tenant_name: string;
  volunteer_name: string;
  telegram_chat_id: string;
  event_name: string;
  event_date: string;
  venue: string;
}

export class AutomationRepository {
  async getSettings(tenantId: string): Promise<TenantAutomationSettingsRow | null> {
    const res = await query<TenantAutomationSettingsRow>(
      `SELECT id, tenant_id, webhook_url, signing_secret_encrypted, signing_secret_prefix,
              enabled, application_approved, application_rejected, event_reminder, updated_at
       FROM tenant_automation_settings
       WHERE tenant_id = $1
       LIMIT 1`,
      [tenantId]
    );
    return res.rows[0] ?? null;
  }

  async upsertSettings(input: {
    tenantId: string;
    webhookUrl: string | null;
    enabled: boolean;
    applicationApproved: boolean;
    applicationRejected: boolean;
    eventReminder: boolean;
    signingSecretEncrypted?: string;
    signingSecretPrefix?: string;
  }): Promise<TenantAutomationSettingsRow> {
    const res = await query<TenantAutomationSettingsRow>(
      `INSERT INTO tenant_automation_settings (
         tenant_id, webhook_url, signing_secret_encrypted, signing_secret_prefix,
         enabled, application_approved, application_rejected, event_reminder, updated_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       ON CONFLICT (tenant_id) DO UPDATE SET
         webhook_url = EXCLUDED.webhook_url,
         signing_secret_encrypted = COALESCE(EXCLUDED.signing_secret_encrypted, tenant_automation_settings.signing_secret_encrypted),
         signing_secret_prefix = COALESCE(EXCLUDED.signing_secret_prefix, tenant_automation_settings.signing_secret_prefix),
         enabled = EXCLUDED.enabled,
         application_approved = EXCLUDED.application_approved,
         application_rejected = EXCLUDED.application_rejected,
         event_reminder = EXCLUDED.event_reminder,
         updated_at = NOW()
       RETURNING id, tenant_id, webhook_url, signing_secret_encrypted, signing_secret_prefix,
                 enabled, application_approved, application_rejected, event_reminder, updated_at`,
      [
        input.tenantId,
        input.webhookUrl,
        input.signingSecretEncrypted ?? null,
        input.signingSecretPrefix ?? null,
        input.enabled,
        input.applicationApproved,
        input.applicationRejected,
        input.eventReminder,
      ]
    );
    return res.rows[0];
  }

  async updateSecret(
    tenantId: string,
    signingSecretEncrypted: string,
    signingSecretPrefix: string
  ): Promise<TenantAutomationSettingsRow> {
    const res = await query<TenantAutomationSettingsRow>(
      `INSERT INTO tenant_automation_settings (
         tenant_id, signing_secret_encrypted, signing_secret_prefix, updated_at
       )
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (tenant_id) DO UPDATE SET
         signing_secret_encrypted = EXCLUDED.signing_secret_encrypted,
         signing_secret_prefix = EXCLUDED.signing_secret_prefix,
         updated_at = NOW()
       RETURNING id, tenant_id, webhook_url, signing_secret_encrypted, signing_secret_prefix,
                 enabled, application_approved, application_rejected, event_reminder, updated_at`,
      [tenantId, signingSecretEncrypted, signingSecretPrefix]
    );
    return res.rows[0];
  }

  async createDelivery(tenantId: string, eventType: string): Promise<string> {
    const res = await query<{ id: string }>(
      `INSERT INTO automation_deliveries (tenant_id, event_type, status, attempts)
       VALUES ($1, $2, 'pending', 0)
       RETURNING id`,
      [tenantId, eventType]
    );
    return res.rows[0].id;
  }

  async updateDelivery(input: {
    id: string;
    tenantId: string;
    status: 'pending' | 'success' | 'failed';
    attempts: number;
    responseCode: number | null;
    lastError: string | null;
  }): Promise<void> {
    await query(
      `UPDATE automation_deliveries
       SET status = $1,
           attempts = $2,
           response_code = $3,
           last_error = $4,
           updated_at = NOW()
       WHERE id = $5 AND tenant_id = $6`,
      [
        input.status,
        input.attempts,
        input.responseCode,
        input.lastError ? input.lastError.slice(0, 500) : null,
        input.id,
        input.tenantId,
      ]
    );
  }

  async listDeliveries(tenantId: string, limit = 20): Promise<AutomationDeliveryRow[]> {
    const res = await query<AutomationDeliveryRow>(
      `SELECT id, tenant_id, event_type, status, attempts, last_error, response_code, created_at, updated_at
       FROM automation_deliveries
       WHERE tenant_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [tenantId, limit]
    );
    return res.rows;
  }

  async listUpcomingReminders(tenantSlug?: string): Promise<UpcomingReminderRow[]> {
    const params: unknown[] = [];
    let tenantClause = '';
    if (tenantSlug) {
      params.push(tenantSlug);
      tenantClause = `AND t.slug = $1`;
    }

    const res = await query<UpcomingReminderRow>(
      `SELECT t.id AS tenant_id,
              t.slug AS tenant_slug,
              t.name AS tenant_name,
              u.name AS volunteer_name,
              u.telegram_chat_id,
              e.event_name,
              e.event_date::text AS event_date,
              e.venue
       FROM event_applications ea
       JOIN events e ON e.id = ea.event_id AND e.tenant_id = ea.tenant_id
       JOIN users u ON u.id = ea.volunteer_id AND u.tenant_id = ea.tenant_id
       JOIN tenants t ON t.id = ea.tenant_id
       JOIN tenant_automation_settings tas ON tas.tenant_id = t.id
       WHERE ea.status = 'approved'
         AND t.is_active = TRUE
         AND u.is_active = TRUE
         AND u.telegram_chat_id IS NOT NULL
         AND tas.enabled = TRUE
         AND tas.event_reminder = TRUE
         AND e.event_date >= CURRENT_DATE
         AND e.event_date <= (CURRENT_DATE + INTERVAL '1 day')
         ${tenantClause}
       ORDER BY e.event_date ASC, e.event_name ASC`,
      params
    );

    return res.rows;
  }
}
