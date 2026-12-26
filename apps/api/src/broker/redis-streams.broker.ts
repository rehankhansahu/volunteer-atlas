import crypto from 'node:crypto';
import type {
  BrokerEnvelope,
  BrokerHealthStatus,
  BrokerMessageHandler,
  BrokerTopic,
  EventBroker,
} from './broker.types.js';
import { logger } from '../utils/logger.js';

export const DEFAULT_MAX_ATTEMPTS = 5;
export const DEFAULT_STREAM_MAXLEN = 1000;
export const DEFAULT_DLQ_MAXLEN = 500;
export const DEFAULT_SWEEP_INTERVAL_MS = 5 * 60_000;
export const DEFAULT_IDEMPOTENCY_TTL_SEC = 86_400;
export const DEFAULT_BASE_BACKOFF_MS = 1_000;

export interface RedisStreamsLike {
  ping(): Promise<string>;
  xadd(streamKey: string, ...args: (string | number)[]): Promise<string | null>;
  xgroup(...args: (string | number)[]): Promise<unknown>;
  xreadgroup(...args: (string | number)[]): Promise<unknown>;
  xack(streamKey: string, groupName: string, ...ids: string[]): Promise<number>;
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ...args: (string | number)[]): Promise<string | null>;
  hincrby(key: string, field: string, increment: number): Promise<number>;
  hget(key: string, field: string): Promise<string | null>;
  hset(key: string, field: string, value: string): Promise<number>;
  hdel(key: string, ...fields: string[]): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
}

export interface RedisStreamsBrokerOptions {
  getClient: () => RedisStreamsLike | null;
  streamPrefix?: string;
  maxAttempts?: number;
  baseBackoffMs?: number;
  sweepIntervalMs?: number;
  streamMaxLen?: number;
  dlqMaxLen?: number;
  idempotencyTtlSec?: number;
  immediateDispatch?: boolean;
  onDeadLetter?: (info: {
    topic: BrokerTopic;
    messageId: string;
    key: string;
    attempts: number;
    lastError: string;
    payload: unknown;
  }) => Promise<void> | void;
}

interface SubscriptionEntry {
  topic: BrokerTopic;
  groupId: string;
  handler: BrokerMessageHandler<unknown>;
}

function fieldsToObject(fields: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!Array.isArray(fields)) return out;
  for (let i = 0; i < fields.length - 1; i += 2) {
    out[String(fields[i])] = String(fields[i + 1]);
  }
  return out;
}

export class RedisStreamsBroker implements EventBroker {
  readonly name = 'redis-streams' as const;

  private readonly getClient: () => RedisStreamsLike | null;
  private readonly streamPrefix: string;
  private readonly maxAttempts: number;
  private readonly baseBackoffMs: number;
  private readonly sweepIntervalMs: number;
  private readonly streamMaxLen: number;
  private readonly dlqMaxLen: number;
  private readonly idempotencyTtlSec: number;
  private readonly immediateDispatch: boolean;
  private readonly onDeadLetter?: RedisStreamsBrokerOptions['onDeadLetter'];

  private readonly subscriptions = new Map<BrokerTopic, SubscriptionEntry>();
  private readonly ensuredGroups = new Set<string>();
  private readonly pendingTimers = new Set<ReturnType<typeof setTimeout>>();
  private readonly consumerName = `va-api-${process.pid}-${crypto.randomBytes(2).toString('hex')}`;
  private sweepTimer: ReturnType<typeof setInterval> | null = null;
  private started = false;

  constructor(options: RedisStreamsBrokerOptions) {
    this.getClient = options.getClient;
    this.streamPrefix = options.streamPrefix ?? 'va:stream';
    this.maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
    this.baseBackoffMs = options.baseBackoffMs ?? DEFAULT_BASE_BACKOFF_MS;
    this.sweepIntervalMs = options.sweepIntervalMs ?? DEFAULT_SWEEP_INTERVAL_MS;
    this.streamMaxLen = options.streamMaxLen ?? DEFAULT_STREAM_MAXLEN;
    this.dlqMaxLen = options.dlqMaxLen ?? DEFAULT_DLQ_MAXLEN;
    this.idempotencyTtlSec = options.idempotencyTtlSec ?? DEFAULT_IDEMPOTENCY_TTL_SEC;
    this.immediateDispatch = options.immediateDispatch ?? true;
    this.onDeadLetter = options.onDeadLetter;
  }

  streamKey(topic: BrokerTopic): string {
    return `${this.streamPrefix}:${topic}`;
  }

  dlqKey(topic: BrokerTopic): string {
    return `${this.streamPrefix}:${topic}:dlq`;
  }

  doneKey(topic: BrokerTopic, messageId: string): string {
    return `va:broker:done:${topic}:${messageId}`;
  }

  private attemptsKey(topic: BrokerTopic): string {
    return `va:broker:attempts:${topic}`;
  }

  private retryAtKey(topic: BrokerTopic): string {
    return `va:broker:retry_at:${topic}`;
  }

  private async ensureConsumerGroup(
    client: RedisStreamsLike,
    topic: BrokerTopic,
    groupId: string
  ): Promise<void> {
    const cacheKey = `${topic}:${groupId}`;
    if (this.ensuredGroups.has(cacheKey)) return;
    try {
      await client.xgroup('CREATE', this.streamKey(topic), groupId, '0', 'MKSTREAM');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('BUSYGROUP')) {
        throw err;
      }
    }
    this.ensuredGroups.add(cacheKey);
  }

  async publish<T>(
    topic: BrokerTopic,
    key: string,
    payload: T,
    opts?: { messageId?: string }
  ): Promise<{ published: boolean; messageId: string }> {
    const messageId = opts?.messageId ?? crypto.randomUUID();
    const createdAt = new Date().toISOString();
    const client = this.getClient();
    if (!client) {
      return { published: false, messageId };
    }

    const envelope: BrokerEnvelope<T> = {
      id: messageId,
      topic,
      key,
      payload,
      attempts: 0,
      createdAt,
    };

    try {
      const sub = this.subscriptions.get(topic);
      if (sub) {
        await this.ensureConsumerGroup(client, topic, sub.groupId);
      }

      const streamId = await client.xadd(
        this.streamKey(topic),
        'MAXLEN',
        '~',
        this.streamMaxLen,
        '*',
        'id',
        messageId,
        'key',
        key,
        'payload',
        JSON.stringify(payload),
        'createdAt',
        createdAt
      );

      logger.info(
        {
          event: 'REDIS_STREAM_PUBLISH',
          topic,
          messageId,
          streamId,
          partitionKey: key,
        },
        'Event published to Redis Stream'
      );

      // In-process zero-poll trigger: handle right away if a handler is registered
      if (this.immediateDispatch && sub && streamId) {
        const timer = setTimeout(() => {
          this.pendingTimers.delete(timer);
          void this.processMessage(client, sub, streamId, envelope);
        }, 0);
        timer.unref();
        this.pendingTimers.add(timer);
      }

      return { published: true, messageId };
    } catch (err) {
      logger.error(
        {
          event: 'REDIS_STREAM_PUBLISH_ERROR',
          topic,
          messageId,
          error: err instanceof Error ? err.message : String(err),
        },
        'Redis Stream publish failed'
      );
      return { published: false, messageId };
    }
  }

  async subscribe<T = unknown>(
    topic: BrokerTopic,
    groupId: string,
    handler: BrokerMessageHandler<T>
  ): Promise<void> {
    this.subscriptions.set(topic, {
      topic,
      groupId,
      handler: handler as BrokerMessageHandler<unknown>,
    });

    const client = this.getClient();
    if (client) {
      await this.ensureConsumerGroup(client, topic, groupId).catch((err) => {
        logger.warn(
          {
            event: 'REDIS_STREAM_GROUP_WARN',
            topic,
            groupId,
            error: err instanceof Error ? err.message : String(err),
          },
          'Unable to ensure Redis Stream consumer group'
        );
      });
    }
  }

  async processMessage(
    client: RedisStreamsLike,
    sub: SubscriptionEntry,
    streamId: string,
    envelope: BrokerEnvelope<unknown>
  ): Promise<'processed' | 'duplicate' | 'retry_scheduled' | 'dlq'> {
    const dKey = this.doneKey(sub.topic, envelope.id);

    // Idempotency guard: skip duplicate deliveries
    const alreadyDone = await client.get(dKey).catch(() => null);
    if (alreadyDone) {
      await client.xack(this.streamKey(sub.topic), sub.groupId, streamId).catch(() => undefined);
      await this.cleanupMeta(client, sub.topic, envelope.id);
      return 'duplicate';
    }

    const attempts = await client.hincrby(this.attemptsKey(sub.topic), envelope.id, 1);
    await client.expire(this.attemptsKey(sub.topic), this.idempotencyTtlSec).catch(() => undefined);

    try {
      await sub.handler({ ...envelope, attempts });

      await client.set(dKey, '1', 'EX', this.idempotencyTtlSec, 'NX').catch(() => undefined);
      await client.xack(this.streamKey(sub.topic), sub.groupId, streamId).catch(() => undefined);
      await this.cleanupMeta(client, sub.topic, envelope.id);
      return 'processed';
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : String(err);

      if (attempts >= this.maxAttempts) {
        const failedAt = new Date().toISOString();
        await client
          .xadd(
            this.dlqKey(sub.topic),
            'MAXLEN',
            '~',
            this.dlqMaxLen,
            '*',
            'id',
            envelope.id,
            'key',
            envelope.key,
            'payload',
            JSON.stringify(envelope.payload),
            'attempts',
            String(attempts),
            'lastError',
            errorMsg.slice(0, 500),
            'failedAt',
            failedAt
          )
          .catch(() => undefined);
        await client.xack(this.streamKey(sub.topic), sub.groupId, streamId).catch(() => undefined);
        await this.cleanupMeta(client, sub.topic, envelope.id);

        logger.error(
          {
            event: 'REDIS_STREAM_DLQ',
            topic: sub.topic,
            messageId: envelope.id,
            attempts,
            error: errorMsg,
          },
          'Message moved to Dead-Letter Stream after max attempts'
        );

        if (this.onDeadLetter) {
          try {
            await this.onDeadLetter({
              topic: sub.topic,
              messageId: envelope.id,
              key: envelope.key,
              attempts,
              lastError: errorMsg,
              payload: envelope.payload,
            });
          } catch {
            // Do not crash broker if dead-letter audit hook fails
          }
        }
        return 'dlq';
      }

      const delayMs = this.baseBackoffMs * 2 ** (attempts - 1);
      const nextRetryAt = Date.now() + delayMs;
      await client
        .hset(this.retryAtKey(sub.topic), envelope.id, String(nextRetryAt))
        .catch(() => undefined);
      await client
        .expire(this.retryAtKey(sub.topic), this.idempotencyTtlSec)
        .catch(() => undefined);

      logger.warn(
        {
          event: 'REDIS_STREAM_RETRY_SCHEDULED',
          topic: sub.topic,
          messageId: envelope.id,
          attempts,
          nextRetryInMs: delayMs,
          error: errorMsg,
        },
        'Message handler failed; retry scheduled'
      );

      if (this.immediateDispatch) {
        const timer = setTimeout(() => {
          this.pendingTimers.delete(timer);
          void this.processMessage(client, sub, streamId, envelope);
        }, delayMs);
        timer.unref();
        this.pendingTimers.add(timer);
      }

      return 'retry_scheduled';
    }
  }

  private async cleanupMeta(
    client: RedisStreamsLike,
    topic: BrokerTopic,
    messageId: string
  ): Promise<void> {
    await client.hdel(this.attemptsKey(topic), messageId).catch(() => undefined);
    await client.hdel(this.retryAtKey(topic), messageId).catch(() => undefined);
  }

  /**
   * Sweep unread ('>') and pending ('0') messages across all subscribed streams.
   * Called once on startup and at most once every 5 minutes (no tight BLOCK polling).
   */
  async sweepPending(options?: { count?: number; ignoreBackoff?: boolean }): Promise<number> {
    const client = this.getClient();
    if (!client) return 0;

    const count = options?.count ?? 25;
    let processedCount = 0;

    for (const sub of this.subscriptions.values()) {
      await this.ensureConsumerGroup(client, sub.topic, sub.groupId).catch(() => undefined);

      for (const cursor of ['0', '>']) {
        try {
          const raw = await client.xreadgroup(
            'GROUP',
            sub.groupId,
            this.consumerName,
            'COUNT',
            count,
            'STREAMS',
            this.streamKey(sub.topic),
            cursor
          );
          if (!Array.isArray(raw) || raw.length === 0) continue;

          for (const streamEntry of raw) {
            if (!Array.isArray(streamEntry) || streamEntry.length < 2) continue;
            const entries = streamEntry[1];
            if (!Array.isArray(entries)) continue;

            for (const entry of entries) {
              if (!Array.isArray(entry) || entry.length < 2) continue;
              const streamId = String(entry[0]);
              const fields = fieldsToObject(entry[1]);
              if (!fields.id || !fields.payload) {
                await client
                  .xack(this.streamKey(sub.topic), sub.groupId, streamId)
                  .catch(() => undefined);
                continue;
              }

              if (!options?.ignoreBackoff) {
                const retryAtRaw = await client
                  .hget(this.retryAtKey(sub.topic), fields.id)
                  .catch(() => null);
                if (retryAtRaw && Number(retryAtRaw) > Date.now()) {
                  continue;
                }
              }

              let parsedPayload: unknown;
              try {
                parsedPayload = JSON.parse(fields.payload);
              } catch {
                await client
                  .xack(this.streamKey(sub.topic), sub.groupId, streamId)
                  .catch(() => undefined);
                continue;
              }

              const envelope: BrokerEnvelope<unknown> = {
                id: fields.id,
                topic: sub.topic,
                key: fields.key ?? 'default',
                payload: parsedPayload,
                attempts: Number(fields.attempts ?? '0'),
                createdAt: fields.createdAt ?? new Date().toISOString(),
              };

              await this.processMessage(client, sub, streamId, envelope);
              processedCount += 1;
            }
          }
        } catch (err) {
          logger.warn(
            {
              event: 'REDIS_STREAM_SWEEP_WARN',
              topic: sub.topic,
              cursor,
              error: err instanceof Error ? err.message : String(err),
            },
            'Redis Stream sweep warning'
          );
        }
      }
    }

    return processedCount;
  }

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    const client = this.getClient();
    if (!client) {
      logger.warn('Redis Streams broker started without an active Redis client');
      return;
    }

    for (const sub of this.subscriptions.values()) {
      await this.ensureConsumerGroup(client, sub.topic, sub.groupId).catch(() => undefined);
    }

    // One-time startup sweep to recover any pending messages after restart/sleep
    void this.sweepPending().catch(() => undefined);

    // Low-frequency periodic sweep (default every 5 min, zero BLOCK polling)
    this.sweepTimer = setInterval(() => {
      void this.sweepPending().catch(() => undefined);
    }, this.sweepIntervalMs);
    this.sweepTimer.unref();

    logger.info(
      {
        event: 'REDIS_STREAMS_BROKER_STARTED',
        topics: Array.from(this.subscriptions.keys()),
        sweepIntervalMs: this.sweepIntervalMs,
      },
      'Redis Streams broker started'
    );
  }

  async stop(): Promise<void> {
    this.started = false;
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    for (const timer of this.pendingTimers) {
      clearTimeout(timer);
    }
    this.pendingTimers.clear();
  }

  async health(): Promise<BrokerHealthStatus> {
    const client = this.getClient();
    if (!client) {
      return {
        driver: 'redis-streams',
        configured: false,
        ok: false,
        latencyMs: null,
      };
    }

    const start = performance.now();
    try {
      await client.ping();
      return {
        driver: 'redis-streams',
        configured: true,
        ok: true,
        latencyMs: Number((performance.now() - start).toFixed(2)),
      };
    } catch {
      return {
        driver: 'redis-streams',
        configured: true,
        ok: false,
        latencyMs: Number((performance.now() - start).toFixed(2)),
      };
    }
  }
}
