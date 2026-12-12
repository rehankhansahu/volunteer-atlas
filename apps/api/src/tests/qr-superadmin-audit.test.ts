import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { invalidatePublicTenantsCache } from '../cache/cache-keys.js';
import { closeRedis } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';

const app = createApp();

describe('Phase 13 (QR Verification & Check-In) and Phase 14 (SuperAdmin & Audit Logs)', () => {
  let superAdminToken = '';
  let adminToken = '';
  let volunteerToken = '';
  let tenant2VolunteerToken = '';
  let tenantId = '';
  let approvedEventId = '';
  let certId = '';
  let certCode = '';
  let createdTenantId: string | null = null;

  beforeAll(async () => {
    const superLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: 'superadmin_cui', password: 'AtlasSuper#2026' });
    expect(superLogin.status).toBe(200);
    superAdminToken = superLogin.body.data.accessToken;

    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: 'admin_cui', password: 'AtlasAdmin#2026' });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.data.accessToken;
    tenantId = adminLogin.body.data.tenant.id;

    const volLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ email: 'ayesha.khan@comsats-welfare.org', password: 'AtlasVol#2026' });
    expect(volLogin.status).toBe(200);
    volunteerToken = volLogin.body.data.accessToken;

    const t2Login = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'alkhidmat-youth')
      .send({ email: 'zara.malik@alkhidmat-youth.org', password: 'AtlasVol#2026' });
    expect(t2Login.status).toBe(200);
    tenant2VolunteerToken = t2Login.body.data.accessToken;

    const appRow = await query<{ event_id: string }>(
      `SELECT ea.event_id
       FROM event_applications ea
       JOIN users u ON u.id = ea.volunteer_id
       WHERE ea.tenant_id = $1 AND u.email = 'ayesha.khan@comsats-welfare.org' AND ea.status = 'approved'
       LIMIT 1`,
      [tenantId]
    );
    approvedEventId = appRow.rows[0].event_id;

    const certRow = await query<{ id: string; certificate_code: string }>(
      'SELECT id, certificate_code FROM certificates WHERE tenant_id = $1 LIMIT 1',
      [tenantId]
    );
    if (certRow.rows[0]) {
      certId = certRow.rows[0].id;
      certCode = certRow.rows[0].certificate_code;
    } else {
      const genRes = await request(app)
        .post(`/api/v1/certificates/events/${approvedEventId}/generate`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(genRes.status).toBe(201);
      certId = genRes.body.data.certificates[0].id;
      certCode = genRes.body.data.certificates[0].certificate_code;
    }
  });

  afterAll(async () => {
    if (createdTenantId) {
      await query('DELETE FROM tenants WHERE id = $1', [createdTenantId]);
      await invalidatePublicTenantsCache();
    }
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('publicly verifies a certificate by code without leaking PII and rejects invalid codes', async () => {
    const verifyRes = await request(app).get(`/api/v1/certificates/verify/${certCode}`);
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.valid).toBe(true);
    expect(verifyRes.body.data.certificateCode).toBe(certCode);
    expect(verifyRes.body.data.organizationName).toBe('COMSATS Welfare Society');
    expect(verifyRes.body.data).not.toHaveProperty('volunteerEmail');
    expect(verifyRes.body.data).not.toHaveProperty('volunteer_email');

    const badFormat = await request(app).get('/api/v1/certificates/verify/NOTVALID');
    expect(badFormat.status).toBe(400);

    const unknownRes = await request(app).get('/api/v1/certificates/verify/VA-COM-FFFFFF');
    expect(unknownRes.status).toBe(404);
  });

  it('downloads PDF certificate with embedded verification QR code', async () => {
    const pdfRes = await request(app)
      .get(`/api/v1/certificates/${certId}/download`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(pdfRes.status).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(Buffer.from(pdfRes.body).subarray(0, 4).toString('utf8')).toBe('%PDF');
  });

  it('issues Event QR token, allows approved same-tenant volunteer check-in, and blocks cross-tenant check-in (403)', async () => {
    const qrRes = await request(app)
      .get(`/api/v1/attendance/events/${approvedEventId}/qr`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(qrRes.status).toBe(200);
    expect(qrRes.body.data.qrDataUrl).toMatch(/^data:image\/png;base64,/);
    const qrToken = qrRes.body.data.token as string;

    const checkInRes = await request(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${volunteerToken}`)
      .send({ token: qrToken });
    expect(checkInRes.status).toBe(200);
    expect(checkInRes.body.data.attendanceStatus).toBe('present');

    const crossTenantRes = await request(app)
      .post('/api/v1/attendance/check-in')
      .set('Authorization', `Bearer ${tenant2VolunteerToken}`)
      .send({ token: qrToken });
    expect(crossTenantRes.status).toBe(403);
    expect(crossTenantRes.body.error.code).toBe('CROSS_TENANT_ACCESS_DENIED');
  });

  it('restricts SuperAdmin tenant management endpoints and creates/updates organizations cleanly', async () => {
    const forbiddenRes = await request(app)
      .get('/api/v1/tenants/manage')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(forbiddenRes.status).toBe(403);

    const listRes = await request(app)
      .get('/api/v1/tenants/manage')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.length).toBeGreaterThanOrEqual(2);

    const slug = `test-ngo-${Date.now()}`;
    const createRes = await request(app)
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        name: 'Temporary Test NGO',
        slug,
        tagline: 'Automated Phase 14 verification',
        admin: {
          name: 'Test Org Admin',
          username: `admin_${Date.now()}`,
          email: `admin@${slug}.org`,
          password: 'TestAdmin#2026',
        },
      });
    expect(createRes.status).toBe(201);
    createdTenantId = createRes.body.data.id;

    const patchRes = await request(app)
      .patch(`/api/v1/tenants/${createdTenantId}`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ isActive: false });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.is_active).toBe(false);
  });

  it('returns tenant-scoped security audit logs, supports CSV export, and blocks cross-tenant audit reads', async () => {
    const auditRes = await request(app)
      .get('/api/v1/audit-logs?limit=10')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    expect(Array.isArray(auditRes.body.data)).toBe(true);
    expect(auditRes.body.data.length).toBeGreaterThan(0);

    const crossTenantAudit = await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-tenant-id', 'alkhidmat-youth');
    expect(crossTenantAudit.status).toBe(403);

    const csvRes = await request(app)
      .get('/api/v1/audit-logs/export')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('Timestamp,Action,Entity Type');
  });
});
