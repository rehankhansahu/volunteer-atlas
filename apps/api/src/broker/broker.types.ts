import { KAFKA_TOPICS } from '../kafka/topics.js';

export const BROKER_TOPICS = KAFKA_TOPICS;

export type BrokerTopic = (typeof BROKER_TOPICS)[keyof typeof BROKER_TOPICS];

export type BrokerDriverName = 'redis-streams' | 'kafka';

export interface BrokerEnvelope<T = unknown> {
  id: string;
  topic: BrokerTopic;
  key: string;
  payload: T;
  attempts: number;
  createdAt: string;
}

export type BrokerMessageHandler<T = unknown> = (envelope: BrokerEnvelope<T>) => Promise<void>;

export interface BrokerHealthStatus {
  driver: BrokerDriverName;
  configured: boolean;
  ok: boolean;
  latencyMs: number | null;
}

export interface EventBroker {
  readonly name: BrokerDriverName;
  publish<T>(
    topic: BrokerTopic,
    key: string,
    payload: T,
    opts?: { messageId?: string }
  ): Promise<{ published: boolean; messageId: string }>;
  subscribe<T = unknown>(
    topic: BrokerTopic,
    groupId: string,
    handler: BrokerMessageHandler<T>
  ): Promise<void>;
  start(): Promise<void>;
  stop(): Promise<void>;
  health(): Promise<BrokerHealthStatus>;
}
