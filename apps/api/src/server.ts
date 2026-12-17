import http from 'node:http';
import { createApp } from './app.js';
import { closeRedis } from './cache/redis.js';
import { closePool } from './config/database.js';
import { loadEnv } from './config/env.js';
import { isKafkaConfigured } from './kafka/kafka.client.js';
import { startKafkaConsumers, stopKafkaConsumers } from './kafka/kafka.consumer.js';
import { disconnectKafkaProducer } from './kafka/kafka.producer.js';
import { OrgRegistrationsService } from './modules/org-registrations/org-registrations.service.js';
import { closeSocketServer, initSocketServer } from './sockets/socket.server.js';
import { logger } from './utils/logger.js';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = createApp();
  const httpServer = http.createServer(app);

  await initSocketServer(httpServer);

  if (isKafkaConfigured() && env.NODE_ENV !== 'test') {
    void startKafkaConsumers().catch((err: unknown) => {
      logger.warn({ err }, 'Kafka consumer startup warning');
    });
  }

  if (env.NODE_ENV !== 'test') {
    void new OrgRegistrationsService().purgeExpiredRejectedRegistrations();
  }

  httpServer.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, 'Volunteer Atlas API + Socket.IO listening');
  });

  const shutdown = async () => {
    logger.info('Shutting down Volunteer Atlas API');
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
