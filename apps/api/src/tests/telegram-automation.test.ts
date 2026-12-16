import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closeRedis } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';
import {
  signWebhookPayload,
  verifyWebhookSignature,
} from '../modules/automation/automation.crypto.js';
import { AutomationService } from '../modules/automation/automation.service.js';
import { validateWebhookUrl } from '../modules/automation/automation.ssrf.js';

const app = createApp();

describe('Telegram Linking & Activepieces Automation', () => {
  let admin1Token = '';
  let admin2Token = '';
  let volunteerToken = '';
  let tenant1Id = '';

  beforeAll(async () => {
    process.env.TELEGRAM_WEBHOOK_SECRET = 'test_tg_webhook_secret_123';
    process.env.TELEGRAM_BOT_USERNAME = 'volunteer_atlas_test_bot';
    process.env.AUTOMATION_SERVICE_TOKEN = 'test_automation_svc_token_123';

    const a1 = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: 'admin_cui', password: 'AtlasAdmin#2026' });
    expect(a1.status).toBe(200);
    admin1Token = a1.body.data.accessToken;
    tenant1Id = a1.body.data.tenant.id;

    const a2 = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'alkhidmat-youth')
      .send({ username: 'admin_ak', password: 'AtlasAdmin#2026' });
    expect(a2.status).toBe(200);
    admin2Token = a2.body.data.accessToken;

    const vol = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ email: 'ayesha.khan@comsats-welfare.org', password: 'AtlasVol#2026' });
    expect(vol.status).toBe(200);
    volunteerToken = vol.body.data.accessToken;
  });

  afterAll(async () => {
    if (volunteerToken) {
      await request(app)
        .delete('/api/v1/telegram/disconnect')
        .set('Authorization', `Bearer ${volunteerToken}`);
    }
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('verifies HMAC-SHA256 signatures and rejects tampered payloads or replayed timestamps', () => {
    const secret = 'vas_test_secret_123';
    const body = JSON.stringify({ eventType: 'APPLICATION_APPROVED', volunteerName: 'Ayesha' });
    const nowTs = String(Math.floor(Date.now() / 1000));
    const sig = signWebhookPayload(secret, nowTs, body);

    expect(verifyWebhookSignature(secret, nowTs, body, sig)).toBe(true);
    expect(verifyWebhookSignature(secret, nowTs, `${body} `, sig)).toBe(false);
    expect(verifyWebhookSignature(secret, nowTs, body, 'sha256=deadbeef')).toBe(false);

    const oldTs = String(Math.floor(Date.now() / 1000) - 600);
    const oldSig = signWebhookPayload(secret, oldTs, body);
    expect(verifyWebhookSignature(secret, oldTs, body, oldSig)).toBe(false);
  });

  it('blocks SSRF URLs (http, localhost, private IPs, metadata IP)', async () => {
    const badUrls = [
      'http://hooks.example.com/test',
      'https://localhost/webhook',
      'https://127.0.0.1/webhook',
      'https://169.254.169.254/latest/meta-data',
      'https://192.168.1.10/webhook',
      'https://10.0.0.1/webhook',
    ];

    for (const url of badUrls) {
      await expect(validateWebhookUrl(url)).rejects.toThrow();
    }

    const ok = await validateWebhookUrl('https://cloud.activepieces.com/api/v1/webhooks/sample');
    expect(ok).toBe('https://cloud.activepieces.com/api/v1/webhooks/sample');
  });

  it('enforces cross-tenant isolation (403) on automation settings', async () => {
    const res = await request(app)
      .get('/api/v1/automation/settings')
      .set('Authorization', `Bearer ${admin2Token}`)
      .set('x-tenant-id', 'comsats-welfare');
    expect(res.status).toBe(403);
  });

  it('rejects Telegram webhook with invalid secret and handles link, reuse, expiry, and disconnect', async () => {
    const badWebhook = await request(app)
      .post('/api/v1/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'wrong_secret')
      .send({ message: { text: '/start abc', chat: { id: 999999 } } });
    expect(badWebhook.status).toBe(401);

    const connectRes = await request(app)
      .post('/api/v1/telegram/connect')
      .set('Authorization', `Bearer ${volunteerToken}`);
    expect(connectRes.status).toBe(201);
    const deepLink: string = connectRes.body.data.deepLink;
    expect(deepLink).toContain('https://t.me/volunteer_atlas_test_bot?start=');

    const token = deepLink.split('?start=')[1];
    const goodWebhook = await request(app)
      .post('/api/v1/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'test_tg_webhook_secret_123')
      .send({ message: { text: `/start ${token}`, chat: { id: 123456789 } } });
    expect(goodWebhook.status).toBe(200);
    expect(goodWebhook.body.linked).toBe(true);

    const statusRes = await request(app)
      .get('/api/v1/telegram/status')
      .set('Authorization', `Bearer ${volunteerToken}`);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.connected).toBe(true);

    // Token reuse must fail
    const reuseRes = await request(app)
      .post('/api/v1/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'test_tg_webhook_secret_123')
      .send({ message: { text: `/start ${token}`, chat: { id: 123456789 } } });
    expect(reuseRes.status).toBe(200);
    expect(reuseRes.body.linked).toBe(false);

    // Expired token must fail
    const connect2 = await request(app)
      .post('/api/v1/telegram/connect')
      .set('Authorization', `Bearer ${volunteerToken}`);
    const expiredToken = String(connect2.body.data.deepLink).split('?start=')[1];
    await query(
      `UPDATE telegram_link_tokens SET expires_at = NOW() - INTERVAL '5 minutes'
       WHERE expires_at > NOW() AND used_at IS NULL`
    );
    const expiredRes = await request(app)
      .post('/api/v1/telegram/webhook')
      .set('x-telegram-bot-api-secret-token', 'test_tg_webhook_secret_123')
      .send({ message: { text: `/start ${expiredToken}`, chat: { id: 123456789 } } });
    expect(expiredRes.status).toBe(200);
    expect(expiredRes.body.linked).toBe(false);

    const disconnectRes = await request(app)
      .delete('/api/v1/telegram/disconnect')
      .set('Authorization', `Bearer ${volunteerToken}`);
    expect(disconnectRes.status).toBe(200);
    expect(disconnectRes.body.data.connected).toBe(false);
  });

  it('protects reminder endpoint with service token (401 without, 200 with valid)', async () => {
    const unauth = await request(app).get('/api/v1/automation/reminders');
    expect(unauth.status).toBe(401);

    const wrong = await request(app)
      .get('/api/v1/automation/reminders')
      .set('x-automation-token', 'wrong_token');
    expect(wrong.status).toBe(401);

    const ok = await request(app)
      .get('/api/v1/automation/reminders')
      .set('x-automation-token', 'test_automation_svc_token_123');
    expect(ok.status).toBe(200);
    expect(Array.isArray(ok.body.data)).toBe(true);
  });

  it('retries failed webhook deliveries and records failure in automation_deliveries', async () => {
    const saveRes = await request(app)
      .put('/api/v1/automation/settings')
      .set('Authorization', `Bearer ${admin1Token}`)
      .send({
        webhookUrl: 'https://cloud.activepieces.com/api/v1/webhooks/test-retry',
        enabled: true,
        applicationApproved: true,
        applicationRejected: true,
        eventReminder: true,
      });
    expect(saveRes.status).toBe(200);

    const svc = new AutomationService();
    let callCount = 0;
    const result = await svc.deliverWebhook(
      tenant1Id,
      {
        eventType: 'APPLICATION_APPROVED',
        tenantSlug: 'comsats-welfare',
        volunteerName: 'Ayesha Khan',
        eventName: 'Test Event',
        status: 'approved',
        eventDate: '2026-12-20',
        telegramChatId: '123456',
        occurredAt: new Date().toISOString(),
      },
      {
        maxAttempts: 3,
        baseDelayMs: 10,
        fetchImpl: async () => {
          callCount += 1;
          return new Response('Upstream error', { status: 500 });
        },
      }
    );

    expect(callCount).toBe(3);
    expect(result.status).toBe('failed');
    expect(result.attempts).toBe(3);
    expect(result.responseCode).toBe(500);

    // Clean up tenant1 automation disabled
    await request(app)
      .put('/api/v1/automation/settings')
      .set('Authorization', `Bearer ${admin1Token}`)
      .send({
        webhookUrl: null,
        enabled: false,
        applicationApproved: true,
        applicationRejected: true,
        eventReminder: true,
      });
  });
});
