import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { getEventBroker } from './broker/index.js';
import { pingRedis } from './cache/redis.js';
import { query } from './config/database.js';
import { loadEnv } from './config/env.js';
import { buildOpenApiSpec } from './docs/openapi.js';
import { attachRequestId, errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { httpLogger } from './middleware/logger.middleware.js';
import { createApiRateLimiter } from './middleware/rate-limit.middleware.js';
import { enforcePlatformReadOnly } from './middleware/read-only.middleware.js';
import { sanitizeInputs } from './middleware/sanitize.middleware.js';
import { createApplicationsRouter } from './modules/applications/applications.routes.js';
import { createAttendanceRouter } from './modules/attendance/attendance.routes.js';
import { createAuditRouter } from './modules/audit/audit.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createAutomationRouter } from './modules/automation/automation.routes.js';
import { createCertificatesRouter } from './modules/certificates/certificates.routes.js';
import { createEventsRouter } from './modules/events/events.routes.js';
import { createInvitationsRouter } from './modules/invitations/invitations.routes.js';
import { createNotificationsRouter } from './modules/notifications/notifications.routes.js';
import { createOrgRegistrationsRouter } from './modules/org-registrations/org-registrations.routes.js';
import { createPlatformRouter } from './modules/platform/platform.routes.js';
import { createProgressRouter } from './modules/progress/progress.routes.js';
import { createRolesRouter } from './modules/roles/roles.routes.js';
import { createTelegramRouter } from './modules/telegram/telegram.routes.js';
import { createTenantsRouter } from './modules/tenants/tenants.routes.js';
import { createDashboardRouter, createUsersRouter } from './modules/users/users.routes.js';
import { createRpcRouter } from './rpc/rpc.router.js';

async function checkPostgresHealth(): Promise<{ ok: boolean; latencyMs: number | null }> {
  const start = performance.now();
  try {
    await query('SELECT 1');
    return { ok: true, latencyMs: Number((performance.now() - start).toFixed(2)) };
  } catch {
    return { ok: false, latencyMs: Number((performance.now() - start).toFixed(2)) };
  }
}

export function createApp(): Express {
  const env = loadEnv();
  const app = express();
  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.set('trust proxy', 1);
  app.use(attachRequestId);
  app.use(httpLogger);
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/docs')) {
      return helmet({ contentSecurityPolicy: false })(req, res, next);
    }
    return helmet()(req, res, next);
  });
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
      exposedHeaders: ['X-Request-Id', 'X-Cache', 'X-Cache-Key', 'X-Cache-Latency-Ms', 'ETag'],
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(sanitizeInputs);

  // Lightweight DB-free, Redis-free keep-alive ping (safe for free external pingers so Neon stays asleep)
  const pingBuckets = new Map<string, { count: number; resetAt: number }>();
  app.get('/ping', (req: Request, res: Response) => {
    const ip = req.ip || 'unknown';
    const now = Date.now();
    const entry = pingBuckets.get(ip);
    if (!entry || entry.resetAt <= now) {
      pingBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    } else if (entry.count >= 60) {
      res.status(429).json({ ok: false, error: 'Too many ping requests' });
      return;
    } else {
      entry.count += 1;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({
      ok: true,
      service: 'volunteer-atlas-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/v1', createApiRateLimiter());

  app.get('/healthz', async (req: Request, res: Response) => {
    const deep = req.query.deep !== 'false';
    const brokerInstance = getEventBroker();
    const [postgres, redis, broker] = await Promise.all([
      checkPostgresHealth(),
      pingRedis(),
      deep
        ? brokerInstance.health()
        : Promise.resolve({
            driver: brokerInstance.name,
            configured: true,
            ok: true,
            latencyMs: null,
          }),
    ]);

    const redisRequired = Boolean(env.REDIS_URL);
    const healthy = postgres.ok && (!redisRequired || redis.ok);
    const statusLabel = !healthy
      ? 'degraded'
      : broker.driver === 'kafka' && broker.configured && !broker.ok
        ? 'ready_kafka_degraded'
        : broker.configured && !broker.ok
          ? 'ready_broker_degraded'
          : 'ready';

    res.status(healthy ? 200 : 503).json({
      status: statusLabel,
      service: 'volunteer-atlas-api',
      requestId: req.requestId ?? null,
      timestamp: new Date().toISOString(),
      dependencies: {
        postgres,
        redis: { configured: redisRequired, ...redis },
        broker,
      },
    });
  });

  app.get('/api/docs.json', (req: Request, res: Response) => {
    const baseUrl = `${req.protocol}://${req.get('host') ?? `localhost:${env.PORT}`}`;
    res.status(200).json(buildOpenApiSpec(baseUrl));
  });

  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(buildOpenApiSpec(), {
      customSiteTitle: 'Volunteer Atlas — Swagger API Docs',
    })
  );

  app.get('/api/v1', (_req: Request, res: Response) => {
    res.status(200).json({
      name: env.APP_NAME,
      version: '1.0.0',
      docs: '/api/docs',
    });
  });

  app.use('/api/v1', enforcePlatformReadOnly);
  app.use('/api/v1/platform', createPlatformRouter());
  app.use('/api/v1/org-registrations', createOrgRegistrationsRouter());
  app.use('/api/v1/invitations', createInvitationsRouter());
  app.use('/api/v1/telegram', createTelegramRouter());
  app.use('/api/v1/automation', createAutomationRouter());
  app.use('/api/v1/tenants', createTenantsRouter());
  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/users', createUsersRouter());
  app.use('/api/v1/dashboard', createDashboardRouter());
  app.use('/api/v1/events', createEventsRouter());
  app.use('/api/v1/applications', createApplicationsRouter());
  app.use('/api/v1/roles', createRolesRouter());
  app.use('/api/v1/attendance', createAttendanceRouter());
  app.use('/api/v1/progress', createProgressRouter());
  app.use('/api/v1/notifications', createNotificationsRouter());
  app.use('/api/v1/certificates', createCertificatesRouter());
  app.use('/api/v1/audit-logs', createAuditRouter());
  app.use('/api/v1/rpc', createRpcRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
