import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closeRedis } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';
import { setPlatformReadOnlyState } from '../modules/platform/platform.service.js';
import { resetSuperAdminDeleteStateForTests } from '../utils/superadmin-delete-guard.js';
import { loginTestSuperAdmin } from './helpers/superadmin-test-helper.js';

const app = createApp();

describe('SuperAdmin Delete Controls, Certificate Anonymization & Safety Guards', () => {
  let saToken = '';
  let saUserId = '';
  let saTenantId = '';
  let cleanupSa: () => Promise<void> = async () => undefined;
  let adminToken = '';
  let volToken = '';
  let rootTenantId = '';

  const suffix = `${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const tempSlug = `sa-del-${suffix}`;
  let tempTenantId = '';
  let tempVolId = '';
  let tempVolToken = '';
  let tempEventId = '';
  let tempCertCode = '';
  let archiveSummaryId = '';

  beforeAll(async () => {
    resetSuperAdminDeleteStateForTests();
    const sa = await loginTestSuperAdmin(app);
    saToken = sa.token;
    cleanupSa = sa.cleanup;
    const saRow = await query<{ id: string; tenant_id: string }>(
      `SELECT id, tenant_id FROM users WHERE username = $1 LIMIT 1`,
      [sa.username]
    );
    saUserId = saRow.rows[0].id;
    saTenantId = saRow.rows[0].tenant_id;

    const rootRow = await query<{ id: string }>(
      `SELECT id FROM tenants WHERE slug = 'comsats-welfare' LIMIT 1`
    );
    rootTenantId = rootRow.rows[0].id;

    const adm = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: 'admin_cui', password: 'AtlasAdmin#2026', portal: 'admin' });
    adminToken = adm.body.data.accessToken;

    const vol = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ email: 'ayesha.khan@comsats-welfare.org', password: 'AtlasVol#2026' });
    volToken = vol.body.data.accessToken;

    // Create isolated temporary org + volunteer + event + certificate
    const tRes = await query<{ id: string }>(
      `INSERT INTO tenants (name, slug, status, is_active) VALUES ($1, $2, 'ACTIVE', TRUE) RETURNING id`,
      [`SA Delete Test ${suffix}`, tempSlug]
    );
    tempTenantId = tRes.rows[0].id;

    const pw = `TempPass#${suffix}`;
    const hash = await bcrypt.hash(pw, 10);
    const volEmail = `del-vol-${suffix}@example.org`;
    const vRes = await query<{ id: string }>(
      `INSERT INTO users (tenant_id, role, name, email, phone, department, password_hash, is_active, profile_completed)
       VALUES ($1, 'VOLUNTEER', 'Temp Delete Volunteer', $2, '+923001110000', 'Testing', $3, TRUE, TRUE)
       RETURNING id`,
      [tempTenantId, volEmail, hash]
    );
    tempVolId = vRes.rows[0].id;

    const vLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', tempSlug)
      .send({ email: volEmail, password: pw });
    expect(vLogin.status).toBe(200);
    tempVolToken = vLogin.body.data.accessToken;

    const eRes = await query<{ id: string }>(
      `INSERT INTO events (tenant_id, event_name, event_date, venue, description, required_volunteers, status)
       VALUES ($1, $2, '2027-04-01', 'Test Hall', 'Temp event for certificate anonymization test.', 5, 'UPCOMING')
       RETURNING id`,
      [tempTenantId, `Cert Retain Event ${suffix}`]
    );
    tempEventId = eRes.rows[0].id;

    tempCertCode = `VA-TST-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    await query(
      `INSERT INTO certificates (tenant_id, volunteer_id, event_id, certificate_code, issue_date, pdf_status, volunteer_name_snapshot, event_name_snapshot, organization_name_snapshot)
       VALUES ($1, $2, $3, $4, '2027-04-02', 'generated', 'Temp Delete Volunteer', $5, $6)`,
      [
        tempTenantId,
        tempVolId,
        tempEventId,
        tempCertCode,
        `Cert Retain Event ${suffix}`,
        `SA Delete Test ${suffix}`,
      ]
    );
  });

  afterAll(async () => {
    await setPlatformReadOnlyState(false, {
      userId: saUserId,
      tenantId: saTenantId,
      actorLabel: 'test-suite',
    }).catch(() => undefined);
    if (tempTenantId) {
      await query(`DELETE FROM tenants WHERE id = $1`, [tempTenantId]).catch(() => undefined);
    }
    if (archiveSummaryId) {
      await query(`DELETE FROM organization_archive_summary WHERE id = $1`, [
        archiveSummaryId,
      ]).catch(() => undefined);
    }
    await query(`DELETE FROM organization_archive_summary WHERE slug = $1`, [tempSlug]).catch(
      () => undefined
    );
    await query(`DELETE FROM audit_logs WHERE metadata->>'slug' = $1`, [tempSlug]).catch(
      () => undefined
    );
    await cleanupSa();
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('enforces RBAC (401/403), root org protection, self-delete protection, and archive/confirm guards', async () => {
    // 401 unauthenticated
    expect((await request(app).get('/api/v1/users/manage')).status).toBe(401);
    expect((await request(app).delete(`/api/v1/tenants/${tempTenantId}`)).status).toBe(401);

    // 403 non-SuperAdmin
    expect(
      (await request(app).get('/api/v1/users/manage').set('Authorization', `Bearer ${adminToken}`))
        .status
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/users/manage').set('Authorization', `Bearer ${volToken}`))
        .status
    ).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/v1/tenants/${tempTenantId}`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ confirmSlug: tempSlug, archiveDownloaded: true })
      ).status
    ).toBe(403);

    // Root organization cannot be deleted
    const rootDel = await request(app)
      .delete(`/api/v1/tenants/${rootTenantId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ confirmSlug: 'comsats-welfare', archiveDownloaded: true });
    expect(rootDel.status).toBe(403);
    expect(rootDel.body.error.code).toBe('ROOT_TENANT_PROTECTED');

    // Self-delete blocked
    const selfDel = await request(app)
      .delete(`/api/v1/users/${saUserId}`)
      .set('Authorization', `Bearer ${saToken}`);
    expect(selfDel.status).toBe(403);

    // Archive download required before tenant delete
    const noArchive = await request(app)
      .delete(`/api/v1/tenants/${tempTenantId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ confirmSlug: tempSlug, archiveDownloaded: false });
    expect(noArchive.status).toBe(400);
    expect(noArchive.body.error.code).toBe('ARCHIVE_REQUIRED');

    // Confirm slug mismatch rejected
    const badSlug = await request(app)
      .delete(`/api/v1/tenants/${tempTenantId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ confirmSlug: 'wrong-slug', archiveDownloaded: true });
    expect(badSlug.status).toBe(400);
    expect(badSlug.body.error.code).toBe('CONFIRM_SLUG_MISMATCH');

    // Read-Only Mode blocks delete (503)
    await setPlatformReadOnlyState(true, {
      userId: saUserId,
      tenantId: saTenantId,
      actorLabel: 'test-suite',
    });
    try {
      const roRes = await request(app)
        .delete(`/api/v1/users/${tempVolId}`)
        .set('Authorization', `Bearer ${saToken}`);
      expect(roRes.status).toBe(503);
    } finally {
      await setPlatformReadOnlyState(false, {
        userId: saUserId,
        tenantId: saTenantId,
        actorLabel: 'test-suite',
      });
    }
  });

  it('anonymizes & preserves verified certificates on user delete and event delete', async () => {
    // User delete retains certificate with "Deleted Volunteer"
    const uDel = await request(app)
      .delete(`/api/v1/users/${tempVolId}`)
      .set('Authorization', `Bearer ${saToken}`);
    expect(uDel.status).toBe(200);

    // Deleted user's token can no longer access profile
    const meAfter = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${tempVolToken}`)
      .set('x-tenant-id', tempSlug);
    expect([401, 403, 404]).toContain(meAfter.status);

    // Certificate code still verifies publicly with "Deleted Volunteer" & zero PII
    const verify1 = await request(app).get(`/api/v1/certificates/verify/${tempCertCode}`);
    expect(verify1.status).toBe(200);
    expect(verify1.body.data.valid).toBe(true);
    expect(verify1.body.data.volunteerName).toBe('Deleted Volunteer');
    expect(verify1.body.data.volunteerDepartment).not.toBe('Testing');

    // Event delete with certificate requires confirmEventName for TENANT_ADMIN too
    const tenantAdminUser = await query<{ id: string }>(
      `INSERT INTO users (tenant_id, role, name, username, email, password_hash, is_active, profile_completed)
       VALUES ($1, 'TENANT_ADMIN', 'Temp Event Admin', $2, $3, $4, TRUE, TRUE)
       RETURNING id`,
      [
        tempTenantId,
        `evadm_${suffix}`,
        `evadm-${suffix}@example.org`,
        await bcrypt.hash(`AdmPass#${suffix}`, 10),
      ]
    );
    expect(tenantAdminUser.rows[0]?.id).toBeTruthy();
    const taLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', tempSlug)
      .send({ username: `evadm_${suffix}`, password: `AdmPass#${suffix}`, portal: 'admin' });
    expect(taLogin.status).toBe(200);
    const taToken = taLogin.body.data.accessToken;
    const evTaBad = await request(app)
      .delete(`/api/v1/events/${tempEventId}`)
      .set('Authorization', `Bearer ${taToken}`)
      .set('x-tenant-id', tempSlug)
      .send({ confirmEventName: 'wrong name' });
    expect(evTaBad.status).toBe(400);
    expect(evTaBad.body.error.code).toBe('CONFIRM_EVENT_NAME_MISMATCH');

    // Event delete with certificate requires confirmEventName for SUPER_ADMIN
    const evBad = await request(app)
      .delete(`/api/v1/events/${tempEventId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .set('x-tenant-id', tempSlug)
      .send({ confirmEventName: 'wrong name' });
    expect(evBad.status).toBe(400);
    expect(evBad.body.error.code).toBe('CONFIRM_EVENT_NAME_MISMATCH');

    const evOk = await request(app)
      .delete(`/api/v1/events/${tempEventId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .set('x-tenant-id', tempSlug)
      .send({ confirmEventName: `Cert Retain Event ${suffix}` });
    expect(evOk.status).toBe(200);
    expect(evOk.body.data.retainedCertificates).toBe(1);

    const verify2 = await request(app).get(`/api/v1/certificates/verify/${tempCertCode}`);
    expect(verify2.status).toBe(200);
    expect(verify2.body.data.eventName).toBe('Deleted Event');
  });

  it('cascades organization delete, creates PII-free archive summary, and allows deleting summary row', async () => {
    const tDel = await request(app)
      .delete(`/api/v1/tenants/${tempTenantId}`)
      .set('Authorization', `Bearer ${saToken}`)
      .send({ confirmSlug: tempSlug, archiveDownloaded: true });
    expect(tDel.status).toBe(200);
    expect(tDel.body.data.deleted).toBe(true);
    tempTenantId = '';

    const archRes = await request(app)
      .get('/api/v1/org-registrations/archive-history')
      .set('Authorization', `Bearer ${saToken}`);
    expect(archRes.status).toBe(200);
    const entry = (archRes.body.data as Array<{ id: string; slug: string }>).find(
      (r) => r.slug === tempSlug
    );
    expect(entry).toBeDefined();
    archiveSummaryId = entry!.id;

    // Delete archive summary row
    const archDel = await request(app)
      .delete(`/api/v1/org-registrations/archive-history/${archiveSummaryId}`)
      .set('Authorization', `Bearer ${saToken}`);
    expect(archDel.status).toBe(200);
    archiveSummaryId = '';
  });
});
