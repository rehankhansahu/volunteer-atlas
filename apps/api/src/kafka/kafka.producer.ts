import type { Producer } from 'kafkajs';
import { ensureKafkaTopics, getKafkaClient } from './kafka.client.js';
import {
  KAFKA_TOPICS,
  type AuditEventPayload,
  type CertificateJobPayload,
  type EmailEventPayload,
} from './topics.js';

let producerInstance: Producer | null = null;
let producerConnectPromise: Promise<Producer | null> | null = null;

async function getConnectedProducer(): Promise<Producer | null> {
  const kafka = getKafkaClient();
  if (!kafka) return null;

  if (producerInstance) {
    return producerInstance;
  }

  if (!producerConnectPromise) {
    producerConnectPromise = (async () => {
      await ensureKafkaTopics();
      const producer = kafka.producer({
        allowAutoTopicCreation: true,
        idempotent: false,
      });
      await producer.connect();
      producerInstance = producer;
      return producer;
    })().finally(() => {
      producerConnectPromise = null;
    });
  }

  return producerConnectPromise;
}

async function publishMessage(topic: string, key: string, payload: unknown): Promise<boolean> {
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
    process.stdout.write(
      JSON.stringify({
        event: 'KAFKA_PRODUCE',
        topic,
        partitionKey: key,
        partition: first?.partition ?? null,
        offset: first?.baseOffset ?? null,
        timestamp: new Date().toISOString(),
      }) + '\n'
    );
    return true;
  } catch (err) {
    process.stderr.write(
      JSON.stringify({
        event: 'KAFKA_PRODUCE_ERROR',
        topic,
        partitionKey: key,
        error: err instanceof Error ? err.message : String(err),
      }) + '\n'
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

export async function publishAuditEvent(payload: AuditEventPayload): Promise<boolean> {
  return publishMessage(KAFKA_TOPICS.AUDIT, payload.tenantId, payload);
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
