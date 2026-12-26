import type { Producer } from 'kafkajs';
import { getActiveBrokerDriver, getEventBroker } from '../broker/index.js';
import { insertAuditLogEntry } from '../modules/audit/audit.repository.js';
import { logger } from '../utils/logger.js';
import { ensureKafkaTopics, getKafkaClient } from './kafka.client.js';
import {
  KAFKA_TOPICS,
  type AuditEventPayload,
  type AutomationEventPayload,
  type CertificateJobPayload,
  type EmailEventPayload,
} from './topics.js';

let producerInstance: Producer | null = null;
let producerConnectPromise: Promise<Producer | null> | null = null;
let kafkaCooldownUntil = 0;
const KAFKA_COOLDOWN_MS = 30_000;

async function getConnectedProducer(): Promise<Producer | null> {
  const kafka = getKafkaClient();
  if (!kafka) return null;

  if (producerInstance) {
    return producerInstance;
  }

  if (Date.now() < kafkaCooldownUntil) {
    return null;
  }

  if (!producerConnectPromise) {
    producerConnectPromise = (async () => {
      try {
        await ensureKafkaTopics();
        const producer = kafka.producer({
          allowAutoTopicCreation: true,
          idempotent: false,
        });
        await producer.connect();
        producerInstance = producer;
        kafkaCooldownUntil = 0;
        return producer;
      } catch (err) {
        kafkaCooldownUntil = Date.now() + KAFKA_COOLDOWN_MS;
        throw err;
      }
    })().finally(() => {
      producerConnectPromise = null;
    });
  }

  return producerConnectPromise;
}

async function publishMessage(
  topic: (typeof KAFKA_TOPICS)[keyof typeof KAFKA_TOPICS],
  key: string,
  payload: unknown
): Promise<boolean> {
  if (getActiveBrokerDriver() === 'redis') {
    const broker = getEventBroker();
    const res = await broker.publish(topic, key, payload);
    return res.published;
  }

  try {
    const producer = await getConnectedProducer();
    if (!producer) return false;

    const result = await producer.send({
      topic,
      messages: [
        {
          key,
          value: JSON.stringify(payload),
        },
      ],
    });

    const first = result[0];
    logger.info(
      {
        event: 'KAFKA_PRODUCE',
        topic,
        partitionKey: key,
        partition: first?.partition ?? null,
        offset: first?.baseOffset ?? null,
      },
      'Kafka event produced'
    );
    return true;
  } catch (err) {
    logger.error(
      {
        event: 'KAFKA_PRODUCE_ERROR',
        topic,
        partitionKey: key,
        error: err instanceof Error ? err.message : String(err),
      },
      'Kafka produce failed'
    );
    return false;
  }
}

export async function publishEmailEvent(payload: EmailEventPayload): Promise<boolean> {
  return publishMessage(KAFKA_TOPICS.EMAILS, payload.tenantId, payload);
}

export async function publishCertificateJob(payload: CertificateJobPayload): Promise<boolean> {
  return publishMessage(KAFKA_TOPICS.CERTIFICATES, payload.tenantId, payload);
}

export async function publishAutomationEvent(payload: AutomationEventPayload): Promise<boolean> {
  return publishMessage(KAFKA_TOPICS.AUTOMATION, payload.tenantId, payload);
}

export async function publishAuditEvent(payload: AuditEventPayload): Promise<boolean> {
  if (process.env.NODE_ENV !== 'test') {
    const sent = await publishMessage(KAFKA_TOPICS.AUDIT, payload.tenantId, payload);
    if (sent) return true;
  }

  try {
    await insertAuditLogEntry(payload);
    return true;
  } catch (err) {
    logger.warn(
      {
        event: 'AUDIT_FALLBACK_INSERT_ERROR',
        tenantId: payload.tenantId,
        action: payload.action,
        error: err instanceof Error ? err.message : String(err),
      },
      'Direct audit log fallback failed'
    );
    return false;
  }
}

export async function disconnectKafkaProducer(): Promise<void> {
  if (producerConnectPromise) {
    await producerConnectPromise.catch(() => undefined);
  }
  if (producerInstance) {
    const p = producerInstance;
    producerInstance = null;
    await p.disconnect().catch(() => undefined);
  }
}
