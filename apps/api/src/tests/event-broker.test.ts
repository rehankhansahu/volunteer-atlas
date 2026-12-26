import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import {
  BROKER_TOPICS,
  KafkaEventBroker,
  RedisStreamsBroker,
  getActiveBrokerDriver,
  resetEventBrokerForTests,
} from '../broker/index.js';
import type { RedisStreamsLike } from '../broker/redis-streams.broker.js';

interface StreamEntry {
  id: string;
  fields: string[];
}

function createInMemoryRedisStreams(): {
  client: RedisStreamsLike;
  streams: Map<string, StreamEntry[]>;
  kv: Map<string, string>;
  acked: Map<string, Set<string>>;
} {
  const streams = new Map<string, StreamEntry[]>();
  const kv = new Map<string, string>();
  const hashes = new Map<string, Map<string, string>>();
  const acked = new Map<string, Set<string>>();
  const delivered = new Map<string, Set<string>>();
  let seq = 0;

  const client: RedisStreamsLike = {
    async ping() {
      return 'PONG';
    },
    async xadd(streamKey, ...args) {
      let idx = 0;
      let maxLen: number | null = null;
      if (args[idx] === 'MAXLEN') {
        idx += 1;
        if (args[idx] === '~') idx += 1;
        maxLen = Number(args[idx]);
        idx += 1;
      }
      if (args[idx] === '*') idx += 1;
      const fields = args.slice(idx).map(String);
      seq += 1;
      const id = `${Date.now()}-${seq}`;
      const list = streams.get(streamKey) ?? [];
      list.push({ id, fields });
      if (maxLen !== null && list.length > maxLen) {
        list.splice(0, list.length - maxLen);
      }
      streams.set(streamKey, list);
      return id;
    },
    async xgroup(...args) {
      const streamKey = String(args[1]);
      if (!streams.has(streamKey)) streams.set(streamKey, []);
      return 'OK';
    },
    async xreadgroup(...args) {
      const groupName = String(args[1]);
      const countIdx = args.indexOf('COUNT');
      const count = countIdx >= 0 ? Number(args[countIdx + 1]) : 10;
      const streamsIdx = args.indexOf('STREAMS');
      const streamKey = String(args[streamsIdx + 1]);
      const cursor = String(args[streamsIdx + 2]);
      const list = streams.get(streamKey) ?? [];
      const ackSet = acked.get(`${streamKey}:${groupName}`) ?? new Set<string>();
      const delSet = delivered.get(`${streamKey}:${groupName}`) ?? new Set<string>();

      const items = list.filter((e) => {
        if (ackSet.has(e.id)) return false;
        if (cursor === '0') return delSet.has(e.id);
        return !delSet.has(e.id);
      });

      const slice = items.slice(0, count);
      for (const e of slice) delSet.add(e.id);
      delivered.set(`${streamKey}:${groupName}`, delSet);

      if (slice.length === 0) return null;
      return [[streamKey, slice.map((e) => [e.id, e.fields])]];
    },
    async xack(streamKey, groupName, ...ids) {
      const key = `${streamKey}:${groupName}`;
      const set = acked.get(key) ?? new Set<string>();
      for (const id of ids) set.add(id);
      acked.set(key, set);
      return ids.length;
    },
    async get(key) {
      return kv.get(key) ?? null;
    },
    async set(key, value) {
      kv.set(key, value);
      return 'OK';
    },
    async hincrby(key, field, inc) {
      const h = hashes.get(key) ?? new Map<string, string>();
      const next = Number(h.get(field) ?? '0') + inc;
      h.set(field, String(next));
      hashes.set(key, h);
      return next;
    },
    async hget(key, field) {
      return hashes.get(key)?.get(field) ?? null;
    },
    async hset(key, field, value) {
      const h = hashes.get(key) ?? new Map<string, string>();
      h.set(field, value);
      hashes.set(key, h);
      return 1;
    },
    async hdel(key, ...fields) {
      const h = hashes.get(key);
      if (!h) return 0;
      let count = 0;
      for (const f of fields) {
        if (h.delete(f)) count += 1;
      }
      return count;
    },
    async expire() {
      return 1;
    },
  };

  return { client, streams, kv, acked };
}

describe('EventBroker abstraction (Redis Streams default + optional Kafka)', () => {
  it('defaults to redis-streams even if KAFKA_BROKERS is set unless BROKER_DRIVER=kafka', () => {
    const prevDriver = process.env.BROKER_DRIVER;
    const prevBrokers = process.env.KAFKA_BROKERS;
    try {
      delete process.env.BROKER_DRIVER;
      process.env.KAFKA_BROKERS = 'kafka.example:9092';
      resetEventBrokerForTests();
      expect(getActiveBrokerDriver()).toBe('redis');

      process.env.BROKER_DRIVER = 'kafka';
      resetEventBrokerForTests();
      expect(getActiveBrokerDriver()).toBe('kafka');

      // Kafka adapter instantiates cleanly
      const kafkaAdapter = new KafkaEventBroker();
      expect(kafkaAdapter.name).toBe('kafka');
    } finally {
      if (prevDriver === undefined) delete process.env.BROKER_DRIVER;
      else process.env.BROKER_DRIVER = prevDriver;
      if (prevBrokers === undefined) delete process.env.KAFKA_BROKERS;
      else process.env.KAFKA_BROKERS = prevBrokers;
      resetEventBrokerForTests();
    }
  });

  it('publishes, consumes, acks, and recovers pending messages after restart', async () => {
    const { client, acked } = createInMemoryRedisStreams();
    const received: Array<{ id: string; payload: { hello: string } }> = [];

    // Publish while no consumer is running (simulating pre-restart durable write)
    const producerBroker = new RedisStreamsBroker({
      getClient: () => client,
      immediateDispatch: false,
    });
    const pub = await producerBroker.publish(
      BROKER_TOPICS.EMAILS,
      'tenant-1',
      { hello: 'world' },
      { messageId: 'msg-restart-1' }
    );
    expect(pub.published).toBe(true);
    expect(pub.messageId).toBe('msg-restart-1');

    // New broker instance after restart picks up pending message on sweepPending()
    const restartedBroker = new RedisStreamsBroker({
      getClient: () => client,
      immediateDispatch: false,
    });
    await restartedBroker.subscribe<{ hello: string }>(
      BROKER_TOPICS.EMAILS,
      'volunteer-atlas-workers',
      async (env) => {
        received.push({ id: env.id, payload: env.payload });
      }
    );
    const count = await restartedBroker.sweepPending();
    expect(count).toBe(1);
    expect(received).toEqual([{ id: 'msg-restart-1', payload: { hello: 'world' } }]);
    expect(acked.get('va:stream:volunteer.emails:volunteer-atlas-workers')?.size).toBe(1);

    const health = await restartedBroker.health();
    expect(health.driver).toBe('redis-streams');
    expect(health.ok).toBe(true);
  });

  it('enforces idempotency so duplicate messageIds are never processed twice', async () => {
    const { client } = createInMemoryRedisStreams();
    const handler = vi.fn(async () => undefined);

    const broker = new RedisStreamsBroker({
      getClient: () => client,
      immediateDispatch: false,
    });
    await broker.subscribe(BROKER_TOPICS.EMAILS, 'volunteer-atlas-workers', handler);

    await broker.publish(
      BROKER_TOPICS.EMAILS,
      'tenant-1',
      { email: 'dup@test.local' },
      { messageId: 'dup-id-1' }
    );
    await broker.publish(
      BROKER_TOPICS.EMAILS,
      'tenant-1',
      { email: 'dup@test.local' },
      { messageId: 'dup-id-1' }
    );

    await broker.sweepPending();
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('retries failed messages with backoff and sends to DLQ after 5 attempts + audit hook', async () => {
    const { client, streams } = createInMemoryRedisStreams();
    const dlqCalls: Array<{ messageId: string; attempts: number; lastError: string }> = [];
    const failingHandler = vi.fn(async () => {
      throw new Error('Synthetic Brevo outage');
    });

    const broker = new RedisStreamsBroker({
      getClient: () => client,
      immediateDispatch: false,
      maxAttempts: 5,
      baseBackoffMs: 1,
      onDeadLetter: async (info) => {
        dlqCalls.push({
          messageId: info.messageId,
          attempts: info.attempts,
          lastError: info.lastError,
        });
      },
    });
    await broker.subscribe(BROKER_TOPICS.EMAILS, 'volunteer-atlas-workers', failingHandler);
    await broker.publish(
      BROKER_TOPICS.EMAILS,
      'tenant-1',
      { test: 'dlq' },
      { messageId: 'dlq-msg-1' }
    );

    for (let i = 0; i < 5; i += 1) {
      await broker.sweepPending({ ignoreBackoff: true });
    }

    expect(failingHandler).toHaveBeenCalledTimes(5);
    expect(dlqCalls).toEqual([
      {
        messageId: 'dlq-msg-1',
        attempts: 5,
        lastError: 'Synthetic Brevo outage',
      },
    ]);
    const dlqEntries = streams.get(broker.dlqKey(BROKER_TOPICS.EMAILS)) ?? [];
    expect(dlqEntries.length).toBe(1);
  });

  it('reports broker=redis-streams on /healthz without Kafka dependency', async () => {
    const app = createApp();
    const res = await request(app).get('/healthz?deep=false');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ready');
    expect(res.body.dependencies.broker.driver).toBe('redis-streams');
    expect(res.body.dependencies.broker.ok).toBe(true);
  });
});
