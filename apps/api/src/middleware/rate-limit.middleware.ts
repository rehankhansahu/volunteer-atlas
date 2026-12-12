import type { Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { RedisStore, type RedisReply } from 'rate-limit-redis';
import { getRedisClient } from '../cache/redis.js';
import { loadEnv } from '../config/env.js';

function createLimiter(options: {
  prefix: string;
  windowMs: number;
  max: number;
  message: string;
}): RequestHandler {
  const redis = getRedisClient();

  return rateLimit({
    windowMs: options.windowMs,
    limit: options.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    passOnStoreError: true,
    ...(redis
      ? {
          store: new RedisStore({
            prefix: options.prefix,
            sendCommand: (...args: string[]) =>
              redis.call(args[0], ...args.slice(1)) as Promise<RedisReply>,
          }),
        }
      : {}),
    handler: (req: Request, res: Response) => {
      res.status(429).json({
        error: {
          code: 'TOO_MANY_REQUESTS',
          message: options.message,
          requestId: req.requestId ?? null,
        },
      });
    },
  });
}

export function createAuthRateLimiter(maxRequests?: number): RequestHandler {
  const env = loadEnv();
  const limit = maxRequests ?? (env.NODE_ENV === 'test' ? 1000 : 30);
  return createLimiter({
    prefix: 'va:rl:auth:',
    windowMs: 15 * 60 * 1000,
    max: limit,
    message: 'Too many authentication attempts. Please try again later.',
  });
}

export function createApiRateLimiter(maxRequests?: number): RequestHandler {
  const env = loadEnv();
  const limit = maxRequests ?? (env.NODE_ENV === 'test' ? 2000 : 200);
  return createLimiter({
    prefix: 'va:rl:api:',
    windowMs: 60 * 1000,
    max: limit,
    message: 'Rate limit exceeded. Please slow down your requests.',
  });
}
