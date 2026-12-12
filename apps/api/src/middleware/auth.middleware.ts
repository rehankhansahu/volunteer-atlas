import type { NextFunction, Request, Response } from 'express';
import { unauthorized } from '../utils/errors.js';
import { verifyAccessToken } from '../utils/jwt.js';

export function requireAuth(req: Request, _res: Response, next: NextFunction): void {
  const authHeader = req.header('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw unauthorized('Missing or malformed Authorization header');
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    throw unauthorized('Empty bearer token');
  }

  req.user = verifyAccessToken(token);
  next();
}
