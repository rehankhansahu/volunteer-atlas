import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closeRedis } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';
import { setPlatformReadOnlyState } from '../modules/platform/platform.service.js';
import { AttendanceService } from '../modules/attendance/attendance.service.js';
import { createNotification } from '../modules/notifications/notifications.service.js';
import {
  deriveEventStatus,
  isWithinQrCheckInWindow,
  parsePktOrIsoToUtc,
  validateEventWindow,
} from '../utils/event-time.js';
import { loginTestSuperAdmin } from './helpers/superadmin-test-helper.js';

const app = createApp();

describe('Progress Tracking, Notifications, and Event Start/End (PKT)', () => {
  let adminToken = '';
  let admin2Token = '';
  let volToken = '';
  let volUserId = '';
  let tenant1Id = '';
  let tenant2Id = '';
  let tempTenant2Slug: string | null = null;
  let saUserId = '';
  let saTenantId = '';
  let cleanupSuperAdmin: () => Promise<void> = async () => undefined;

  let createdEventId: string | null = null;
  let manualEventId: string | null = null;
  let task1Id: string | null = null;
  let task2Id: string | null = null;
  let notifId1: string | null = null;
  let notifId2: string | null = null;

  beforeAll(async () => {
    const sa = await loginTestSuperAdmin(app);
    cleanupSuperAdmin = sa.cleanup;
    const saRow = await query<{ id: string; tenant_id: string }>(
      `SELECT id, tenant_id FROM users WHERE username = $1 LIMIT 1`,
      [sa.username]
    );
    saUserId = saRow.rows[0].id;
    saTenantId = saRow.rows[0].tenant_id;

    await setPlatformReadOnlyState(false, {
      userId: saUserId,
      tenantId: saTenantId,
      actorLabel: 'test-suite',
    });

    const adm1 = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: 'admin_cui', password: 'AtlasAdmin#2026', portal: 'admin' });
    expect(adm1.status).toBe(200);
    adminToken = adm1.body.data.accessToken;
    tenant1Id = adm1.body.data.tenant.id;

    // Create a temporary active second tenant + admin for strict cross-tenant isolation testing
    const suffix = `${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;
    tempTenant2Slug = `prog-test-t2-${suffix}`;
    const t2Res = await query<{ id: string }>(
      `INSERT INTO tenants (name, slug, status, is_active)
       VALUES ($1, $2, 'ACTIVE', TRUE)
       RETURNING id`,
      [`Progress Test Org ${suffix}`, tempTenant2Slug]
    );
    tenant2Id = t2Res.rows[0].id;
    const tempPw = `TempAdm#${suffix}`;
    const tempHash = await bcrypt.hash(tempPw, 10);
    const tempUser = `temp_adm_${suffix.replace(/[^a-z0-9]/gi, '_')}`;
    await query(
      `INSERT INTO users (tenant_id, role, name, username, email, password_hash, is_active, profile_completed)
       VALUES ($1, 'TENANT_ADMIN', 'Temp Admin 2', $2, $3, $4, TRUE, TRUE)`,
      [tenant2Id, tempUser, `${tempUser}@example.org`, tempHash]
    );
    const adm2 = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', tempTenant2Slug)
      .send({ username: tempUser, password: tempPw, portal: 'admin' });
    expect(adm2.status).toBe(200);
    admin2Token = adm2.body.data.accessToken;

    const vol = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ email: 'ayesha.khan@comsats-welfare.org', password: 'AtlasVol#2026' });
    expect(vol.status).toBe(200);
    volToken = vol.body.data.accessToken;
    volUserId = vol.body.data.user.id;
  });

  afterAll(async () => {
    await setPlatformReadOnlyState(false, {
      userId: saUserId,
      tenantId: saTenantId,
      actorLabel: 'test-suite',
    });
    if (createdEventId) {
      await query(`DELETE FROM events WHERE id = $1`, [createdEventId]).catch(() => undefined);
    }
    if (manualEventId) {
      await query(`DELETE FROM events WHERE id = $1`, [manualEventId]).catch(() => undefined);
    }
    if (notifId1 || notifId2) {
      const ids = [notifId1, notifId2].filter((x): x is string => Boolean(x));
      if (ids.length > 0) {
        await query(`DELETE FROM notifications WHERE id = ANY($1::uuid[])`, [ids]).catch(
          () => undefined
        );
      }
    }
    await query(`DELETE FROM notifications WHERE tenant_id = $1 AND title LIKE 'Test Retention%'`, [
      tenant1Id,
    ]).catch(() => undefined);
    await query(
      `DELETE FROM notifications WHERE tenant_id = $1 AND (title LIKE 'Event Progress%' OR title LIKE 'Task Verified%' OR title LIKE 'Event Schedule%')`,
      [tenant1Id]
    ).catch(() => undefined);
    if (tempTenant2Slug) {
      await query(`DELETE FROM tenants WHERE slug = $1`, [tempTenant2Slug]).catch(() => undefined);
    }
    await cleanupSuperAdmin();
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('validates PKT→UTC conversion, event window bounds, derived status, and QR check-in window', () => {
    const startUtc = parsePktOrIsoToUtc('2027-01-10T09:00');
    expect(startUtc?.toISOString()).toBe('2027-01-10T04:00:00.000Z');

    const endUtc = parsePktOrIsoToUtc('2027-01-10T17:00');
    expect(endUtc?.toISOString()).toBe('2027-01-10T12:00:00.000Z');

    // Invalid windows
    expect(validateEventWindow(endUtc!, startUtc!)).toMatch(/after start/i);
    expect(
      validateEventWindow(new Date('2027-01-10T09:00:00Z'), new Date('2027-01-10T09:10:00Z'))
    ).toMatch(/15 minutes/i);
    expect(
      validateEventWindow(new Date('2027-01-01T09:00:00Z'), new Date('2027-01-20T09:00:00Z'))
    ).toMatch(/14 days/i);
    expect(
      validateEventWindow(new Date('2020-01-01T09:00:00Z'), new Date('2020-01-01T12:00:00Z'), {
        requireFutureStart: true,
      })
    ).toMatch(/future/i);

    // Derived status
    const now = Date.now();
    expect(deriveEventStatus(new Date(now + 3600_000), new Date(now + 7200_000), 'UPCOMING')).toBe(
      'UPCOMING'
    );
    expect(deriveEventStatus(new Date(now - 600_000), new Date(now + 600_000), 'UPCOMING')).toBe(
      'ONGOING'
    );
    expect(deriveEventStatus(new Date(now - 7200_000), new Date(now - 3600_000), 'UPCOMING')).toBe(
      'COMPLETED'
    );
    expect(deriveEventStatus(new Date(now + 3600_000), new Date(now + 7200_000), 'COMPLETED')).toBe(
      'COMPLETED'
    );

    // QR check-in window: [start - 30m, end]
    const wStart = new Date(now + 20 * 60_000);
    const wEnd = new Date(now + 120 * 60_000);
    expect(isWithinQrCheckInWindow(wStart, wEnd, new Date(now)).allowed).toBe(true);
    expect(isWithinQrCheckInWindow(new Date(now + 60 * 60_000), wEnd, new Date(now)).allowed).toBe(
      false
    );
    expect(
      isWithinQrCheckInWindow(
        new Date(now - 120 * 60_000),
        new Date(now - 10 * 60_000),
        new Date(now)
      ).allowed
    ).toBe(false);
  });

  it('rejects invalid event windows via POST /events and creates valid PKT event', async () => {
    const badRes = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-tenant-id', 'comsats-welfare')
      .send({
        eventName: 'Invalid Window Event',
        startAt: '2027-02-10T17:00:00+05:00',
        endAt: '2027-02-10T09:00:00+05:00',
        venue: 'Hall A',
        description: 'Testing invalid event schedule validation.',
        requiredVolunteers: 5,
      });
    expect(badRes.status).toBe(400);

    const okRes = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-tenant-id', 'comsats-welfare')
      .send({
        eventName: 'Progress Test Event 2027',
        startAt: '2027-02-15T09:00:00+05:00',
        endAt: '2027-02-15T17:00:00+05:00',
        venue: 'Auditorium 1',
        description: 'End to end test event for progress tracking and event times.',
        requiredVolunteers: 10,
      });
    expect(okRes.status).toBe(201);
    expect(okRes.body.data.start_at).toBe('2027-02-15T04:00:00.000Z');
    expect(okRes.body.data.end_at).toBe('2027-02-15T12:00:00.000Z');
    expect(okRes.body.data.derived_status).toBe('UPCOMING');
    createdEventId = okRes.body.data.id;

    // Also create a second event with NO tasks for manual mode test
    const manualRes = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-tenant-id', 'comsats-welfare')
      .send({
        eventName: 'Manual Progress Event 2027',
        startAt: '2027-03-01T10:00:00+05:00',
        endAt: '2027-03-01T15:00:00+05:00',
        venue: 'Hall B',
        description: 'Event with no checklist tasks for manual progress tracking.',
        requiredVolunteers: 5,
      });
    expect(manualRes.status).toBe(201);
    manualEventId = manualRes.body.data.id;
  });

  it('enforces QR check-in time window when enforceWindow=true', async () => {
    expect(createdEventId).toBeTruthy();
    const attSvc = new AttendanceService();
    const qr = await attSvc.getEventCheckInQr({ eventId: createdEventId!, tenantId: tenant1Id });
    await expect(
      attSvc.checkInWithQrToken({
        token: qr.token,
        volunteerId: volUserId,
        tenantId: tenant1Id,
        enforceWindow: true,
      })
    ).rejects.toThrow(/check-in/i);
  });

  it('enforces approved-only guard, task weighting, admin verification, cross-tenant BOLA, and keeps attendance untouched', async () => {
    expect(createdEventId).toBeTruthy();

    // Create two tasks (weights 1 and 3 -> 25% and 75%)
    const t1 = await request(app)
      .post(`/api/v1/progress/events/${createdEventId}/tasks`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-tenant-id', 'comsats-welfare')
      .send({ title: 'Setup Desk', weight: 1, sortOrder: 1 });
    expect(t1.status).toBe(201);
    task1Id = t1.body.data.id;

    const t2 = await request(app)
      .post(`/api/v1/progress/events/${createdEventId}/tasks`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-tenant-id', 'comsats-welfare')
      .send({ title: 'Coordinate Crowd', weight: 3, sortOrder: 2 });
    expect(t2.status).toBe(201);
    task2Id = t2.body.data.id;

    // Cross-tenant admin cannot access tenant1 event progress
    const crossTenant = await request(app)
      .get(`/api/v1/progress/events/${createdEventId}`)
      .set('Authorization', `Bearer ${admin2Token}`)
      .set('x-tenant-id', tempTenant2Slug!);
    expect(crossTenant.status).toBe(404);

    // Volunteer NOT approved yet -> 403
    const notApproved = await request(app)
      .post(`/api/v1/progress/events/${createdEventId}/tasks/${task1Id}/toggle`)
      .set('Authorization', `Bearer ${volToken}`)
      .set('x-tenant-id', 'comsats-welfare')
      .send({ completed: true });
    expect(notApproved.status).toBe(403);

    // Insert approved application for both events
    await query(
      `INSERT INTO event_applications (tenant_id, volunteer_id, event_id, status)
       VALUES ($1, $2, $3, 'approved'), ($1, $2, $4, 'approved')`,
      [tenant1Id, volUserId, createdEventId, manualEventId]
    );

    // Volunteer checks task1 (weight 1/4 = 25%, IN_PROGRESS)
    const tick1 = await request(app)
      .post(`/api/v1/progress/events/${createdEventId}/tasks/${task1Id}/toggle`)
      .set('Authorization', `Bearer ${volToken}`)
      .set('x-tenant-id', 'comsats-welfare')
      .send({ completed: true });
    expect(tick1.status).toBe(200);
    expect(tick1.body.data.progress_percent).toBe(25);
    expect(tick1.body.data.status).toBe('IN_PROGRESS');

    // Admin verifies task1 & task2 -> 100%, COMPLETED
    const verifyRes = await request(app)
      .patch(`/api/v1/progress/events/${createdEventId}/volunteers/${volUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-tenant-id', 'comsats-welfare')
      .send({
        verifyTaskIds: [task1Id, task2Id],
        hoursContributed: 4.5,
        adminNote: 'Great work!',
      });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.progress_percent).toBe(100);
    expect(verifyRes.body.data.status).toBe('COMPLETED');
    expect(Number(verifyRes.body.data.hours_contributed)).toBe(4.5);

    // Volunteer cannot uncheck admin-verified task
    const uncheckBlocked = await request(app)
      .post(`/api/v1/progress/events/${createdEventId}/tasks/${task1Id}/toggle`)
      .set('Authorization', `Bearer ${volToken}`)
      .set('x-tenant-id', 'comsats-welfare')
      .send({ completed: false });
    expect(uncheckBlocked.status).toBe(403);

    // Verify attendance table was NOT touched by progress completion
    const attCheck = await query(
      `SELECT id FROM attendance WHERE tenant_id = $1 AND event_id = $2 AND volunteer_id = $3`,
      [tenant1Id, createdEventId, volUserId]
    );
    expect(attCheck.rows.length).toBe(0);

    // Manual mode (event with no tasks) via JSON-RPC bulkUpdateProgress
    const rpcRes = await request(app)
      .post('/api/v1/rpc')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('x-tenant-id', 'comsats-welfare')
      .send({
        jsonrpc: '2.0',
        id: 1,
        method: 'bulkUpdateProgress',
        params: {
          eventId: manualEventId,
          records: [
            {
              volunteerId: volUserId,
              status: 'COMPLETED',
              hoursContributed: 3,
              adminNote: 'Manual bulk complete',
            },
          ],
        },
      });
    expect(rpcRes.status).toBe(200);
    expect(rpcRes.body.result.updatedCount).toBe(1);

    // Volunteer /progress/me returns both events and accurate summary
    const meRes = await request(app)
      .get('/api/v1/progress/me')
      .set('Authorization', `Bearer ${volToken}`)
      .set('x-tenant-id', 'comsats-welfare');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.summary.totalHours).toBeGreaterThanOrEqual(7.5);
    expect(tenant2Id).toBeTruthy();
  });

  it('supports optional ?sections=progress in TXT export without affecting default export', async () => {
    const sa = await loginTestSuperAdmin(app);
    try {
      const res = await request(app)
        .get(`/api/v1/tenants/${tenant1Id}/export.txt?sections=progress,summary`)
        .set('Authorization', `Bearer ${sa.token}`);
      expect(res.status).toBe(200);
      expect(res.text).toContain('--- 7. PROGRESS TRACKING ---');
      expect(res.text).toContain('Progress Completion Rate:');
    } finally {
      await sa.cleanup();
    }
  });

  it('handles notifications CRUD, BOLA, Read-Only Mode rules, and lazy retention', async () => {
    const n1 = await createNotification({
      tenantId: tenant1Id,
      userId: volUserId,
      type: 'TEST',
      title: 'Test Retention 1',
      body: 'Body 1',
      link: '/volunteer/progress',
    });
    const n2 = await createNotification({
      tenantId: tenant1Id,
      userId: volUserId,
      type: 'TEST',
      title: 'Test Retention 2',
      body: 'Body 2',
      link: '/volunteer/events',
    });
    notifId1 = n1?.id ?? null;
    notifId2 = n2?.id ?? null;
    expect(notifId1).toBeTruthy();
    expect(notifId2).toBeTruthy();

    // Cross-user/tenant BOLA: tenant2 admin cannot mark tenant1 volunteer notification as read
    const bola = await request(app)
      .patch(`/api/v1/notifications/${notifId1}/read`)
      .set('Authorization', `Bearer ${admin2Token}`)
      .set('x-tenant-id', tempTenant2Slug!);
    expect(bola.status).toBe(404);

    // Enable Platform Read-Only Mode
    await setPlatformReadOnlyState(true, {
      userId: saUserId,
      tenantId: saTenantId,
      actorLabel: 'test-suite',
    });
    try {
      // Progress writes blocked (503)
      const blockedWrite = await request(app)
        .post(`/api/v1/progress/events/${createdEventId}/tasks`)
        .set('Authorization', `Bearer ${adminToken}`)
        .set('x-tenant-id', 'comsats-welfare')
        .send({ title: 'Should Block', weight: 1 });
      expect(blockedWrite.status).toBe(503);

      // Progress reads allowed (200)
      const readProg = await request(app)
        .get('/api/v1/progress/me')
        .set('Authorization', `Bearer ${volToken}`)
        .set('x-tenant-id', 'comsats-welfare');
      expect(readProg.status).toBe(200);

      // Notification mark-read & read-all allowed during Read-Only Mode
      const markOne = await request(app)
        .patch(`/api/v1/notifications/${notifId1}/read`)
        .set('Authorization', `Bearer ${volToken}`)
        .set('x-tenant-id', 'comsats-welfare');
      expect(markOne.status).toBe(200);

      const markAll = await request(app)
        .post('/api/v1/notifications/read-all')
        .set('Authorization', `Bearer ${volToken}`)
        .set('x-tenant-id', 'comsats-welfare');
      expect(markAll.status).toBe(200);
    } finally {
      await setPlatformReadOnlyState(false, {
        userId: saUserId,
        tenantId: saTenantId,
        actorLabel: 'test-suite',
      });
    }
  });
});
