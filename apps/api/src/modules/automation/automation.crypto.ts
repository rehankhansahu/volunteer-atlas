import crypto from 'node:crypto';
import { loadEnv } from '../../config/env.js';

function getEncryptionKey(): Buffer {
  const env = loadEnv();
  const seed =
    env.AUTOMATION_ENCRYPTION_KEY?.trim() ||
    env.JWT_ACCESS_SECRET?.trim() ||
    'volunteer-atlas-dev-automation-key';
  return crypto.createHash('sha256').update(seed).digest();
}

export function generateSigningSecret(): string {
  return `vas_${crypto.randomBytes(24).toString('hex')}`;
}

export function encryptSigningSecret(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSigningSecret(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 3) {
    throw new Error('Malformed encrypted signing secret');
  }
  const [ivB64, tagB64, dataB64] = parts;
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function signWebhookPayload(
  secret: string,
  timestampSeconds: string,
  rawBody: string
): string {
  const hmac = crypto
    .createHmac('sha256', secret)
    .update(`${timestampSeconds}.${rawBody}`)
    .digest('hex');
  return `sha256=${hmac}`;
}

export function verifyWebhookSignature(
  secret: string,
  timestampSeconds: string,
  rawBody: string,
  signatureHeader: string,
  maxAgeSeconds = 300
): boolean {
  const ts = Number(timestampSeconds);
  if (!Number.isFinite(ts)) {
    return false;
  }
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - ts) > maxAgeSeconds) {
    return false;
  }

  const expected = signWebhookPayload(secret, timestampSeconds, rawBody);
  const a = Buffer.from(expected);
  const b = Buffer.from(signatureHeader.trim());
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
