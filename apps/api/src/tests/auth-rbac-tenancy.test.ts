import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closeRedis } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';

const app = createApp();

describe('Auth, Multi-Tenancy, RBAC, and BOLA Isolation', () => {
  let vol1Token = '';
  let vol1Id = '';
  let vol1Cookie = '';
  let vol2Id = '';
  let admin1Token = '';
  let zaraTenant2Id = '';
  let cert1Id = '';

  beforeAll(async () => {
    const vol1Res = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ email: 'ayesha.khan@comsats-welfare.org', password: 'AtlasVol#2026' });
    expect(vol1Res.status).toBe(200);
    vol1Token = vol1Res.body.data.accessToken;
    vol1Id = vol1Res.body.data.user.id;
    const setCookies = vol1Res.headers['set-cookie'] as unknown as string[] | undefined;
    expect(setCookies?.[0]).toContain('HttpOnly');
    expect(setCookies?.[0]).toContain('SameSite=Strict');
    vol1Cookie = setCookies?.[0]?.split(';')[0] ?? '';

    const admin1Res = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: 'admin_cui', password: 'AtlasAdmin#2026' });
    expect(admin1Res.status).toBe(200);
    admin1Token = admin1Res.body.data.accessToken;

    const bilalRow = await query<{ id: string }>(
      "SELECT id FROM users WHERE email = 'bilal.ahmed@comsats-welfare.org' LIMIT 1"
    );
    vol2Id = bilalRow.rows[0].id;

    const zaraRow = await query<{ id: string }>(
      "SELECT id FROM users WHERE email = 'zara.malik@alkhidmat-youth.org' LIMIT 1"
    );
    zaraTenant2Id = zaraRow.rows[0].id;

    const certRow = await query<{ id: string }>(
      'SELECT id FROM certificates WHERE volunteer_id = $1 LIMIT 1',
      [vol1Id]
    );
    cert1Id = certRow.rows[0].id;
  });

  afterAll(async () => {
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('lists active organization tenants publicly', async () => {
    const res = await request(app).get('/api/v1/tenants');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBeGreaterThanOrEqual(2);
  });

  it('returns 400 on invalid registration payload and blocks $ operator injection', async () => {
    const badReg = await request(app)
      .post('/api/v1/auth/register')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ email: 'not-an-email', password: '123' });
    expect(badReg.status).toBe(400);
    expect(badReg.body.error.code).toBe('VALIDATION_ERROR');

    const nosqlAttempt = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${admin1Token}`)
      .send({ $where: '1==1', eventName: 'Blocked' });
    expect(nosqlAttempt.status).toBe(400);
  });

  it('returns 401 for unauthenticated or invalid bearer token requests', async () => {
    const missing = await request(app).get('/api/v1/auth/me');
    expect(missing.status).toBe(401);

    const invalid = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(invalid.status).toBe(401);
  });

  it('enforces RBAC: blocks VOLUNTEER from admin endpoints and RPC with 403', async () => {
    const createEvent = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${vol1Token}`)
      .send({
        eventName: 'Unauthorized Event',
        eventDate: '2027-05-01',
        venue: 'Hall A',
        description: 'Should be blocked by RBAC middleware.',
        requiredVolunteers: 5,
      });
    expect(createEvent.status).toBe(403);
    expect(createEvent.body.error.code).toBe('RBAC_FORBIDDEN');

    const rpcAttempt = await request(app)
      .post('/api/v1/rpc')
      .set('Authorization', `Bearer ${vol1Token}`)
      .send({
        jsonrpc: '2.0',
        id: '1',
        method: 'generateEventCertificates',
        params: { eventId: vol1Id },
      });
    expect(rpcAttempt.status).toBe(403);
  });

  it('enforces BOLA/IDOR: blocks volunteer from reading another volunteer profile or certificate (403)', async () => {
    const ownProfile = await request(app)
      .get(`/api/v1/users/${vol1Id}`)
      .set('Authorization', `Bearer ${vol1Token}`);
    expect(ownProfile.status).toBe(200);

    const otherProfile = await request(app)
      .get(`/api/v1/users/${vol2Id}`)
      .set('Authorization', `Bearer ${vol1Token}`);
    expect(otherProfile.status).toBe(403);
    expect(otherProfile.body.error.code).toBe('BOLA_FORBIDDEN');

    const vol2Login = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ email: 'bilal.ahmed@comsats-welfare.org', password: 'AtlasVol#2026' });
    const vol2Token = vol2Login.body.data.accessToken as string;

    const otherCertDownload = await request(app)
      .get(`/api/v1/certificates/${cert1Id}/download`)
      .set('Authorization', `Bearer ${vol2Token}`);
    expect(otherCertDownload.status).toBe(403);
  });

  it('enforces strict cross-tenant isolation across Tenant 1 and Tenant 2 (403)', async () => {
    const headerMismatch = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${vol1Token}`)
      .set('x-tenant-id', 'alkhidmat-youth');
    expect(headerMismatch.status).toBe(403);
    expect(headerMismatch.body.error.code).toBe('CROSS_TENANT_ACCESS_DENIED');

    const crossTenantUser = await request(app)
      .get(`/api/v1/users/${zaraTenant2Id}`)
      .set('Authorization', `Bearer ${admin1Token}`);
    expect(crossTenantUser.status).toBe(403);
    expect(crossTenantUser.body.error.code).toBe('CROSS_TENANT_ACCESS_DENIED');
  });

  it('rotates refresh tokens and revokes family on replay detection', async () => {
    const ref1 = await request(app).post('/api/v1/auth/refresh').set('Cookie', [vol1Cookie]);
    expect(ref1.status).toBe(200);
    const rotatedCookies = ref1.headers['set-cookie'] as unknown as string[] | undefined;
    const cookie2 = rotatedCookies?.[0]?.split(';')[0] ?? '';
    expect(cookie2).not.toBe(vol1Cookie);

    const replay = await request(app).post('/api/v1/auth/refresh').set('Cookie', [vol1Cookie]);
    expect(replay.status).toBe(401);
    expect(replay.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    const afterRevoke = await request(app).post('/api/v1/auth/refresh').set('Cookie', [cookie2]);
    expect(afterRevoke.status).toBe(401);
  });

  it('initiates Google OAuth 2.0 redirect with state and nonce cookie', async () => {
    const res = await request(app).get('/api/v1/auth/oauth/google?tenant=comsats-welfare');
    expect(res.status).toBe(302);
    expect(res.headers.location).toContain('https://accounts.google.com/o/oauth2/v2/auth');
  });
});
