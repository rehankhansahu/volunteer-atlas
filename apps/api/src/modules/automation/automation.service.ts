import { insertAuditLogEntry } from '../audit/audit.repository.js';
import { badRequest } from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
import {
  decryptSigningSecret,
  encryptSigningSecret,
  generateSigningSecret,
  signWebhookPayload,
} from './automation.crypto.js';
import { AutomationRepository } from './automation.repository.js';
import { validateWebhookUrl } from './automation.ssrf.js';

export interface AutomationWebhookPayload {
  eventType: 'APPLICATION_APPROVED' | 'APPLICATION_REJECTED' | 'EVENT_REMINDER';
  tenantSlug: string;
  volunteerName: string;
  eventName: string;
  status: 'approved' | 'rejected' | 'reminder';
  eventDate: string;
  telegramChatId: string;
  occurredAt: string;
}

export interface DeliveryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class AutomationService {
  constructor(private readonly repo = new AutomationRepository()) {}

  async getSettingsAndDeliveries(tenantId: string) {
    const [settings, deliveries] = await Promise.all([
      this.repo.getSettings(tenantId),
      this.repo.listDeliveries(tenantId, 20),
    ]);

    return {
      settings: settings
        ? {
            webhookUrl: settings.webhook_url,
            enabled: settings.enabled,
            applicationApproved: settings.application_approved,
            applicationRejected: settings.application_rejected,
            eventReminder: settings.event_reminder,
            hasSigningSecret: Boolean(settings.signing_secret_encrypted),
            signingSecretPrefix: settings.signing_secret_prefix,
            updatedAt: settings.updated_at,
          }
        : {
            webhookUrl: null,
            enabled: false,
            applicationApproved: true,
            applicationRejected: true,
            eventReminder: true,
            hasSigningSecret: false,
            signingSecretPrefix: null,
            updatedAt: null,
          },
      deliveries,
    };
  }

  async updateSettings(
    tenantId: string,
    input: {
      webhookUrl: string | null;
      enabled: boolean;
      applicationApproved: boolean;
      applicationRejected: boolean;
      eventReminder: boolean;
    }
  ) {
    const validatedUrl =
      input.webhookUrl && input.webhookUrl.trim().length > 0
        ? await validateWebhookUrl(input.webhookUrl)
        : null;

    if (input.enabled && !validatedUrl) {
      throw badRequest('A valid HTTPS webhook URL is required when automation is enabled');
    }

    const existing = await this.repo.getSettings(tenantId);
    let generatedSecret: string | null = null;
    let encrypted: string | undefined;
    let prefix: string | undefined;

    if (!existing?.signing_secret_encrypted) {
      generatedSecret = generateSigningSecret();
      encrypted = encryptSigningSecret(generatedSecret);
      prefix = generatedSecret.slice(0, 8);
    }

    const updated = await this.repo.upsertSettings({
      tenantId,
      webhookUrl: validatedUrl,
      enabled: input.enabled,
      applicationApproved: input.applicationApproved,
      applicationRejected: input.applicationRejected,
      eventReminder: input.eventReminder,
      signingSecretEncrypted: encrypted,
      signingSecretPrefix: prefix,
    });

    return {
      settings: {
        webhookUrl: updated.webhook_url,
        enabled: updated.enabled,
        applicationApproved: updated.application_approved,
        applicationRejected: updated.application_rejected,
        eventReminder: updated.event_reminder,
        hasSigningSecret: Boolean(updated.signing_secret_encrypted),
        signingSecretPrefix: updated.signing_secret_prefix,
        updatedAt: updated.updated_at,
      },
      signingSecret: generatedSecret,
    };
  }

  async regenerateSecret(tenantId: string) {
    const secret = generateSigningSecret();
    const updated = await this.repo.updateSecret(
      tenantId,
      encryptSigningSecret(secret),
      secret.slice(0, 8)
    );

    return {
      signingSecret: secret,
      signingSecretPrefix: updated.signing_secret_prefix,
      updatedAt: updated.updated_at,
    };
  }

  async sendTestWebhook(tenantId: string, tenantSlug: string, actorName: string) {
    const settings = await this.repo.getSettings(tenantId);
    if (!settings?.webhook_url || !settings.signing_secret_encrypted) {
      throw badRequest('Save a valid HTTPS webhook URL before sending a test message');
    }

    const payload: AutomationWebhookPayload = {
      eventType: 'APPLICATION_APPROVED',
      tenantSlug,
      volunteerName: actorName,
      eventName: 'Volunteer Atlas Test Event',
      status: 'approved',
      eventDate: new Date().toISOString().slice(0, 10),
      telegramChatId: '0',
      occurredAt: new Date().toISOString(),
    };

    return this.deliverWebhook(tenantId, payload, { maxAttempts: 1 });
  }

  async deliverWebhook(
    tenantId: string,
    payload: AutomationWebhookPayload,
    options: DeliveryOptions = {}
  ): Promise<{
    deliveryId: string;
    status: 'success' | 'failed';
    attempts: number;
    responseCode: number | null;
    lastError: string | null;
  }> {
    const settings = await this.repo.getSettings(tenantId);
    if (!settings?.webhook_url || !settings.signing_secret_encrypted) {
      throw badRequest('Automation webhook is not configured for this tenant');
    }

    const validatedUrl = await validateWebhookUrl(settings.webhook_url);
    const signingSecret = decryptSigningSecret(settings.signing_secret_encrypted);
    const deliveryId = await this.repo.createDelivery(tenantId, payload.eventType);

    const maxAttempts = options.maxAttempts ?? 4;
    const baseDelayMs = options.baseDelayMs ?? 1000;
    const timeoutMs = options.timeoutMs ?? 10000;
    const fetchFn = options.fetchImpl ?? fetch;

    const rawBody = JSON.stringify(payload);
    let attempts = 0;
    let lastError: string | null = null;
    let responseCode: number | null = null;

    while (attempts < maxAttempts) {
      attempts += 1;
      const timestamp = String(Math.floor(Date.now() / 1000));
      const signature = signWebhookPayload(signingSecret, timestamp, rawBody);

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const res = await fetchFn(validatedUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-atlas-signature': signature,
            'x-atlas-timestamp': timestamp,
            'x-atlas-event': payload.eventType,
          },
          body: rawBody,
          signal: controller.signal,
        });
        clearTimeout(timer);
        responseCode = res.status;

        if (res.ok) {
          await this.repo.updateDelivery({
            id: deliveryId,
            tenantId,
            status: 'success',
            attempts,
            responseCode,
            lastError: null,
          });
          logger.info(
            {
              event: 'AUTOMATION_WEBHOOK_DELIVERED',
              tenantId,
              eventType: payload.eventType,
              attempts,
              responseCode,
            },
            'Automation webhook delivered'
          );
          return { deliveryId, status: 'success', attempts, responseCode, lastError: null };
        }

        lastError = `HTTP ${res.status}`;
      } catch (err) {
        clearTimeout(timer);
        lastError = err instanceof Error ? err.message : String(err);
      }

      if (attempts < maxAttempts) {
        await sleep(baseDelayMs * Math.pow(2, attempts - 1));
      }
    }

    await this.repo.updateDelivery({
      id: deliveryId,
      tenantId,
      status: 'failed',
      attempts,
      responseCode,
      lastError,
    });

    await insertAuditLogEntry({
      tenantId,
      actorUserId: null,
      action: 'AUTOMATION_DELIVERY_FAILED',
      entityType: 'automation_delivery',
      entityId: deliveryId,
      metadata: {
        eventType: payload.eventType,
        attempts,
        responseCode,
        lastError,
      },
      timestamp: new Date().toISOString(),
    }).catch(() => undefined);

    logger.error(
      {
        event: 'AUTOMATION_WEBHOOK_FAILED',
        tenantId,
        eventType: payload.eventType,
        attempts,
        responseCode,
        lastError,
      },
      'Automation webhook delivery failed after retries'
    );

    return { deliveryId, status: 'failed', attempts, responseCode, lastError };
  }

  async listReminders(tenantSlug?: string) {
    const rows = await this.repo.listUpcomingReminders(tenantSlug);
    return rows.map((row) => ({
      tenantSlug: row.tenant_slug,
      tenantName: row.tenant_name,
      volunteerName: row.volunteer_name,
      eventName: row.event_name,
      eventDate: row.event_date,
      venue: row.venue,
      telegramChatId: row.telegram_chat_id,
    }));
  }
}
