import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closeRedis } from '../cache/redis.js';
import { closePool } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';

const app = createApp();

describe('Platform-Wide Read-Only Mode (SuperAdmin)', () => {
  let superAdminToken = '';
  let adminToken = '';
  let volunteerToken = '';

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

    const volLogin = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ email: 'ayesha.khan@comsats-welfare.org', password: 'AtlasVol#2026' });
    expect(volLogin.status).toBe(200);
    volunteerToken = volLogin.body.data.accessToken;
  });

  afterAll(async () => {
    if (superAdminToken) {
      await request(app)
        .patch('/api/v1/platform/read-only')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ readOnly: false });
    }
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('rejects non-SuperAdmin attempts to toggle read-only mode (403)', async () => {
    const adminAttempt = await request(app)
      .patch('/api/v1/platform/read-only')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ readOnly: true });
    expect(adminAttempt.status).toBe(403);

    const volAttempt = await request(app)
      .patch('/api/v1/platform/read-only')
      .set('Authorization', `Bearer ${volunteerToken}`)
      .send({ readOnly: true });
    expect(volAttempt.status).toBe(403);
  });

  it('allows SuperAdmin to enable read-only mode, blocks mutations, allows reads & login, then disables it', async () => {
    const enableRes = await request(app)
      .patch('/api/v1/platform/read-only')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ readOnly: true });
    expect(enableRes.status).toBe(200);
    expect(enableRes.body.data.readOnly).toBe(true);

    const statusRes = await request(app).get('/api/v1/platform/status');
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.data.readOnly).toBe(true);

    const readEvents = await request(app)
      .get('/api/v1/events')
      .set('Authorization', `Bearer ${volunteerToken}`);
    expect(readEvents.status).toBe(200);

    const blockedEventCreate = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Blocked Event',
        description: 'Should not be created in read-only mode',
        eventDate: '2026-12-30',
        venue: 'Main Auditorium',
      });
    expect(blockedEventCreate.status).toBe(503);
    expect(blockedEventCreate.body.error.code).toBe('PLATFORM_READ_ONLY');

    const blockedRegister = await request(app)
      .post('/api/v1/auth/register')
      .set('x-tenant-id', 'comsats-welfare')
      .send({
        name: 'Blocked User',
        email: 'blocked@comsats-welfare.org',
        phone: '+923001234567',
        department: 'CS',
        password: 'Password123!',
      });
    expect(blockedRegister.status).toBe(503);
    expect(blockedRegister.body.error.code).toBe('PLATFORM_READ_ONLY');

    const loginStillWorks = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: 'superadmin_cui', password: 'AtlasSuper#2026' });
    expect(loginStillWorks.status).toBe(200);

    const disableRes = await request(app)
      .patch('/api/v1/platform/read-only')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ readOnly: false });
    expect(disableRes.status).toBe(200);
    expect(disableRes.body.data.readOnly).toBe(false);
  });
});
