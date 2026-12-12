import http from 'node:http';
import { createApp } from './app.js';
import { closeRedis } from './cache/redis.js';
import { closePool } from './config/database.js';
import { loadEnv } from './config/env.js';
import { isKafkaConfigured } from './kafka/kafka.client.js';
import { startKafkaConsumers, stopKafkaConsumers } from './kafka/kafka.consumer.js';
import { disconnectKafkaProducer } from './kafka/kafka.producer.js';
import { closeSocketServer, initSocketServer } from './sockets/socket.server.js';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = createApp();
  const httpServer = http.createServer(app);

  await initSocketServer(httpServer);

  if (isKafkaConfigured() && env.NODE_ENV !== 'test') {
    void startKafkaConsumers().catch((err: unknown) => {
      process.stderr.write(`Kafka consumer startup warning: ${String(err)}\n`);
    });
  }

  httpServer.listen(env.PORT, () => {
    process.stdout.write(`Volunteer Atlas API + Socket.IO listening on port ${env.PORT}\n`);
  });

  const shutdown = async () => {
    await stopKafkaConsumers();
    await disconnectKafkaProducer();
    await closeSocketServer();
    await closeRedis();
    await closePool();
    httpServer.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void bootstrap();
