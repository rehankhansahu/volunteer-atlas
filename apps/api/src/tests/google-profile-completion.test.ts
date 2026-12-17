import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closeRedis } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { signAccessToken } from '../utils/jwt.js';
import { loginTestSuperAdmin } from './helpers/superadmin-test-helper.js';

const app = createApp();

describe('Google Signup & Profile Completion Guard', () => {
  let tenantId = '';
  const tenantSlug = 'comsats-welfare';
  let adminToken = '';
  let superAdminToken = '';
  let cleanupSuperAdmin: () => Promise<void> = async () => undefined;
  const createdEmails: string[] = [];

  beforeAll(async () => {
    const sa = await loginTestSuperAdmin(app);
    superAdminToken = sa.token;
    cleanupSuperAdmin = sa.cleanup;

    const adm = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', tenantSlug)
      .send({ username: 'admin_cui', password: 'AtlasAdmin#2026' });
    expect(adm.status).toBe(200);
    adminToken = adm.body.data.accessToken;
    tenantId = adm.body.data.tenant.id;
  });

  afterAll(async () => {
    if (superAdminToken) {
      await request(app)
        .patch('/api/v1/platform/read-only')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ readOnly: false });
    }
    for (const email of createdEmails) {
      await query('DELETE FROM users WHERE email = $1 AND tenant_id = $2', [email, tenantId]).catch(
        () => undefined
      );
    }
    await cleanupSuperAdmin();
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('rejects unverified Google email and links verified same-email account without duplicates', async () => {
    const authService = new AuthService();
    await expect(
      authService.findOrCreateGoogleVolunteer({
        tenantId,
        sub: 'google-sub-unverified',
        email: 'ayesha.khan@comsats-welfare.org',
        emailVerified: false,
        name: 'Ayesha Khan',
      })
    ).rejects.toThrow();

    const linkedUser = await authService.findOrCreateGoogleVolunteer({
      tenantId,
      sub: `google-sub-existing-${Date.now()}`,
      email: 'ayesha.khan@comsats-welfare.org',
      emailVerified: true,
      name: 'Ayesha Khan',
    });
    expect(linkedUser.email).toBe('ayesha.khan@comsats-welfare.org');

    const countRes = await query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM users WHERE tenant_id = $1 AND email = $2`,
      [tenantId, 'ayesha.khan@comsats-welfare.org']
    );
    expect(countRes.rows[0].cnt).toBe(1);

    await query('DELETE FROM oauth_accounts WHERE user_id = $1 AND provider_user_id LIKE $2', [
      linkedUser.id,
      'google-sub-existing-%',
    ]);
  });

  it('creates incomplete Google volunteer, enforces 403 PROFILE_INCOMPLETE, completes profile, and respects Read-Only Mode', async () => {
    const authService = new AuthService();
    const email = `google-vol-${Date.now()}@example.org`;
    createdEmails.push(email);

    const newUser = await authService.findOrCreateGoogleVolunteer({
      tenantId,
      sub: `google-sub-${Date.now()}`,
      email,
      emailVerified: true,
      name: 'Google Newcomer',
    });
    expect(newUser.profile_completed).toBe(false);

    const volToken = signAccessToken({
      sub: newUser.id,
      tenantId,
      tenantSlug,
      role: 'VOLUNTEER',
      email,
      name: newUser.name,
    });

    // Allowed endpoints when incomplete: /auth/me
    const meRes = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${volToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.profileCompleted).toBe(false);

    // Blocked endpoints when incomplete: events, dashboard
    const eventsBlocked = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${volToken}`);
    expect(eventsBlocked.status).toBe(403);
    expect(eventsBlocked.body.error.code).toBe('PROFILE_INCOMPLETE');

    const dashBlocked = await request(app)
      .get('/api/v1/dashboard/volunteer')
      .set('Authorization', `Bearer ${volToken}`);
    expect(dashBlocked.status).toBe(403);
    expect(dashBlocked.body.error.code).toBe('PROFILE_INCOMPLETE');

    // Admin cannot call volunteer complete-profile (403)
    const adminBlocked = await request(app)
      .patch('/api/v1/auth/complete-profile')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ fullName: 'Admin User', phone: '+923001234567', department: 'Ops' });
    expect(adminBlocked.status).toBe(403);

    // Validation errors -> 400
    const badRes = await request(app)
      .patch('/api/v1/auth/complete-profile')
      .set('Authorization', `Bearer ${volToken}`)
      .send({ fullName: 'A', phone: 'bad', department: 'X' });
    expect(badRes.status).toBe(400);

    // Read-Only Mode ON -> 503 PLATFORM_READ_ONLY
    await request(app)
      .patch('/api/v1/platform/read-only')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ readOnly: true });

    const roRes = await request(app)
      .patch('/api/v1/auth/complete-profile')
      .set('Authorization', `Bearer ${volToken}`)
      .send({ fullName: 'Google Newcomer', phone: '+923001234567', department: 'CS' });
    expect(roRes.status).toBe(503);
    expect(roRes.body.error.code).toBe('PLATFORM_READ_ONLY');

    await request(app)
      .patch('/api/v1/platform/read-only')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ readOnly: false });

    // Complete profile -> 200 & unlocks endpoints
    const okRes = await request(app)
      .patch('/api/v1/auth/complete-profile')
      .set('Authorization', `Bearer ${volToken}`)
      .send({
        fullName: 'Google Newcomer Updated',
        phone: '+92 300 1234567',
        department: 'Software Engineering',
      });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.user.profileCompleted).toBe(true);

    const eventsAllowed = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${volToken}`);
    expect(eventsAllowed.status).toBe(200);
  });
});
