import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closeRedis } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';
import { OrgRegistrationsService } from '../modules/org-registrations/org-registrations.service.js';
import { loginTestSuperAdmin } from './helpers/superadmin-test-helper.js';

const app = createApp();

describe('Admin Unified Auth, Hidden SuperAdmin Login & Google Org Registration', () => {
  let superAdminToken = '';
  let cleanupSuperAdmin: () => Promise<void> = async () => undefined;
  let tempUserId = '';
  let tempUsername = '';
  let tempPassword = '';
  const createdTenantIds: string[] = [];

  beforeAll(async () => {
    const sa = await loginTestSuperAdmin(app);
    superAdminToken = sa.token;
    cleanupSuperAdmin = sa.cleanup;

    const rootTenantRes = await query<{ id: string }>(
      `SELECT id FROM tenants WHERE slug = 'comsats-welfare' LIMIT 1`
    );
    const rootTenantId = rootTenantRes.rows[0].id;
    tempUsername = `test_sa_lock_${crypto.randomBytes(4).toString('hex')}`;
    tempPassword = crypto.randomBytes(16).toString('base64url');
    const hash = await bcrypt.hash(tempPassword, 10);
    const ins = await query<{ id: string }>(
      `INSERT INTO users (tenant_id, role, name, username, email, password_hash, is_active, profile_completed)
       VALUES ($1, 'SUPER_ADMIN', 'Temp Lockout SA', $2, $3, $4, TRUE, TRUE)
       RETURNING id`,
      [rootTenantId, tempUsername, `${tempUsername}@test.local`, hash]
    );
    tempUserId = ins.rows[0].id;
  });

  afterAll(async () => {
    if (superAdminToken) {
      await request(app)
        .patch('/api/v1/platform/read-only')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ readOnly: false });
    }
    for (const tid of createdTenantIds) {
      await query('DELETE FROM tenants WHERE id = $1', [tid]).catch(() => undefined);
    }
    if (tempUserId) {
      await query('UPDATE audit_logs SET actor_user_id = NULL WHERE actor_user_id = $1', [
        tempUserId,
      ]).catch(() => undefined);
      await query('DELETE FROM refresh_tokens WHERE user_id = $1', [tempUserId]).catch(
        () => undefined
      );
      await query('DELETE FROM users WHERE id = $1', [tempUserId]).catch(() => undefined);
    }
    await cleanupSuperAdmin();
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('returns identical generic error on /api/v1/auth/login (portal=admin) for wrong org, wrong password, SUPER_ADMIN, and VOLUNTEER', async () => {
    const genericMsg = 'Credentials is organization ke liye sahi nahi hain.';

    const wrongOrg = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'alkhidmat-youth')
      .send({ username: 'admin_cui', password: 'AtlasAdmin#2026', portal: 'admin' });
    expect(wrongOrg.status).toBe(401);
    expect(wrongOrg.body.error.message).toBe(genericMsg);

    const wrongPass = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: 'admin_cui', password: 'WrongPassword123', portal: 'admin' });
    expect(wrongPass.status).toBe(401);
    expect(wrongPass.body.error.message).toBe(genericMsg);

    const superAdminBlocked = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: tempUsername, password: tempPassword, portal: 'admin' });
    expect(superAdminBlocked.status).toBe(401);
    expect(superAdminBlocked.body.error.message).toBe(genericMsg);

    const volunteerBlocked = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({
        email: 'ayesha.khan@comsats-welfare.org',
        password: 'AtlasVol#2026',
        portal: 'admin',
      });
    expect(volunteerBlocked.status).toBe(401);
    expect(volunteerBlocked.body.error.message).toBe(genericMsg);
  });

  it('allows SUPER_ADMIN on /api/v1/auth/superadmin/login, rejects other roles, and enforces lockout', async () => {
    const nonSuper = await request(app)
      .post('/api/v1/auth/superadmin/login')
      .send({ username: 'admin_cui', password: 'AtlasAdmin#2026' });
    expect(nonSuper.status).toBe(401);
    expect(nonSuper.body.error.message).toBe('Credentials sahi nahi hain.');

    const okLogin = await request(app)
      .post('/api/v1/auth/superadmin/login')
      .send({ username: tempUsername, password: tempPassword });
    expect(okLogin.status).toBe(200);
    expect(okLogin.body.data.user.role).toBe('SUPER_ADMIN');

    for (let i = 0; i < 5; i += 1) {
      const failRes = await request(app)
        .post('/api/v1/auth/superadmin/login')
        .send({ username: tempUsername, password: 'bad-password' });
      expect(failRes.status).toBe(401);
      expect(failRes.body.error.message).toBe('Credentials sahi nahi hain.');
    }

    const lockedRes = await request(app)
      .post('/api/v1/auth/superadmin/login')
      .send({ username: tempUsername, password: tempPassword });
    expect(lockedRes.status).toBe(429);
    expect(lockedRes.body.error.message).toBe('Credentials sahi nahi hain.');
  });

  it('validates Google org registration draft, blocks volunteer email takeover, and creates PENDING_REVIEW', async () => {
    const suffix = Date.now();
    const orgName = `Google Draft Org ${suffix}`;

    const badDraft = await request(app).post('/api/v1/org-registrations/google-draft').send({
      orgName: 'A',
    });
    expect(badDraft.status).toBe(400);

    const volEmailDraft = await request(app).post('/api/v1/org-registrations/google-draft').send({
      orgName,
      orgType: 'NGO',
      city: 'Islamabad',
      country: 'Pakistan',
      officialEmail: 'ayesha.khan@comsats-welfare.org',
      phone: '+923001112233',
      description: 'Community welfare organization for testing.',
      plannedEventTypes: 'Health camps',
      firstPlannedEvent: 'Health Drive',
      expectedVolunteers: 20,
    });
    expect(volEmailDraft.status).toBe(409);

    const draftRes = await request(app)
      .post('/api/v1/org-registrations/google-draft')
      .send({
        orgName,
        orgType: 'NGO',
        city: 'Islamabad',
        country: 'Pakistan',
        officialEmail: `official-${suffix}@example.org`,
        phone: '+923001112233',
        description: 'Community welfare organization for Google onboarding test.',
        plannedEventTypes: 'Health camps',
        firstPlannedEvent: 'Health Drive',
        expectedVolunteers: 20,
      });
    expect(draftRes.status).toBe(201);
    const draftId = draftRes.body.data.draftId as string;

    const svc = new OrgRegistrationsService();
    const completed = await svc.completeGoogleOrgRegistration({
      draftId,
      googleSub: `google-sub-${suffix}`,
      googleEmail: `admin-${suffix}@example.org`,
      googleName: 'Google Org Admin',
      emailVerified: true,
    });
    createdTenantIds.push(completed.tenantId);
    expect(completed.status).toBe('PENDING_REVIEW');

    // Public tenants list must NOT include PENDING_REVIEW org
    const pubBefore = await request(app).get('/api/v1/tenants');
    expect(pubBefore.status).toBe(200);
    expect(
      (pubBefore.body.data as Array<{ id: string }>).some((t) => t.id === completed.tenantId)
    ).toBe(false);

    // Approve via SuperAdmin -> public tenants cache invalidated and org appears
    const approveRes = await request(app)
      .post(`/api/v1/org-registrations/${completed.requestId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(approveRes.status).toBe(200);

    const pubAfter = await request(app).get('/api/v1/tenants');
    expect(pubAfter.status).toBe(200);
    expect(
      (pubAfter.body.data as Array<{ id: string }>).some((t) => t.id === completed.tenantId)
    ).toBe(true);
  });

  it('blocks org registration draft when Platform Read-Only Mode is ON (503)', async () => {
    await request(app)
      .patch('/api/v1/platform/read-only')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ readOnly: true });

    const res = await request(app).post('/api/v1/org-registrations/google-draft').send({
      orgName: 'Blocked ReadOnly Org',
      orgType: 'NGO',
      city: 'Lahore',
      country: 'Pakistan',
      officialEmail: 'readonly-org@example.org',
      phone: '+923001112233',
      description: 'Should be blocked during read-only maintenance.',
      plannedEventTypes: 'Workshops',
      firstPlannedEvent: 'Workshop 1',
      expectedVolunteers: 10,
    });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('PLATFORM_READ_ONLY');

    await request(app)
      .patch('/api/v1/platform/read-only')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ readOnly: false });
  });
});
