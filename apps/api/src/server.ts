import http from 'node:http';
import { createApp } from './app.js';
import { closeRedis } from './cache/redis.js';
import { closePool } from './config/database.js';
import { loadEnv } from './config/env.js';
import { closeSocketServer, initSocketServer } from './sockets/socket.server.js';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = createApp();
  const httpServer = http.createServer(app);

  await initSocketServer(httpServer);

  httpServer.listen(env.PORT, () => {
    process.stdout.write(`Volunteer Atlas API + Socket.IO listening on port ${env.PORT}\n`);
  });

  const shutdown = async () => {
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
