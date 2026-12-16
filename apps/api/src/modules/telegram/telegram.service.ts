import crypto from 'node:crypto';
import { loadEnv } from '../../config/env.js';
import { unauthorized } from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
import { TelegramRepository } from './telegram.repository.js';

export interface TelegramWebhookUpdate {
  update_id?: number;
  message?: {
    message_id?: number;
    text?: string;
    chat?: {
      id: number | string;
      type?: string;
    };
  };
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

async function sendTelegramReply(chatId: string, text: string): Promise<void> {
  const env = loadEnv();
  if (!env.TELEGRAM_BOT_TOKEN) {
    return;
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text }),
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));
  } catch (err) {
    logger.warn(
      {
        event: 'TELEGRAM_REPLY_FAILED',
        error: err instanceof Error ? err.message : String(err),
      },
      'Failed to send Telegram reply'
    );
  }
}

export class TelegramService {
  constructor(private readonly repo = new TelegramRepository()) {}

  async getStatus(userId: string, tenantId: string) {
    const env = loadEnv();
    const row = await this.repo.getStatus(userId, tenantId);
    const botUsername = env.TELEGRAM_BOT_USERNAME?.trim() || null;

    return {
      connected: Boolean(row?.telegram_chat_id),
      linkedAt: row?.telegram_linked_at ?? null,
      botConfigured: Boolean(botUsername && env.TELEGRAM_BOT_TOKEN),
      botUsername,
    };
  }

  async createConnectLink(userId: string, tenantId: string) {
    const env = loadEnv();
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await this.repo.createLinkToken(userId, tenantId, tokenHash, expiresAt);

    const botUsername = env.TELEGRAM_BOT_USERNAME?.trim() || 'volunteer_atlas_bot';
    return {
      deepLink: `https://t.me/${botUsername}?start=${rawToken}`,
      expiresAt: expiresAt.toISOString(),
      botConfigured: Boolean(env.TELEGRAM_BOT_USERNAME?.trim() && env.TELEGRAM_BOT_TOKEN),
    };
  }

  async disconnect(userId: string, tenantId: string) {
    await this.repo.disconnect(userId, tenantId);
    return { connected: false };
  }

  async registerWebhook(webhookUrl: string) {
    const env = loadEnv();
    if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET) {
      throw unauthorized('TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET must be configured');
    }

    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/setWebhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: webhookUrl,
        secret_token: env.TELEGRAM_WEBHOOK_SECRET,
        allowed_updates: ['message'],
      }),
    });
    const json = (await res.json()) as { ok: boolean; description?: string };
    return { ok: json.ok, description: json.description ?? null, webhookUrl };
  }

  async handleWebhook(
    secretHeader: string | undefined,
    update: TelegramWebhookUpdate,
    requestId?: string
  ) {
    const env = loadEnv();
    const expectedSecret = env.TELEGRAM_WEBHOOK_SECRET?.trim();
    if (!expectedSecret || !secretHeader || !safeEqual(secretHeader.trim(), expectedSecret)) {
      throw unauthorized('Invalid Telegram webhook secret token');
    }

    const text = update.message?.text?.trim() ?? '';
    const chatId = update.message?.chat?.id;
    if (!chatId) {
      return { ok: true, handled: false };
    }

    const match = /^\/start(?:\s+([A-Za-z0-9_-]+))?/i.exec(text);
    if (!match) {
      return { ok: true, handled: false };
    }

    const rawToken = match[1]?.trim();
    if (!rawToken) {
      await sendTelegramReply(
        String(chatId),
        'Welcome to Volunteer Atlas! Please click "Connect Telegram" inside your Volunteer Dashboard to link your account.'
      );
      return { ok: true, handled: true, linked: false };
    }

    const result = await this.repo.consumeLinkToken(hashToken(rawToken), String(chatId));
    if (!result.ok) {
      logger.warn(
        { event: 'TELEGRAM_LINK_INVALID', requestId: requestId ?? null },
        'Telegram link token invalid, expired, or already used'
      );
      await sendTelegramReply(
        String(chatId),
        'This link token is invalid or expired. Please click "Connect Telegram" again from your Volunteer Dashboard.'
      );
      return { ok: true, handled: true, linked: false };
    }

    logger.info(
      {
        event: 'TELEGRAM_LINKED',
        tenantId: result.tenantId,
        userId: result.userId,
        requestId: requestId ?? null,
      },
      'Volunteer Telegram account linked'
    );

    await sendTelegramReply(
      String(chatId),
      `Assalam o Alaikum ${result.userName}! Your Telegram account is now connected to Volunteer Atlas.`
    );

    return { ok: true, handled: true, linked: true };
  }
}
