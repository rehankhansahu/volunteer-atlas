import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closeRedis } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';
import {
  acquireExportLockForTest,
  parseExportSections,
  releaseExportLockForTest,
  resetExportStateForTests,
  sanitizeExportValue,
  sanitizePhoneValue,
  TenantsExportService,
} from '../modules/tenants/tenants-export.service.js';
import { OrgRegistrationsService } from '../modules/org-registrations/org-registrations.service.js';
import { loginTestSuperAdmin } from './helpers/superadmin-test-helper.js';

const app = createApp();

describe('SuperAdmin Organization Data Export (TXT) & Archive Summary', () => {
  let superAdminToken = '';
  let superAdminUserId = '';
  let cleanupSuperAdmin: () => Promise<void> = async () => undefined;
  let adminToken = '';
  let volToken = '';
  let tenant1Id = '';
  let tenant2Id = '';
  let createdTenantId: string | null = null;
  let specialUserId: string | null = null;
  let secretAuditId: string | null = null;

  beforeAll(async () => {
    const sa = await loginTestSuperAdmin(app);
    superAdminToken = sa.token;
    cleanupSuperAdmin = sa.cleanup;
    const saRow = await query<{ id: string }>(`SELECT id FROM users WHERE username = $1 LIMIT 1`, [
      sa.username,
    ]);
    superAdminUserId = saRow.rows[0].id;

    const adm = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: 'admin_cui', password: 'AtlasAdmin#2026', portal: 'admin' });
    expect(adm.status).toBe(200);
    adminToken = adm.body.data.accessToken;
    tenant1Id = adm.body.data.tenant.id;

    const vol = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ email: 'ayesha.khan@comsats-welfare.org', password: 'AtlasVol#2026' });
    expect(vol.status).toBe(200);
    volToken = vol.body.data.accessToken;

    const t2 = await query<{ id: string }>(
      `SELECT id FROM tenants WHERE slug = 'alkhidmat-youth' LIMIT 1`
    );
    tenant2Id = t2.rows[0].id;

    // Insert a volunteer with special chars/newlines & formula prefix
    const uniqueEmail = `special-${Date.now()}@example.org`;
    const ins = await query<{ id: string }>(
      `INSERT INTO users (tenant_id, role, name, email, phone, department, password_hash, is_active, profile_completed)
       VALUES ($1, 'VOLUNTEER', E'=CMD("calc")\nLineBreak', $2, '+923000000000', 'Testing', 'HASH_NEVER_EXPORT', TRUE, TRUE)
       RETURNING id`,
      [tenant1Id, uniqueEmail]
    );
    specialUserId = ins.rows[0].id;

    // Insert an audit log with synthetic secret/IP fields that must be stripped
    const auditIns = await query<{ id: string }>(
      `INSERT INTO audit_logs (tenant_id, actor_user_id, action, entity_type, metadata)
       VALUES ($1, $2, 'TEST_EXPORT_SCRUB', 'tenant', $3)
       RETURNING id`,
      [
        tenant1Id,
        superAdminUserId,
        JSON.stringify({
          ip: '198.51.100.77',
          refreshToken: 'SECRET_REFRESH_DO_NOT_LEAK',
          signingSecret: 'SECRET_SIGNING_DO_NOT_LEAK',
          safeField: 'KEEP_ME',
        }),
      ]
    );
    secretAuditId = auditIns.rows[0].id;
  });

  afterAll(async () => {
    resetExportStateForTests();
    if (specialUserId) {
      await query(`DELETE FROM users WHERE id = $1`, [specialUserId]).catch(() => undefined);
    }
    if (secretAuditId) {
      await query(`DELETE FROM audit_logs WHERE id = $1`, [secretAuditId]).catch(() => undefined);
    }
    if (createdTenantId) {
      await query(`DELETE FROM organization_archive_summary WHERE slug LIKE 'exp-arch-%'`).catch(
        () => undefined
      );
      await query(`DELETE FROM tenants WHERE id = $1`, [createdTenantId]).catch(() => undefined);
    }
    await query(
      `DELETE FROM audit_logs WHERE action = 'TENANT_EXPORTED_TXT' AND actor_user_id = $1`,
      [superAdminUserId]
    ).catch(() => undefined);
    await cleanupSuperAdmin();
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('enforces RBAC: 401 unauthenticated, 403 TENANT_ADMIN/VOLUNTEER, 200 SUPER_ADMIN', async () => {
    const noAuth = await request(app).get(`/api/v1/tenants/${tenant1Id}/export.txt`);
    expect(noAuth.status).toBe(401);

    const admRes = await request(app)
      .get(`/api/v1/tenants/${tenant1Id}/export.txt`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(admRes.status).toBe(403);

    const volRes = await request(app)
      .get(`/api/v1/tenants/${tenant1Id}/export.txt`)
      .set('Authorization', `Bearer ${volToken}`);
    expect(volRes.status).toBe(403);

    const saRes = await request(app)
      .get(`/api/v1/tenants/${tenant1Id}/export.txt`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(saRes.status).toBe(200);
    expect(saRes.headers['content-type']).toContain('text/plain');
    expect(saRes.headers['content-disposition']).toContain('attachment;');
    expect(saRes.headers['content-disposition']).toContain('.txt');

    const text = saRes.text;
    // Contains Tenant 1, excludes Tenant 2 data
    expect(text).toContain('COMSATS Welfare Society');
    expect(text).not.toContain('zara.malik@alkhidmat-youth.org');
    // Strips secrets, hashes, IPs and excludes audit log history section completely
    expect(text).not.toContain('AUDIT LOG HISTORY');
    expect(text).not.toContain(
      'Sections:       org, admins, volunteers, events, certificates, summary, audit'
    );
    expect(text).toContain(
      'Sections:       org, admins, volunteers, events, certificates, summary'
    );
    expect(text).not.toContain('HASH_NEVER_EXPORT');
    expect(text).not.toContain('SECRET_REFRESH_DO_NOT_LEAK');
    expect(text).not.toContain('SECRET_SIGNING_DO_NOT_LEAK');
    expect(text).not.toContain('198.51.100.77');
    expect(text).not.toContain('KEEP_ME');
    // Phone number is clean without leading apostrophe
    expect(text).toContain('Phone: +923000000000');
    expect(text).not.toContain("Phone: '+923000000000");
    // Sanitizes newlines & formula prefixes
    expect(text).toContain(`'=CMD("calc") \\n LineBreak`);
    // Section counts & end marker
    expect(text).toContain('Record Count:');
    expect(text).toContain('END OF EXPORT');
    expect(tenant2Id).toBeTruthy();

    // Audit log created
    const auditRes = await query<{ id: string }>(
      `SELECT id FROM audit_logs WHERE action = 'TENANT_EXPORTED_TXT' AND tenant_id = $1 AND actor_user_id = $2 LIMIT 1`,
      [tenant1Id, superAdminUserId]
    );
    expect(auditRes.rows.length).toBe(1);
  });

  it('supports section filtering, blocks invalid sections, and handles lock & size cap', async () => {
    resetExportStateForTests();
    const badSec = await request(app)
      .get(`/api/v1/tenants/${tenant1Id}/export.txt?sections=unknown`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(badSec.status).toBe(400);

    const auditSec = await request(app)
      .get(`/api/v1/tenants/${tenant1Id}/export.txt?sections=audit`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(auditSec.status).toBe(400);

    const summaryOnly = await request(app)
      .get(`/api/v1/tenants/${tenant1Id}/export.txt?sections=summary`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(summaryOnly.status).toBe(200);
    expect(summaryOnly.text).toContain('--- 6. SUMMARY ---');
    expect(summaryOnly.text).not.toContain('--- 3. VOLUNTEERS ---');

    // Lock prevents concurrent export (409)
    const lockTok = await acquireExportLockForTest();
    try {
      const locked = await request(app)
        .get(`/api/v1/tenants/${tenant1Id}/export.txt?sections=org`)
        .set('Authorization', `Bearer ${superAdminToken}`);
      expect(locked.status).toBe(409);
      expect(locked.body.error.code).toBe('EXPORT_IN_PROGRESS');
    } finally {
      await releaseExportLockForTest(lockTok);
    }

    // Size cap stops streaming with clear message
    const chunks: string[] = [];
    const mockRes = {
      status: () => mockRes,
      setHeader: () => mockRes,
      write: (chunk: string) => {
        chunks.push(chunk);
        return true;
      },
      end: () => mockRes,
    } as unknown as import('express').Response;
    const svc = new TenantsExportService();
    const result = await svc.streamTenantExport(mockRes, {
      tenantId: tenant1Id,
      sections: parseExportSections('org,volunteers,summary'),
      actor: { userId: superAdminUserId, role: 'SUPER_ADMIN' },
      maxBytes: 250,
    });
    expect(result.truncated).toBe(true);
    expect(chunks.join('')).toContain('EXPORT STOPPED');
  });

  it('sanitizes control characters and formula injection prefixes while keeping + phone numbers clean', () => {
    expect(sanitizeExportValue('=SUM(A1:A2)\nhello\r\tworld')).toBe(
      "'=SUM(A1:A2) \\n hello \\n  world"
    );
    expect(sanitizeExportValue('-alert')).toBe("'-alert");
    expect(sanitizeExportValue('@cmd')).toBe("'@cmd");
    expect(sanitizePhoneValue('+92 300 5550199')).toBe('+92 300 5550199');
  });

  it('records PII-free summary in organization_archive_summary on purge', async () => {
    const suffix = `${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    const slug = `exp-arch-${suffix}`;
    const orgName = `Archive Test Org ${suffix}`;
    const regSvc = new OrgRegistrationsService();
    const reg = await regSvc.registerOrganization(
      {
        orgName,
        orgType: 'NGO',
        city: 'Karachi',
        country: 'Pakistan',
        officialEmail: `arch-${suffix}@example.org`,
        phone: '+923001234567',
        description: 'Organization created solely for archive summary verification.',
        plannedEventTypes: 'Relief',
        firstPlannedEvent: 'Relief 1',
        expectedVolunteers: 10,
        applicantName: 'Archive Tester',
        applicantEmail: `applicant-${suffix}@example.org`,
        password: 'StrongPassword123',
      },
      '127.0.0.1'
    );
    createdTenantId = reg.tenantId;

    await regSvc.purgeTenantAndCache(reg.tenantId);
    createdTenantId = null;

    const listRes = await request(app)
      .get('/api/v1/org-registrations/archive-history')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(listRes.status).toBe(200);
    const entry = (listRes.body.data as Array<Record<string, unknown>>).find(
      (r) => r.org_name === orgName
    );
    expect(entry).toBeDefined();
    expect(entry).not.toHaveProperty('email');
    expect(entry).not.toHaveProperty('phone');
    expect(entry).not.toHaveProperty('applicant_name');
    expect(entry).toHaveProperty('events_count');
    expect(entry).toHaveProperty('volunteers_count');
    expect(entry).toHaveProperty('certificates_count');

    // Clean up test archive row
    await query(`DELETE FROM organization_archive_summary WHERE slug = $1`, [slug]).catch(
      () => undefined
    );
  });
});
