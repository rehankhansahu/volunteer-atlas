import { getRedisClient } from '../cache/redis.js';
import { loadEnv } from '../config/env.js';
import { isKafkaConfigured } from '../kafka/kafka.client.js';
import { insertAuditLogEntry } from '../modules/audit/audit.repository.js';
import type { EventBroker } from './broker.types.js';
import { KafkaEventBroker } from './kafka.broker.js';
import { RedisStreamsBroker, type RedisStreamsLike } from './redis-streams.broker.js';

let brokerInstance: EventBroker | null = null;

export function getActiveBrokerDriver(): 'redis' | 'kafka' {
  const env = loadEnv();
  if (env.BROKER_DRIVER === 'kafka' && isKafkaConfigured()) {
    return 'kafka';
  }
  return 'redis';
}

export function getEventBroker(): EventBroker {
  if (brokerInstance) return brokerInstance;

  if (getActiveBrokerDriver() === 'kafka') {
    brokerInstance = new KafkaEventBroker();
  } else {
    brokerInstance = new RedisStreamsBroker({
      getClient: () => getRedisClient() as unknown as RedisStreamsLike | null,
      immediateDispatch: process.env.NODE_ENV !== 'test',
      onDeadLetter: async (info) => {
        const tenantId =
          typeof (info.payload as Record<string, unknown> | null)?.tenantId === 'string'
            ? String((info.payload as Record<string, unknown>).tenantId)
            : info.key;
        if (
          /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
            tenantId
          )
        ) {
          await insertAuditLogEntry({
            tenantId,
            actorUserId: null,
            action: 'BROKER_MESSAGE_DLQ',
            entityType: 'broker_message',
            entityId: null,
            metadata: {
              topic: info.topic,
              messageId: info.messageId,
              attempts: info.attempts,
              lastError: info.lastError.slice(0, 200),
            },
            timestamp: new Date().toISOString(),
          });
        }
      },
    });
  }

  return brokerInstance;
}

export function resetEventBrokerForTests(): void {
  brokerInstance = null;
}

export * from './broker.types.js';
export { RedisStreamsBroker } from './redis-streams.broker.js';
export { KafkaEventBroker } from './kafka.broker.js';
