import type { Consumer, EachMessagePayload } from 'kafkajs';
import { query } from '../config/database.js';
import { insertAuditLogEntry } from '../modules/audit/audit.repository.js';
import { AutomationService } from '../modules/automation/automation.service.js';
import { CertificatesRepository } from '../modules/certificates/certificates.repository.js';
import { emitCertificateReady } from '../sockets/socket.emitter.js';
import { generateCertificatePdfBuffer } from '../utils/certificate-pdf.js';
import { logger, maskEmail } from '../utils/logger.js';
import { ensureKafkaTopics, getKafkaClient } from './kafka.client.js';
import { publishEmailEvent } from './kafka.producer.js';
import { sendTransactionalEmail } from './mailer.js';
import {
  KAFKA_TOPICS,
  type AuditEventPayload,
  type AutomationEventPayload,
  type CertificateJobPayload,
  type EmailEventPayload,
} from './topics.js';

let consumerInstance: Consumer | null = null;
const certsRepo = new CertificatesRepository();
const automationService = new AutomationService();

export async function handleEmailMessage(payload: EmailEventPayload): Promise<void> {
  try {
    const res = await sendTransactionalEmail(payload);
    logger.info(
      {
        event: 'KAFKA_EMAIL_PROCESSED',
        type: payload.type,
        tenantId: payload.tenantId,
        recipientMasked: maskEmail(payload.recipientEmail),
        sent: res.sent,
        skippedReason: res.skippedReason ?? null,
      },
      'Kafka email message processed'
    );
  } catch (err) {
    logger.error(
      {
        event: 'KAFKA_EMAIL_ERROR',
        tenantId: payload.tenantId,
        error: err instanceof Error ? err.message : String(err),
      },
      'Kafka email processing failed'
    );
  }
}

export async function handleCertificateMessage(payload: CertificateJobPayload): Promise<void> {
  const cert = await certsRepo.findDetailedByIdInTenant(payload.certificateId, payload.tenantId);
  if (!cert || !cert.volunteer_name || !cert.event_name || !cert.event_date || !cert.venue) {
    return;
  }

  try {
    await generateCertificatePdfBuffer({
      certificateCode: cert.certificate_code,
      organizationName: cert.organization_name ?? 'Volunteer Atlas',
      volunteerName: cert.volunteer_name,
      volunteerDepartment: cert.volunteer_department ?? 'General',
      eventName: cert.event_name,
      eventDate: cert.event_date,
      venue: cert.venue,
      issueDate: cert.issue_date,
    });

    await query(
      `UPDATE certificates
       SET pdf_status = 'generated', pdf_generated_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [cert.id, cert.tenant_id]
    );

    emitCertificateReady({
      tenantId: cert.tenant_id,
      certificateId: cert.id,
      eventId: cert.event_id,
      volunteerId: cert.volunteer_id,
      certificateCode: cert.certificate_code,
      updatedAt: new Date().toISOString(),
    });

    if (cert.volunteer_email) {
      await publishEmailEvent({
        type: 'CERTIFICATE_READY',
        tenantId: cert.tenant_id,
        tenantName: cert.organization_name ?? 'Volunteer Atlas',
        recipientEmail: cert.volunteer_email,
        recipientName: cert.volunteer_name,
        eventName: cert.event_name,
        certificateCode: cert.certificate_code,
        timestamp: new Date().toISOString(),
      });
    }
  } catch {
    await query(
      `UPDATE certificates SET pdf_status = 'failed', updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
      [cert.id, cert.tenant_id]
    );
  }
}

export async function handleAuditMessage(payload: AuditEventPayload): Promise<void> {
  await insertAuditLogEntry(payload);
}

export async function handleAutomationMessage(payload: AutomationEventPayload): Promise<void> {
  try {
    await automationService.deliverWebhook(payload.tenantId, {
      eventType: payload.eventType,
      tenantSlug: payload.tenantSlug,
      volunteerName: payload.volunteerName,
      eventName: payload.eventName,
      status: payload.status,
      eventDate: payload.eventDate,
      telegramChatId: payload.telegramChatId,
      occurredAt: payload.occurredAt,
    });
  } catch (err) {
    logger.error(
      {
        event: 'KAFKA_AUTOMATION_ERROR',
        tenantId: payload.tenantId,
        eventType: payload.eventType,
        error: err instanceof Error ? err.message : String(err),
      },
      'Kafka automation webhook processing failed'
    );
  }
}

async function routeKafkaMessage(msg: EachMessagePayload): Promise<void> {
  const rawValue = msg.message.value?.toString('utf8');
  if (!rawValue) return;

  const key = msg.message.key?.toString('utf8') ?? null;
  logger.info(
    {
      event: 'KAFKA_CONSUME',
      topic: msg.topic,
      partition: msg.partition,
      offset: msg.message.offset,
      partitionKey: key,
    },
    'Kafka message consumed'
  );

  const parsed = JSON.parse(rawValue) as unknown;

  if (msg.topic === KAFKA_TOPICS.EMAILS) {
    await handleEmailMessage(parsed as EmailEventPayload);
  } else if (msg.topic === KAFKA_TOPICS.CERTIFICATES) {
    await handleCertificateMessage(parsed as CertificateJobPayload);
  } else if (msg.topic === KAFKA_TOPICS.AUDIT) {
    await handleAuditMessage(parsed as AuditEventPayload);
  } else if (msg.topic === KAFKA_TOPICS.AUTOMATION) {
    await handleAutomationMessage(parsed as AutomationEventPayload);
  }
}

export async function startKafkaConsumers(
  options: {
    groupId?: string;
    fromBeginning?: boolean;
  } = {}
): Promise<Consumer | null> {
  const kafka = getKafkaClient();
  if (!kafka) return null;

  if (consumerInstance) {
    return consumerInstance;
  }

  await ensureKafkaTopics();
  const consumer = kafka.consumer({
    groupId: options.groupId ?? 'volunteer-atlas-workers',
  });
  await consumer.connect();

  await consumer.subscribe({
    topics: [
      KAFKA_TOPICS.EMAILS,
      KAFKA_TOPICS.CERTIFICATES,
      KAFKA_TOPICS.AUDIT,
      KAFKA_TOPICS.AUTOMATION,
    ],
    fromBeginning: options.fromBeginning ?? false,
  });

  await consumer.run({
    partitionsConsumedConcurrently: 4,
    eachMessage: routeKafkaMessage,
  });

  logger.info(
    {
      event: 'KAFKA_CONSUMER_STARTED',
      topics: [
        KAFKA_TOPICS.EMAILS,
        KAFKA_TOPICS.CERTIFICATES,
        KAFKA_TOPICS.AUDIT,
        KAFKA_TOPICS.AUTOMATION,
      ],
    },
    'Kafka consumer started'
  );

  consumerInstance = consumer;
  return consumer;
}

export async function stopKafkaConsumers(): Promise<void> {
  if (consumerInstance) {
    const c = consumerInstance;
    consumerInstance = null;
    await c.disconnect().catch(() => undefined);
  }
}
