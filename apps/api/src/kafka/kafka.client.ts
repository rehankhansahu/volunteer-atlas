import { Kafka, logLevel, type SASLOptions } from 'kafkajs';
import { loadEnv } from '../config/env.js';
import { KAFKA_TOPICS } from './topics.js';

let kafkaInstance: Kafka | null = null;
let topicsEnsured = false;

function decodeCaCert(rawCert: string): string {
  const trimmed = rawCert.trim();
  if (trimmed.includes('BEGIN CERTIFICATE')) {
    return trimmed;
  }
  return Buffer.from(trimmed, 'base64').toString('utf8');
}

export function isKafkaConfigured(): boolean {
  const env = loadEnv();
  return Boolean(env.KAFKA_BROKERS && env.KAFKA_BROKERS.trim().length > 0);
}

export function getKafkaClient(): Kafka | null {
  const env = loadEnv();
  if (!env.KAFKA_BROKERS || env.KAFKA_BROKERS.trim().length === 0) {
    return null;
  }

  if (!kafkaInstance) {
    const brokers = env.KAFKA_BROKERS.split(',')
      .map((b) => b.trim())
      .filter(Boolean);

    const ssl = env.KAFKA_CA_CERT
      ? {
          rejectUnauthorized: true,
          ca: [decodeCaCert(env.KAFKA_CA_CERT)],
        }
      : env.KAFKA_USERNAME
        ? { rejectUnauthorized: false }
        : undefined;

    let sasl: SASLOptions | undefined;
    if (env.KAFKA_USERNAME && env.KAFKA_PASSWORD) {
      if (env.KAFKA_SASL_MECHANISM === 'plain') {
        sasl = {
          mechanism: 'plain',
          username: env.KAFKA_USERNAME,
          password: env.KAFKA_PASSWORD,
        };
      } else if (env.KAFKA_SASL_MECHANISM === 'scram-sha-512') {
        sasl = {
          mechanism: 'scram-sha-512',
          username: env.KAFKA_USERNAME,
          password: env.KAFKA_PASSWORD,
        };
      } else {
        sasl = {
          mechanism: 'scram-sha-256',
          username: env.KAFKA_USERNAME,
          password: env.KAFKA_PASSWORD,
        };
      }
    }

    kafkaInstance = new Kafka({
      clientId: 'volunteer-atlas-api',
      brokers,
      ssl,
      sasl,
      connectionTimeout: 4_000,
      requestTimeout: 8_000,
      retry: {
        initialRetryTime: 200,
        maxRetryTime: 1_000,
        retries: 2,
      },
      logLevel: logLevel.ERROR,
    });
  }

  return kafkaInstance;
}

export async function ensureKafkaTopics(): Promise<void> {
  if (topicsEnsured) return;
  const kafka = getKafkaClient();
  if (!kafka) return;

  const admin = kafka.admin();
  try {
    await admin.connect();
    const existing = await admin.listTopics();
    const requiredTopics = Object.values(KAFKA_TOPICS);
    const missing = requiredTopics.filter((t) => !existing.includes(t));

    if (missing.length > 0) {
      await admin.createTopics({
        waitForLeaders: true,
        topics: missing.map((topic) => ({
          topic,
          numPartitions: 3,
        })),
      });
    }
    topicsEnsured = true;
  } finally {
    await admin.disconnect().catch(() => undefined);
  }
}

export function resetKafkaClientForTest(): void {
  kafkaInstance = null;
  topicsEnsured = false;
}

export async function checkKafkaHealth(): Promise<{
  configured: boolean;
  ok: boolean;
  latencyMs: number | null;
}> {
  const kafka = getKafkaClient();
  if (!kafka) {
    return { configured: false, ok: true, latencyMs: null };
  }
  const start = performance.now();
  const admin = kafka.admin();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      (async () => {
        await admin.connect();
        await admin.listTopics();
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Kafka health check timeout')), 2_500);
      }),
    ]);
    return {
      configured: true,
      ok: true,
      latencyMs: Number((performance.now() - start).toFixed(2)),
    };
  } catch {
    return {
      configured: true,
      ok: false,
      latencyMs: Number((performance.now() - start).toFixed(2)),
    };
  } finally {
    if (timer) clearTimeout(timer);
    void admin.disconnect().catch(() => undefined);
  }
}
