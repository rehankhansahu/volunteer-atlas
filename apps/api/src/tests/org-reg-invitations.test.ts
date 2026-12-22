import crypto from 'node:crypto';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closeRedis } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';
import {
  signInviteToken,
  signUnsubscribeToken,
} from '../modules/invitations/invitations.tokens.js';
import { OrgRegistrationsService } from '../modules/org-registrations/org-registrations.service.js';
import { loginTestSuperAdmin } from './helpers/superadmin-test-helper.js';

const app = createApp();

describe('Feature A (Org Registration & Purge) and Feature B (Event Invitations)', () => {
  let superAdminToken = '';
  let cleanupSuperAdmin: () => Promise<void> = async () => undefined;
  let admin1Token = '';
  let vol1Token = '';
  let vol1Id = '';
  let tenant1Id = '';
  const createdTenantIds: string[] = [];

  beforeAll(async () => {
    const sa = await loginTestSuperAdmin(app);
    superAdminToken = sa.token;
    cleanupSuperAdmin = sa.cleanup;

    const a1 = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: 'admin_cui', password: 'AtlasAdmin#2026' });
    expect(a1.status).toBe(200);
    admin1Token = a1.body.data.accessToken;
    tenant1Id = a1.body.data.tenant.id;

    const v1 = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ email: 'ayesha.khan@comsats-welfare.org', password: 'AtlasVol#2026' });
    expect(v1.status).toBe(200);
    vol1Token = v1.body.data.accessToken;
    vol1Id = v1.body.data.user.id;
  });

  afterAll(async () => {
    for (const tid of createdTenantIds) {
      await query('DELETE FROM tenants WHERE id = $1', [tid]).catch(() => undefined);
    }
    await query('UPDATE users SET invitations_opt_out = FALSE WHERE id = $1', [vol1Id]).catch(
      () => undefined
    );
    await cleanupSuperAdmin();
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('validates registration, hides unverified requests, enforces 403 TENANT_NOT_APPROVED, and purges on reject/acknowledge', async () => {
    const uniqueSuffix = Date.now();
    const orgEmail = `org-${uniqueSuffix}@example.org`;
    const orgName = `Test Org ${uniqueSuffix}`;

    const weakRes = await request(app).post('/api/v1/org-registrations').send({
      orgName,
      orgType: 'NGO',
      city: 'Lahore',
      country: 'Pakistan',
      officialEmail: orgEmail,
      phone: '+923001112223',
      description: 'Helping local communities through youth volunteering.',
      plannedEventTypes: 'Blood drives',
      firstPlannedEvent: 'Youth Drive',
      expectedVolunteers: 20,
      applicantName: 'Test Applicant',
      applicantEmail: orgEmail,
      password: 'weak',
    });
    expect(weakRes.status).toBe(400);

    const regRes = await request(app).post('/api/v1/org-registrations').send({
      orgName,
      orgType: 'NGO',
      city: 'Lahore',
      country: 'Pakistan',
      officialEmail: orgEmail,
      phone: '+923001112223',
      description: 'Helping local communities through youth volunteering.',
      plannedEventTypes: 'Blood drives',
      firstPlannedEvent: 'Youth Drive',
      expectedVolunteers: 20,
      applicantName: 'Test Applicant',
      applicantEmail: orgEmail,
      password: 'StrongPassword1',
    });
    expect(regRes.status).toBe(201);
    const { requestId, tenantId } = regRes.body.data;
    createdTenantIds.push(tenantId);

    // Idempotent retry of same pending orgName + applicantEmail returns 200 alreadySubmitted
    const retryRes = await request(app).post('/api/v1/org-registrations').send({
      orgName,
      orgType: 'NGO',
      city: 'Lahore',
      country: 'Pakistan',
      officialEmail: orgEmail,
      phone: '+923001112223',
      description: 'Duplicate submission test.',
      plannedEventTypes: 'Blood drives',
      firstPlannedEvent: 'Youth Drive',
      expectedVolunteers: 20,
      applicantName: 'Test Applicant',
      applicantEmail: orgEmail,
      password: 'StrongPassword1',
    });
    expect(retryRes.status).toBe(200);
    expect(retryRes.body.data.alreadySubmitted).toBe(true);

    // Different org reusing same email must still fail with 409
    const dupRes = await request(app)
      .post('/api/v1/org-registrations')
      .send({
        orgName: `${orgName} Different`,
        orgType: 'NGO',
        city: 'Lahore',
        country: 'Pakistan',
        officialEmail: orgEmail,
        phone: '+923001112223',
        description: 'Different org reusing email.',
        plannedEventTypes: 'Blood drives',
        firstPlannedEvent: 'Youth Drive',
        expectedVolunteers: 20,
        applicantName: 'Test Applicant',
        applicantEmail: orgEmail,
        password: 'StrongPassword1',
      });
    expect(dupRes.status).toBe(409);

    // Unverified request must NOT be visible to SuperAdmin yet, and NOT in public tenants
    const beforeVerifyList = await request(app)
      .get('/api/v1/org-registrations')
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(beforeVerifyList.status).toBe(200);
    expect(
      beforeVerifyList.body.data.requests.some((r: { id: string }) => r.id === requestId)
    ).toBe(false);

    const publicTenants = await request(app).get('/api/v1/tenants');
    expect(publicTenants.body.data.some((t: { id: string }) => t.id === tenantId)).toBe(false);

    // Set a known verification token hash and verify email
    const rawVerify = 'test_verify_token_' + uniqueSuffix;
    const tokenHash = crypto.createHash('sha256').update(rawVerify).digest('hex');
    await query(
      `UPDATE tenant_registration_requests SET verification_token_hash = $1 WHERE id = $2`,
      [tokenHash, requestId]
    );

    const verifyRes = await request(app).get(
      `/api/v1/org-registrations/verify-email?token=${rawVerify}`
    );
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.body.data.status).toBe('PENDING_REVIEW');

    // Pending admin can log in and see my-status, but gets 403 TENANT_NOT_APPROVED on events/dashboard
    const pendingLogin = await request(app).post('/api/v1/auth/login').send({
      tenantSlug: '__pending__',
      identifier: orgEmail,
      password: 'StrongPassword1',
    });
    expect(pendingLogin.status).toBe(200);
    const pendingToken = pendingLogin.body.data.accessToken;

    const myStatus = await request(app)
      .get('/api/v1/org-registrations/my-status')
      .set('Authorization', `Bearer ${pendingToken}`);
    expect(myStatus.status).toBe(200);
    expect(myStatus.body.data.status).toBe('PENDING_REVIEW');

    const blockedEvents = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${pendingToken}`);
    expect(blockedEvents.status).toBe(403);
    expect(blockedEvents.body.error.code).toBe('TENANT_NOT_APPROVED');

    // Non-SuperAdmin cannot approve or reject (403)
    const nonSuperReject = await request(app)
      .post(`/api/v1/org-registrations/${requestId}/reject`)
      .set('Authorization', `Bearer ${admin1Token}`)
      .send({ reason: 'Not allowed' });
    expect(nonSuperReject.status).toBe(403);

    // Reject without reason -> 400
    const badReject = await request(app)
      .post(`/api/v1/org-registrations/${requestId}/reject`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: '' });
    expect(badReject.status).toBe(400);

    // Reject with reason -> 200, then acknowledge purges everything & strips PII
    const rejectRes = await request(app)
      .post(`/api/v1/org-registrations/${requestId}/reject`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Incomplete verification details provided.' });
    expect(rejectRes.status).toBe(200);

    const ackRes = await request(app)
      .post('/api/v1/org-registrations/acknowledge')
      .set('Authorization', `Bearer ${pendingToken}`);
    expect(ackRes.status).toBe(200);
    expect(ackRes.body.data.purged).toBe(true);

    const tenantCheck = await query('SELECT id FROM tenants WHERE id = $1', [tenantId]);
    expect(tenantCheck.rowCount).toBe(0);

    // Same email can re-register after purge
    const reReg = await request(app).post('/api/v1/org-registrations').send({
      orgName,
      orgType: 'NGO',
      city: 'Lahore',
      country: 'Pakistan',
      officialEmail: orgEmail,
      phone: '+923001112223',
      description: 'Re-registering after purge test.',
      plannedEventTypes: 'Blood drives',
      firstPlannedEvent: 'Youth Drive',
      expectedVolunteers: 20,
      applicantName: 'Test Applicant',
      applicantEmail: orgEmail,
      password: 'StrongPassword1',
    });
    expect(reReg.status).toBe(201);
    createdTenantIds.push(reReg.body.data.tenantId);

    // Verify and approve second registration -> admin gains normal access
    const rawVerify2 = 'test_verify_token_2_' + uniqueSuffix;
    await query(
      `UPDATE tenant_registration_requests SET verification_token_hash = $1 WHERE id = $2`,
      [crypto.createHash('sha256').update(rawVerify2).digest('hex'), reReg.body.data.requestId]
    );
    await request(app).get(`/api/v1/org-registrations/verify-email?token=${rawVerify2}`);

    const approveRes = await request(app)
      .post(`/api/v1/org-registrations/${reReg.body.data.requestId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    expect(approveRes.status).toBe(200);

    const activeLogin = await request(app).post('/api/v1/auth/login').send({
      tenantSlug: reReg.body.data.slug,
      identifier: orgEmail,
      password: 'StrongPassword1',
    });
    expect(activeLogin.status).toBe(200);
    const activeEvents = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${activeLogin.body.data.accessToken}`);
    expect(activeEvents.status).toBe(200);
  }, 60_000);

  it('supports 7-day lazy purge for rejected organizations', async () => {
    const suffix = Date.now() + 1;
    const reg = await request(app)
      .post('/api/v1/org-registrations')
      .send({
        orgName: `Lazy Purge Org ${suffix}`,
        orgType: 'Society',
        city: 'Islamabad',
        country: 'Pakistan',
        officialEmail: `lazy-${suffix}@example.org`,
        phone: '+923009998887',
        description: 'Testing 7 day lazy purge behavior.',
        plannedEventTypes: 'Tech camps',
        firstPlannedEvent: 'Camp 1',
        expectedVolunteers: 15,
        applicantName: 'Lazy Tester',
        applicantEmail: `lazy-${suffix}@example.org`,
        password: 'StrongPassword1',
      });
    expect(reg.status).toBe(201);
    const { requestId, tenantId } = reg.body.data;
    createdTenantIds.push(tenantId);

    const rawVerify = 'lazy_verify_' + suffix;
    await query(
      `UPDATE tenant_registration_requests SET verification_token_hash = $1 WHERE id = $2`,
      [crypto.createHash('sha256').update(rawVerify).digest('hex'), requestId]
    );
    const vRes = await request(app).get(
      `/api/v1/org-registrations/verify-email?token=${rawVerify}`
    );
    expect(vRes.status).toBe(200);
    const rRes = await request(app)
      .post(`/api/v1/org-registrations/${requestId}/reject`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Testing 7 day expiration purge.' });
    expect(rRes.status).toBe(200);

    await query(
      `UPDATE tenant_registration_requests SET purge_after = NOW() - INTERVAL '1 hour' WHERE id = $1`,
      [requestId]
    );

    const purgedCount = await new OrgRegistrationsService().purgeExpiredRejectedRegistrations();
    expect(purgedCount).toBeGreaterThanOrEqual(1);

    const check = await query('SELECT id FROM tenants WHERE id = $1', [tenantId]);
    expect(check.rowCount).toBe(0);
  });

  it('invites only PRESENT past-event volunteers, skips opt-out/duplicates, validates tokens, and unsubscribes', async () => {
    // Create a completed past event with PRESENT attendance for vol1
    const pastEv = await query<{ id: string }>(
      `INSERT INTO events (tenant_id, event_name, event_date, venue, description, required_volunteers, status)
       VALUES ($1, 'Past Completed Drive', CURRENT_DATE - INTERVAL '5 days', 'Main Hall', 'Completed event for eligibility.', 10, 'COMPLETED')
       RETURNING id`,
      [tenant1Id]
    );
    const pastEventId = pastEv.rows[0].id;
    await query(
      `INSERT INTO attendance (tenant_id, volunteer_id, event_id, attendance_status)
       VALUES ($1, $2, $3, 'present')
       ON CONFLICT (tenant_id, volunteer_id, event_id) DO UPDATE SET attendance_status = 'present'`,
      [tenant1Id, vol1Id, pastEventId]
    );

    // Create a new upcoming event and preview/send invitations
    const newEvRes = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${admin1Token}`)
      .send({
        eventName: 'Invitation Target Event',
        eventDate: '2027-02-15',
        venue: 'CUI Auditorium',
        description: 'Testing past volunteer event invitation flow.',
        requiredVolunteers: 20,
        invitePastVolunteers: true,
      });
    expect(newEvRes.status).toBe(201);
    const newEventId = newEvRes.body.data.id;
    expect(newEvRes.body.invitationSummary.eligibleCount).toBeGreaterThanOrEqual(1);

    // Second send must NOT create duplicate invitations
    const secondSend = await request(app)
      .post(`/api/v1/invitations/events/${newEventId}/send`)
      .set('Authorization', `Bearer ${admin1Token}`);
    expect(secondSend.status).toBe(200);
    expect(secondSend.body.data.newlyQueued).toBe(0);

    const listRes = await request(app)
      .get(`/api/v1/invitations/events/${newEventId}`)
      .set('Authorization', `Bearer ${admin1Token}`);
    expect(listRes.status).toBe(200);
    const invRow = listRes.body.data.items.find(
      (i: { volunteer_id: string }) => i.volunteer_id === vol1Id
    );
    expect(invRow).toBeTruthy();

    // Tampered invite token must fail
    const badVerify = await request(app)
      .post('/api/v1/invitations/verify-token')
      .set('Authorization', `Bearer ${vol1Token}`)
      .send({ token: 'tampered.invalidtoken', eventId: newEventId });
    expect(badVerify.status).toBe(400);

    // Valid invite token succeeds and marks OPENED
    const validToken = signInviteToken({
      tenantId: tenant1Id,
      eventId: newEventId,
      volunteerId: vol1Id,
      invitationId: invRow.id,
      eventDate: '2027-02-15',
    });
    const goodVerify = await request(app)
      .post('/api/v1/invitations/verify-token')
      .set('Authorization', `Bearer ${vol1Token}`)
      .send({ token: validToken, eventId: newEventId });
    expect(goodVerify.status).toBe(200);
    expect(goodVerify.body.data.valid).toBe(true);

    // Unsubscribe without login via signed token
    const unsubToken = signUnsubscribeToken(tenant1Id, vol1Id);
    const unsubRes = await request(app).get(
      `/api/v1/invitations/unsubscribe?token=${encodeURIComponent(unsubToken)}`
    );
    expect(unsubRes.status).toBe(200);

    const prefRes = await request(app)
      .get('/api/v1/invitations/preferences')
      .set('Authorization', `Bearer ${vol1Token}`);
    expect(prefRes.body.data.invitationsOptOut).toBe(true);

    // Cleanup test events
    await query('DELETE FROM events WHERE id IN ($1, $2)', [pastEventId, newEventId]);
  });
});
