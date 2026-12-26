import crypto from 'node:crypto';
import { checkKafkaHealth, ensureKafkaTopics, getKafkaClient } from '../kafka/kafka.client.js';
import { startKafkaConsumers, stopKafkaConsumers } from '../kafka/kafka.consumer.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';
import type {
  BrokerHealthStatus,
  BrokerMessageHandler,
  BrokerTopic,
  EventBroker,
} from './broker.types.js';
import type { Producer } from 'kafkajs';

export class KafkaEventBroker implements EventBroker {
  readonly name = 'kafka' as const;
  private producer: Producer | null = null;

  async publish<T>(
    topic: BrokerTopic,
    key: string,
    payload: T,
    opts?: { messageId?: string }
  ): Promise<{ published: boolean; messageId: string }> {
    const messageId = opts?.messageId ?? crypto.randomUUID();
    const kafka = getKafkaClient();
    if (!kafka) return { published: false, messageId };

    try {
      if (!this.producer) {
        await ensureKafkaTopics();
        const p = kafka.producer({ allowAutoTopicCreation: true, idempotent: false });
        await p.connect();
        this.producer = p;
      }
      await this.producer.send({
        topic,
        messages: [{ key, value: JSON.stringify(payload), headers: { messageId } }],
      });
      return { published: true, messageId };
    } catch {
      return { published: false, messageId };
    }
  }

  async subscribe<T = unknown>(
    _topic: BrokerTopic,
    _groupId: string,
    _handler: BrokerMessageHandler<T>
  ): Promise<void> {
    // Kafka consumer routes all 4 topics via startKafkaConsumers()
  }

  async start(): Promise<void> {
    await startKafkaConsumers();
  }

  async stop(): Promise<void> {
    await stopKafkaConsumers();
    if (this.producer) {
      await this.producer.disconnect().catch(() => undefined);
      this.producer = null;
    }
    await disconnectKafkaProducer();
  }

  async health(): Promise<BrokerHealthStatus> {
    const h = await checkKafkaHealth();
    return {
      driver: 'kafka',
      ...h,
    };
  }
}
