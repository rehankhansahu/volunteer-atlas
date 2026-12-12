import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export interface HttpCacheOptions {
  maxAgeSeconds: number;
  staleWhileRevalidateSeconds?: number;
  isPublic?: boolean;
}

/**
 * Adds Cache-Control and strong/weak ETag headers on cacheable GET responses,
 * returning 304 Not Modified when the client's If-None-Match matches.
 */
export function httpCache(options: HttpCacheOptions) {
  const visibility = options.isPublic ? 'public' : 'private';
  const swr =
    options.staleWhileRevalidateSeconds !== undefined
      ? `, stale-while-revalidate=${options.staleWhileRevalidateSeconds}`
      : '';
  const cacheControl = `${visibility}, max-age=${options.maxAgeSeconds}${swr}`;

  return (req: Request, res: Response, next: NextFunction): void => {
    if (req.method !== 'GET') {
      next();
      return;
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300) {
        const serialized = JSON.stringify(body);
        const etag = `W/"${crypto.createHash('sha1').update(serialized).digest('hex').slice(0, 20)}"`;

        res.setHeader('Cache-Control', cacheControl);
        res.setHeader('ETag', etag);
        res.setHeader('Vary', options.isPublic ? 'x-tenant-id' : 'Authorization, x-tenant-id');

        const ifNoneMatch = req.header('if-none-match');
        if (ifNoneMatch && ifNoneMatch === etag) {
          res.status(304);
          return res.end();
        }
      }
      return originalJson(body);
    }) as Response['json'];

    next();
  };
}
