import crypto from 'node:crypto';
import { loadEnv } from '../../config/env.js';

export interface InviteTokenPayload {
  kind: 'invite';
  tenantId: string;
  eventId: string;
  volunteerId: string;
  invitationId: string;
  exp: number;
}

export interface UnsubscribeTokenPayload {
  kind: 'unsubscribe';
  tenantId: string;
  volunteerId: string;
  exp: number;
}

type SignedPayload = InviteTokenPayload | UnsubscribeTokenPayload;

function getTokenSecret(): string {
  const env = loadEnv();
  return (
    env.AUTOMATION_ENCRYPTION_KEY?.trim() ||
    env.JWT_ACCESS_SECRET?.trim() ||
    'volunteer-atlas-dev-invite-secret'
  );
}

function sign(payload: SignedPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', getTokenSecret()).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verify<T extends SignedPayload>(token: string, expectedKind: T['kind']): T | null {
  const parts = token.trim().split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getTokenSecret())
    .update(encoded)
    .digest('base64url');

  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as T;
    if (parsed.kind !== expectedKind) return null;
    if (!Number.isFinite(parsed.exp) || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function signInviteToken(input: {
  tenantId: string;
  eventId: string;
  volunteerId: string;
  invitationId: string;
  eventDate: string;
}): string {
  const parsedDate = Date.parse(`${input.eventDate}T23:59:59Z`);
  const minExpiry = Date.now() + 24 * 60 * 60 * 1000;
  const exp = Number.isFinite(parsedDate) && parsedDate > minExpiry ? parsedDate : minExpiry;
  return sign({
    kind: 'invite',
    tenantId: input.tenantId,
    eventId: input.eventId,
    volunteerId: input.volunteerId,
    invitationId: input.invitationId,
    exp,
  });
}

export function verifyInviteToken(token: string): InviteTokenPayload | null {
  return verify<InviteTokenPayload>(token, 'invite');
}

export function signUnsubscribeToken(tenantId: string, volunteerId: string): string {
  return sign({
    kind: 'unsubscribe',
    tenantId,
    volunteerId,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  });
}

export function verifyUnsubscribeToken(token: string): UnsubscribeTokenPayload | null {
  return verify<UnsubscribeTokenPayload>(token, 'unsubscribe');
}
