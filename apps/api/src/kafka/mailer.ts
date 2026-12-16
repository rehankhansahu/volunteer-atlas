import nodemailer, { type Transporter } from 'nodemailer';
import { loadEnv } from '../config/env.js';
import type { EmailEventPayload } from './topics.js';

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

function buildEmailContent(payload: EmailEventPayload): {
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
  }
}

export async function sendTransactionalEmail(
  payload: EmailEventPayload
): Promise<{ sent: boolean; skippedReason?: string }> {
  const env = loadEnv();
  if (env.NODE_ENV === 'test') {
    return { sent: false, skippedReason: 'test_environment' };
  }

  const mailer = getMailer();
  if (!mailer || !env.EMAIL_FROM) {
    return { sent: false, skippedReason: 'smtp_not_configured' };
  }

  const content = buildEmailContent(payload);
  await mailer.sendMail({
    from: `"Volunteer Atlas" <${env.EMAIL_FROM}>`,
    to: payload.recipientEmail,
    subject: content.subject,
    text: content.text,
    html: content.html,
  });

  return { sent: true };
}
