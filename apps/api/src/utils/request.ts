import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { badRequest } from './errors.js';

export function asyncHandler(
  fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown>
): RequestHandler {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

export function paramString(value: string | string[] | undefined, name = 'id'): string {
  if (typeof value === 'string' && value.trim().length > 0) {
    return value.trim();
  }
  throw badRequest(`Invalid or missing route parameter '${name}'`);
}
