import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import { loadEnv } from './config/env.js';
import { attachRequestId, errorHandler, notFoundHandler } from './middleware/error.middleware.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createTenantsRouter } from './modules/tenants/tenants.routes.js';
import { createUsersRouter } from './modules/users/users.routes.js';

export function createApp(): Express {
  const env = loadEnv();
  const app = express();
  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.set('trust proxy', 1);
  app.use(attachRequestId);
  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    })
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));

  app.get('/healthz', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'volunteer-atlas-api',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/v1', (_req: Request, res: Response) => {
    res.status(200).json({
      name: env.APP_NAME,
      version: '1.0.0',
      docs: '/api/docs',
    });
  });

  app.use('/api/v1/tenants', createTenantsRouter());
  app.use('/api/v1/auth', createAuthRouter());
  app.use('/api/v1/users', createUsersRouter());

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
