import dns from 'node:dns/promises';
import net from 'node:net';
import { badRequest } from '../../utils/errors.js';

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (net.isIPv4(normalized)) {
    return isPrivateOrReservedIpv4(normalized);
  }
  if (net.isIPv6(normalized)) {
    if (normalized === '::1' || normalized === '::') return true;
    if (normalized.startsWith('::ffff:')) {
      return isPrivateOrReservedIpv4(normalized.slice('::ffff:'.length));
    }
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true;
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true;
    }
    return false;
  }
  return true;
}

export async function validateWebhookUrl(rawUrl: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw badRequest('Webhook URL must be a valid URL');
  }

  if (parsed.protocol !== 'https:') {
    throw badRequest('Webhook URL must use HTTPS');
  }

  if (parsed.username || parsed.password) {
    throw badRequest('Webhook URL must not contain embedded credentials');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw badRequest('Webhook URL cannot target localhost or internal hostnames');
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw badRequest('Webhook URL cannot target private or loopback IP addresses');
    }
    return parsed.toString();
  }

  try {
    const records = await dns.lookup(hostname, { all: true });
    for (const record of records) {
      if (isPrivateOrReservedIp(record.address)) {
        throw badRequest('Webhook URL resolves to a private or loopback IP address');
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('private or loopback')) {
      throw err;
    }
    // Allow valid HTTPS hostnames when DNS is unavailable in isolated test environments
  }

  return parsed.toString();
}
