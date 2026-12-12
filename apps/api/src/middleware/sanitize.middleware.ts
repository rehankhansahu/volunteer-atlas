import type { NextFunction, Request, Response } from 'express';
import { badRequest } from '../utils/errors.js';

const SKIP_STRING_SANITIZE_KEYS = new Set([
  'password',
  'passwordConfirmation',
  'password_confirmation',
]);

function sanitizeString(value: string): string {
  return value
    .replace(/\0/g, '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/\bon[a-z]+\s*=/gi, '');
}

function sanitizeValue(value: unknown, key?: string): unknown {
  if (typeof value === 'string') {
    if (key && SKIP_STRING_SANITIZE_KEYS.has(key)) {
      return value;
    }
    return sanitizeString(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeValue(item));
  }

  if (value !== null && typeof value === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [entryKey, entryValue] of Object.entries(value as Record<string, unknown>)) {
      if (entryKey.startsWith('$') || entryKey.includes('.')) {
        throw badRequest(`Disallowed key '${entryKey}' in request payload`);
      }
      if (entryKey === '__proto__' || entryKey === 'constructor' || entryKey === 'prototype') {
        throw badRequest(`Disallowed prototype key '${entryKey}' in request payload`);
      }
      clean[entryKey] = sanitizeValue(entryValue, entryKey);
    }
    return clean;
  }

  return value;
}

/**
 * Sanitizes incoming JSON payloads and query params against XSS tags, null bytes,
 * prototype pollution, and NoSQL-style operator keys ($gt, $where, etc.).
 */
export function sanitizeInputs(req: Request, _res: Response, next: NextFunction): void {
  if (req.body && typeof req.body === 'object') {
    req.body = sanitizeValue(req.body);
  }
  if (req.query && typeof req.query === 'object') {
    for (const [qKey, qVal] of Object.entries(req.query)) {
      if (qKey.startsWith('$')) {
        throw badRequest(`Disallowed query parameter '${qKey}'`);
      }
      if (typeof qVal === 'string') {
        req.query[qKey] = sanitizeString(qVal);
      }
    }
  }
  next();
}
