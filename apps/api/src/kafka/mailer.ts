import nodemailer, { type Transporter } from 'nodemailer';
import { getRedisClient } from '../cache/redis.js';
import { query } from '../config/database.js';
import { loadEnv } from '../config/env.js';
import { insertAuditLogEntry } from '../modules/audit/audit.repository.js';
import { logger } from '../utils/logger.js';
import type { EmailEventPayload } from './topics.js';

export const GLOBAL_DAILY_EMAIL_CAP = 250;

let transporter: Transporter | null = null;

function getMailer(): Transporter | null {
  const env = loadEnv();
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS || !env.EMAIL_FROM) {
    return null;
  }
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 8000,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }
  return transporter;
}

function getDailyCounterKey(): string {
  const day = new Date().toISOString().slice(0, 10);
  return `email:daily_count:${day}`;
}

export async function tryConsumeDailyEmailQuota(): Promise<{
  allowed: boolean;
  count: number;
}> {
  const redis = getRedisClient();
  if (!redis) {
    return { allowed: true, count: 1 };
  }
  try {
    const key = getDailyCounterKey();
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, 26 * 60 * 60);
    }
    return { allowed: count <= GLOBAL_DAILY_EMAIL_CAP, count };
  } catch {
    return { allowed: true, count: 1 };
  }
}

export async function getDailyEmailUsage(): Promise<{ count: number; cap: number }> {
  const redis = getRedisClient();
  if (!redis) {
    return { count: 0, cap: GLOBAL_DAILY_EMAIL_CAP };
  }
  try {
    const raw = await redis.get(getDailyCounterKey());
    return { count: raw ? Number(raw) || 0 : 0, cap: GLOBAL_DAILY_EMAIL_CAP };
  } catch {
    return { count: 0, cap: GLOBAL_DAILY_EMAIL_CAP };
  }
}

export function buildEmailContent(payload: EmailEventPayload): {
  subject: string;
  text: string;
  html: string;
} {
  switch (payload.type) {
    case 'WELCOME_VOLUNTEER':
      return {
        subject: `Welcome to Volunteer Atlas — ${payload.tenantName}`,
        text: `Hi ${payload.recipientName},\n\nWelcome to Volunteer Atlas (${payload.tenantName})! You can now browse upcoming events, apply to volunteer, and earn verified certificates.\n\n— Volunteer Atlas Team`,
        html: `<p>Hi <strong>${payload.recipientName}</strong>,</p><p>Welcome to <strong>Volunteer Atlas</strong> (${payload.tenantName})! You can now browse events, submit applications, and download participation certificates.</p>`,
      };
    case 'APPLICATION_SUBMITTED':
      return {
        subject: `Application Received — ${payload.eventName ?? 'Volunteer Event'}`,
        text: `Hi ${payload.recipientName},\n\nYour volunteer application for "${payload.eventName}" at ${payload.tenantName} has been received and is pending review.\n\n— Volunteer Atlas`,
        html: `<p>Hi <strong>${payload.recipientName}</strong>,</p><p>Your application for <strong>${payload.eventName}</strong> (${payload.tenantName}) has been received and is pending review.</p>`,
      };
    case 'APPLICATION_APPROVED':
      return {
        subject: `Application Approved — ${payload.eventName ?? 'Volunteer Event'}`,
        text: `Hi ${payload.recipientName},\n\nGreat news! Your application for "${payload.eventName}" (${payload.tenantName}) has been approved.\n\n— Volunteer Atlas`,
        html: `<p>Hi <strong>${payload.recipientName}</strong>,</p><p>Great news! Your application for <strong>${payload.eventName}</strong> (${payload.tenantName}) has been <strong>approved</strong>.</p>`,
      };
    case 'APPLICATION_REJECTED':
      return {
        subject: `Application Update — ${payload.eventName ?? 'Volunteer Event'}`,
        text: `Hi ${payload.recipientName},\n\nYour application for "${payload.eventName}" (${payload.tenantName}) was not approved this time.\n\n— Volunteer Atlas`,
        html: `<p>Hi <strong>${payload.recipientName}</strong>,</p><p>Your application for <strong>${payload.eventName}</strong> (${payload.tenantName}) was not approved this time.</p>`,
      };
    case 'CERTIFICATE_READY':
      return {
        subject: `Certificate Ready (${payload.certificateCode ?? ''}) — ${payload.eventName ?? 'Volunteer Atlas'}`,
        text: `Hi ${payload.recipientName},\n\nYour Volunteer Atlas participation certificate (${payload.certificateCode}) for "${payload.eventName}" (${payload.tenantName}) is now ready to download.\n\n— Volunteer Atlas`,
        html: `<p>Hi <strong>${payload.recipientName}</strong>,</p><p>Your <strong>Volunteer Atlas</strong> participation certificate (<code>${payload.certificateCode}</code>) for <strong>${payload.eventName}</strong> (${payload.tenantName}) is ready to download from your portal.</p>`,
      };
    case 'ORG_VERIFY_EMAIL': {
      const adminLoginUrl = payload.loginUrl ?? '';
      return {
        subject: `Verify your organization email — Volunteer Atlas`,
        text: `Hi ${payload.recipientName},\n\nPlease verify your email to submit "${payload.tenantName}" for SuperAdmin review:\n${payload.verifyUrl}\n\nThis link expires in 24 hours.${adminLoginUrl ? `\n\nSign in as organization admin: ${adminLoginUrl}` : ''}\n\n— Volunteer Atlas`,
        html: `<p>Hi <strong>${payload.recipientName}</strong>,</p><p>Please verify your email to submit <strong>${payload.tenantName}</strong> for SuperAdmin review:</p><p><a href="${payload.verifyUrl}" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Verify Organization Email</a></p><p>This link expires in 24 hours.</p>${adminLoginUrl ? `<p style="font-size:13px;color:#475569;">Sign in as organization admin: <a href="${adminLoginUrl}">${adminLoginUrl}</a></p>` : ''}`,
      };
    }
    case 'ORG_NEW_REQUEST_SUPERADMIN':
      return {
        subject: `New Organization Registration Pending Review — ${payload.tenantName}`,
        text: `A new organization "${payload.tenantName}" verified their email and is awaiting SuperAdmin review.\nApplicant: ${payload.applicantName ?? ''} (${payload.applicantEmail ?? ''})\n\nReview in Volunteer Atlas SuperAdmin Console.`,
        html: `<p>A new organization <strong>${payload.tenantName}</strong> has verified its email and is awaiting SuperAdmin review.</p><p><strong>Applicant:</strong> ${payload.applicantName ?? ''} (${payload.applicantEmail ?? ''})</p>`,
      };
    case 'ORG_APPROVED':
      return {
        subject: `Organization Approved — ${payload.tenantName} | Volunteer Atlas`,
        text: `Assalam o Alaikum ${payload.recipientName},\n\nYour organization "${payload.tenantName}" has been approved on Volunteer Atlas! You can now sign in and manage your events and volunteers:\n${payload.loginUrl ?? ''}\n\n— Volunteer Atlas`,
        html: `<p>Assalam o Alaikum <strong>${payload.recipientName}</strong>,</p><p>Your organization <strong>${payload.tenantName}</strong> has been <strong>approved</strong> on Volunteer Atlas! You can now sign in and manage your events and volunteers.</p><p><a href="${payload.loginUrl ?? ''}" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Sign in as organization admin</a></p>`,
      };
    case 'ORG_REJECTED': {
      const adminLoginUrl = payload.loginUrl ?? '';
      return {
        subject: `Organization Registration Update — ${payload.tenantName} | Volunteer Atlas`,
        text: `Assalam o Alaikum ${payload.recipientName},\n\nYour registration request for "${payload.tenantName}" was rejected.\nReason: ${payload.reason ?? 'Not specified'}\n\nPlease sign in as organization admin to acknowledge this notice${adminLoginUrl ? `:\n${adminLoginUrl}` : '.'}\n\n— Volunteer Atlas`,
        html: `<p>Assalam o Alaikum <strong>${payload.recipientName}</strong>,</p><p>Your registration request for <strong>${payload.tenantName}</strong> was <strong>rejected</strong>.</p><p><strong>Reason:</strong> ${payload.reason ?? 'Not specified'}</p><p>Please sign in to acknowledge this notice.</p>${adminLoginUrl ? `<p><a href="${adminLoginUrl}" style="display:inline-block;padding:10px 18px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Sign in as organization admin</a></p>` : ''}`,
      };
    }
    case 'EVENT_INVITATION': {
      const count = payload.count ?? 1;
      const lastEvent = payload.lastEvent ?? 'a recent event';
      const bodyText = `Assalam o Alaikum ${payload.recipientName}, aap pehle ${payload.tenantName} ke saath ${count} event(s) mein volunteer rah chuke hain (aakhri: ${lastEvent}). ${payload.tenantName} ne naya event ${payload.eventName ?? ''} ${payload.eventDate ?? ''} ko ${payload.venue ?? ''} par rakha hai. Kya aap hissa lena chahte hain?`;
      return {
        subject: `Invitation: ${payload.eventName ?? 'New Event'} — ${payload.tenantName} | Volunteer Atlas`,
        text: `${bodyText}\n\nRequest to Join: ${payload.inviteUrl ?? ''}\nUnsubscribe from event invitations: ${payload.unsubscribeUrl ?? ''}\n\n— Volunteer Atlas`,
        html: `<div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:20px;border:1px solid #e2e8f0;border-radius:12px;">
          <h2 style="margin:0 0 8px;color:#0f172a;">Volunteer Atlas</h2>
          <p style="color:#334155;line-height:1.6;">${bodyText}</p>
          <p style="margin:20px 0;"><a href="${payload.inviteUrl ?? ''}" style="display:inline-block;padding:11px 20px;background:#0f172a;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Request to Join</a></p>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
          <p style="font-size:12px;color:#64748b;">Don&apos;t want event invitation emails? <a href="${payload.unsubscribeUrl ?? ''}" style="color:#6366f1;">Unsubscribe</a></p>
        </div>`,
      };
    }
  }
}

async function sendViaBrevoHttp(
  apiKey: string,
  fromEmail: string,
  toEmail: string,
  toName: string,
  subject: string,
  textContent: string,
  htmlContent: string
): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: {
        'api-key': apiKey,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'Volunteer Atlas', email: fromEmail },
        to: [{ email: toEmail, name: toName }],
        subject,
        textContent,
        htmlContent,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(`Brevo API HTTP ${res.status}: ${errText.slice(0, 200)}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function sendTransactionalEmail(
  payload: EmailEventPayload
): Promise<{ sent: boolean; skippedReason?: string }> {
  const env = loadEnv();
  if (env.NODE_ENV === 'test') {
    return { sent: false, skippedReason: 'test_environment' };
  }

  if (!env.EMAIL_FROM) {
    return { sent: false, skippedReason: 'email_from_not_configured' };
  }

  const brevoKey = env.BREVO_API_KEY?.trim();
  const mailer = brevoKey ? null : getMailer();
  if (!brevoKey && !mailer) {
    return { sent: false, skippedReason: 'email_provider_not_configured' };
  }

  const quota = await tryConsumeDailyEmailQuota();
  if (!quota.allowed) {
    logger.warn(
      { event: 'DAILY_EMAIL_CAP_REACHED', type: payload.type, count: quota.count },
      'Daily Brevo email cap reached; leaving email queued'
    );
    return { sent: false, skippedReason: 'daily_cap_reached' };
  }

  const content = buildEmailContent(payload);
  const maxAttempts = payload.type === 'EVENT_INVITATION' ? 3 : 1;
  let lastErr: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      if (brevoKey) {
        await sendViaBrevoHttp(
          brevoKey,
          env.EMAIL_FROM,
          payload.recipientEmail,
          payload.recipientName,
          content.subject,
          content.text,
          content.html
        );
      } else if (mailer) {
        await mailer.sendMail({
          from: `"Volunteer Atlas" <${env.EMAIL_FROM}>`,
          to: payload.recipientEmail,
          subject: content.subject,
          text: content.text,
          html: content.html,
        });
      }

      if (payload.type === 'EVENT_INVITATION' && payload.invitationId) {
        await query(
          `UPDATE event_invitations
           SET status = 'SENT', sent_at = NOW(), updated_at = NOW()
           WHERE id = $1 AND tenant_id = $2`,
          [payload.invitationId, payload.tenantId]
        ).catch(() => undefined);
      }

      return { sent: true };
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await sleep(500 * Math.pow(2, attempt - 1));
      }
    }
  }

  if (payload.type === 'EVENT_INVITATION' && payload.invitationId) {
    await query(
      `UPDATE event_invitations
       SET status = 'FAILED', updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [payload.invitationId, payload.tenantId]
    ).catch(() => undefined);

    await insertAuditLogEntry({
      tenantId: payload.tenantId,
      actorUserId: null,
      action: 'EVENT_INVITATION_FAILED',
      entityType: 'event_invitation',
      entityId: payload.invitationId,
      metadata: {
        eventId: payload.eventId ?? null,
        error: lastErr instanceof Error ? lastErr.message.slice(0, 200) : String(lastErr),
      },
      timestamp: new Date().toISOString(),
    }).catch(() => undefined);
  }

  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}
