import type { NextFunction, Request, Response } from 'express';
import { getPlatformReadOnlyState } from '../modules/platform/platform.service.js';

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const EXEMPT_WRITE_PATHS = new Set([
  '/auth/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/oauth/exchange',
  '/platform/read-only',
]);

export async function enforcePlatformReadOnly(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (READ_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const normalizedPath = req.path.replace(/\/+$/, '') || '/';
  if (EXEMPT_WRITE_PATHS.has(normalizedPath)) {
    next();
    return;
  }

  const state = await getPlatformReadOnlyState();
  if (!state.readOnly) {
    next();
    return;
  }

  res.status(503).json({
    error: {
      code: 'PLATFORM_READ_ONLY',
      message: 'Platform is currently in Read-Only Mode. Only viewing is allowed.',
      requestId: req.requestId ?? null,
    },
  });
}
