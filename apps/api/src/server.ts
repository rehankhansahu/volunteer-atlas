import http from 'node:http';
import { createApp } from './app.js';
import { BROKER_TOPICS, getEventBroker } from './broker/index.js';
import { closeRedis } from './cache/redis.js';
import { closePool } from './config/database.js';
import { loadEnv } from './config/env.js';
import {
  handleAuditMessage,
  handleAutomationMessage,
  handleCertificateMessage,
  handleEmailMessage,
} from './kafka/kafka.consumer.js';
import type {
  AuditEventPayload,
  AutomationEventPayload,
  CertificateJobPayload,
  EmailEventPayload,
} from './kafka/topics.js';
import { OrgRegistrationsService } from './modules/org-registrations/org-registrations.service.js';
import { closeSocketServer, initSocketServer } from './sockets/socket.server.js';
import { logger } from './utils/logger.js';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = createApp();
  const httpServer = http.createServer(app);

  await initSocketServer(httpServer);

  const broker = getEventBroker();
  if (env.NODE_ENV !== 'test') {
    const groupId = 'volunteer-atlas-workers';
    await broker.subscribe<EmailEventPayload>(BROKER_TOPICS.EMAILS, groupId, (envMsg) =>
      handleEmailMessage(envMsg.payload)
    );
    await broker.subscribe<CertificateJobPayload>(BROKER_TOPICS.CERTIFICATES, groupId, (envMsg) =>
      handleCertificateMessage(envMsg.payload)
    );
    await broker.subscribe<AuditEventPayload>(BROKER_TOPICS.AUDIT, groupId, (envMsg) =>
      handleAuditMessage(envMsg.payload)
    );
    await broker.subscribe<AutomationEventPayload>(BROKER_TOPICS.AUTOMATION, groupId, (envMsg) =>
      handleAutomationMessage(envMsg.payload)
    );
    void broker.start().catch((err: unknown) => {
      logger.warn({ err, driver: broker.name }, 'Event broker startup warning');
    });
  }

  if (env.NODE_ENV !== 'test') {
    void new OrgRegistrationsService().purgeExpiredRejectedRegistrations();
  }

  httpServer.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, brokerDriver: broker.name },
      'Volunteer Atlas API + Socket.IO listening'
    );
  });

  const shutdown = async () => {
    logger.info('Shutting down Volunteer Atlas API');
    await broker.stop();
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
