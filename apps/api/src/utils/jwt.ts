import crypto from 'node:crypto';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { loadEnv } from '../config/env.js';
import type { JwtAccessPayload } from '../domain/types.js';
import { unauthorized } from './errors.js';

function getAccessSecret(): string {
  const env = loadEnv();
  if (!env.JWT_ACCESS_SECRET) {
    throw new Error('JWT_ACCESS_SECRET is required');
  }
  return env.JWT_ACCESS_SECRET;
}

function getRefreshSecret(): string {
  const env = loadEnv();
  if (!env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_REFRESH_SECRET is required');
  }
  return env.JWT_REFRESH_SECRET;
}

export function signAccessToken(payload: JwtAccessPayload): string {
  const env = loadEnv();
  return jwt.sign(payload, getAccessSecret(), {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
    issuer: 'volunteer-atlas',
  });
}

export function verifyAccessToken(token: string): JwtAccessPayload {
  try {
    const decoded = jwt.verify(token, getAccessSecret(), {
      issuer: 'volunteer-atlas',
    });
    if (typeof decoded === 'string' || !decoded.sub || !decoded.tenantId || !decoded.role) {
      throw unauthorized('Invalid access token claims', 'INVALID_TOKEN');
    }
    return decoded as JwtAccessPayload;
  } catch (err) {
    if (err instanceof Error && err.name === 'TokenExpiredError') {
      throw unauthorized('Access token expired', 'TOKEN_EXPIRED');
    }
    throw unauthorized('Invalid access token', 'INVALID_TOKEN');
  }
}

export function generateRawRefreshToken(): string {
  return crypto.randomBytes(48).toString('hex');
}

export function hashToken(rawToken: string): string {
  return crypto.createHmac('sha256', getRefreshSecret()).update(rawToken).digest('hex');
}

export function sanitizeOAuthNextPath(rawNext?: string): string | undefined {
  if (!rawNext || !rawNext.startsWith('/') || rawNext.startsWith('//') || rawNext.includes('\\')) {
    return undefined;
  }
  if (rawNext.startsWith('/volunteer') || rawNext.startsWith('/admin')) {
    return rawNext;
  }
  return undefined;
}

export type OAuthFlowMode = 'volunteer' | 'admin_login' | 'admin_register';

export function signOAuthState(payload: {
  tenantSlug: string;
  nonce: string;
  next?: string;
  mode?: OAuthFlowMode;
  draftId?: string;
}): string {
  const safeNext = sanitizeOAuthNextPath(payload.next);
  const claims: Record<string, string> = {
    tenantSlug: payload.tenantSlug,
    nonce: payload.nonce,
    mode: payload.mode ?? 'volunteer',
  };
  if (safeNext) claims.next = safeNext;
  if (payload.draftId) claims.draftId = payload.draftId;
  return jwt.sign(claims, getAccessSecret(), {
    expiresIn: '10m',
    issuer: 'volunteer-atlas-oauth',
  });
}

export function verifyOAuthState(state: string): {
  tenantSlug: string;
  nonce: string;
  next?: string;
  mode: OAuthFlowMode;
  draftId?: string;
} {
  try {
    const decoded = jwt.verify(state, getAccessSecret(), {
      issuer: 'volunteer-atlas-oauth',
    });
    if (typeof decoded === 'string' || !decoded.tenantSlug || !decoded.nonce) {
      throw unauthorized('Invalid OAuth state', 'INVALID_OAUTH_STATE');
    }
    const rawMode = decoded.mode;
    const mode: OAuthFlowMode =
      rawMode === 'admin_login' || rawMode === 'admin_register' ? rawMode : 'volunteer';
    return {
      tenantSlug: String(decoded.tenantSlug),
      nonce: String(decoded.nonce),
      next: typeof decoded.next === 'string' ? sanitizeOAuthNextPath(decoded.next) : undefined,
      mode,
      draftId: typeof decoded.draftId === 'string' ? decoded.draftId : undefined,
    };
  } catch {
    throw unauthorized('Invalid or expired OAuth state', 'INVALID_OAUTH_STATE');
  }
}

export function signEventCheckInToken(payload: { tenantId: string; eventId: string }): string {
  return jwt.sign({ ...payload, purpose: 'event_checkin' }, getAccessSecret(), {
    expiresIn: '12h',
    issuer: 'volunteer-atlas-checkin',
  });
}

export function verifyEventCheckInToken(token: string): { tenantId: string; eventId: string } {
  try {
    const decoded = jwt.verify(token, getAccessSecret(), {
      issuer: 'volunteer-atlas-checkin',
    });
    if (
      typeof decoded === 'string' ||
      decoded.purpose !== 'event_checkin' ||
      typeof decoded.tenantId !== 'string' ||
      typeof decoded.eventId !== 'string'
    ) {
      throw unauthorized('Invalid event check-in QR token', 'INVALID_CHECKIN_TOKEN');
    }
    return { tenantId: decoded.tenantId, eventId: decoded.eventId };
  } catch (err) {
    if (err instanceof Error && err.name === 'TokenExpiredError') {
      throw unauthorized('Event check-in QR code has expired', 'CHECKIN_TOKEN_EXPIRED');
    }
    throw unauthorized('Invalid or tampered event check-in QR code', 'INVALID_CHECKIN_TOKEN');
  }
}
