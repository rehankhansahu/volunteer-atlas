import type { NextFunction, Request, Response } from 'express';
import { getPlatformReadOnlyState } from '../modules/platform/platform.service.js';

export const READ_ONLY_EXEMPT_LOGIN_PATHS = [
  '/auth/login',
  '/auth/superadmin/login',
  '/auth/refresh',
  '/auth/logout',
  '/auth/oauth/exchange',
] as const;

export const READ_ONLY_EXEMPT_WRITE_PATHS = [
  ...READ_ONLY_EXEMPT_LOGIN_PATHS,
  '/platform/read-only',
  '/notifications/read-all',
] as const;

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const EXEMPT_WRITE_PATHS = new Set<string>(READ_ONLY_EXEMPT_WRITE_PATHS);
const EXEMPT_WRITE_REGEX = [/^\/notifications\/[^/]+\/read$/];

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
  if (
    EXEMPT_WRITE_PATHS.has(normalizedPath) ||
    EXEMPT_WRITE_REGEX.some((re) => re.test(normalizedPath))
  ) {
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
