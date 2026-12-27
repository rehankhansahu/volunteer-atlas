import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeRedis } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';
import { AuthService } from '../modules/auth/auth.service.js';

describe('Admin Google OAuth specific error codes & safe linking', () => {
  const authService = new AuthService();
  let tenantId = '';
  let adminUserId = '';
  let adminEmail = '';
  let volEmail = '';
  const suffix = `${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
  const slug = `oauth-err-${suffix}`;

  beforeAll(async () => {
    const tRes = await query<{ id: string }>(
      `INSERT INTO tenants (name, slug, status, is_active) VALUES ($1, $2, 'ACTIVE', TRUE) RETURNING id`,
      [`OAuth Err Test ${suffix}`, slug]
    );
    tenantId = tRes.rows[0].id;

    adminEmail = `adm-${suffix}@example.org`;
    const hash = await bcrypt.hash(`TempAdm#${suffix}`, 10);
    const aRes = await query<{ id: string }>(
      `INSERT INTO users (tenant_id, role, name, username, email, password_hash, is_active, profile_completed)
       VALUES ($1, 'TENANT_ADMIN', 'Unlinked Admin', $2, $3, $4, TRUE, TRUE) RETURNING id`,
      [tenantId, `oauth_adm_${suffix.replace(/[^a-z0-9]/gi, '_')}`, adminEmail, hash]
    );
    adminUserId = aRes.rows[0].id;

    volEmail = `vol-${suffix}@example.org`;
    await query(
      `INSERT INTO users (tenant_id, role, name, email, password_hash, is_active, profile_completed)
       VALUES ($1, 'VOLUNTEER', 'Test Volunteer', $2, $3, TRUE, TRUE)`,
      [tenantId, volEmail, hash]
    );
  });

  afterAll(async () => {
    if (tenantId) {
      await query(`DELETE FROM tenants WHERE id = $1`, [tenantId]).catch(() => undefined);
    }
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('rejects unverified Google email with EMAIL_NOT_VERIFIED', async () => {
    await expect(
      authService.findGoogleTenantAdmin({
        tenantId,
        sub: `sub-unver-${suffix}`,
        email: adminEmail,
        emailVerified: false,
      })
    ).rejects.toMatchObject({ code: 'EMAIL_NOT_VERIFIED' });
  });

  it('rejects volunteer email with EMAIL_IS_VOLUNTEER', async () => {
    await expect(
      authService.findGoogleTenantAdmin({
        tenantId,
        sub: `sub-vol-${suffix}`,
        email: volEmail,
        emailVerified: true,
      })
    ).rejects.toMatchObject({ code: 'EMAIL_IS_VOLUNTEER' });
  });

  it('rejects unknown email with ADMIN_NOT_REGISTERED', async () => {
    await expect(
      authService.findGoogleTenantAdmin({
        tenantId,
        sub: `sub-none-${suffix}`,
        email: `missing-${suffix}@example.org`,
        emailVerified: true,
      })
    ).rejects.toMatchObject({ code: 'ADMIN_NOT_REGISTERED' });
  });

  it('safely links unlinked verified-email TENANT_ADMIN, logs OAUTH_LINKED, and succeeds on repeat login', async () => {
    const sub = `sub-adm-${suffix}`;
    const first = await authService.findGoogleTenantAdmin({
      tenantId,
      sub,
      email: adminEmail,
      emailVerified: true,
    });
    expect(first.id).toBe(adminUserId);

    // Repeat login via linked sub
    const second = await authService.findGoogleTenantAdmin({
      tenantId,
      sub,
      email: adminEmail,
      emailVerified: true,
    });
    expect(second.id).toBe(adminUserId);

    const audit = await query<{ id: string }>(
      `SELECT id FROM audit_logs WHERE tenant_id = $1 AND action = 'OAUTH_LINKED' AND entity_id = $2 LIMIT 1`,
      [tenantId, adminUserId]
    );
    expect(audit.rows.length).toBe(1);
  });
});
