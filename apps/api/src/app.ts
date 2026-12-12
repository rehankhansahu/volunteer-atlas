import cors from 'cors';
import express, { type Express, type Request, type Response } from 'express';
import helmet from 'helmet';
import { loadEnv } from './config/env.js';

export function createApp(): Express {
  const env = loadEnv();
  const app = express();
  const allowedOrigins = env.CORS_ORIGINS.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(
    cors({
      origin: allowedOrigins,
      credentials: true,
    })
  );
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

  return app;
}
