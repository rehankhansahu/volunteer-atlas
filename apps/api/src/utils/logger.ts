import pino from 'pino';
import { loadEnv } from '../config/env.js';

const env = loadEnv();

export function maskEmail(email: string): string {
  const parts = email.split('@');
  if (parts.length !== 2) return '[REDACTED_EMAIL]';
  const [local, domain] = parts;
  const visible = local.length <= 2 ? (local[0] ?? '*') : local.slice(0, 2);
  return `${visible}***@${domain}`;
}

export function maskPhone(phone: string): string {
  if (phone.length <= 4) return '****';
  return `***${phone.slice(-4)}`;
}

export const logger = pino({
  name: 'volunteer-atlas-api',
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  base: {
    service: 'volunteer-atlas-api',
    env: env.NODE_ENV,
  },
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      'password',
      'passwordHash',
      'password_hash',
      'accessToken',
      'refreshToken',
      'rawRefreshToken',
      'token',
      'email',
      'recipientEmail',
      'phone',
      '*.password',
      '*.passwordHash',
      '*.password_hash',
      '*.accessToken',
      '*.refreshToken',
      '*.rawRefreshToken',
      '*.token',
      '*.email',
      '*.recipientEmail',
      '*.phone',
    ],
    censor: '[REDACTED_PII]',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
});
