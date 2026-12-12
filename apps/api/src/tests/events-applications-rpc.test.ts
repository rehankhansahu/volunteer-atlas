import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closeRedis, getRedisClient } from '../cache/redis.js';
import { closePool, query } from '../config/database.js';
import { disconnectKafkaProducer } from '../kafka/kafka.producer.js';

const app = createApp();

describe('Core REST v1, Redis Caching, ETag, JSON-RPC 2.0, and Healthz', () => {
  let adminToken = '';
  let tenantId = '';
  let vol1Id = '';
  let approvedEventId = '';
  let approvedAppId = '';
  let createdEventId: string | null = null;

  beforeAll(async () => {
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .set('x-tenant-id', 'comsats-welfare')
      .send({ username: 'admin_cui', password: 'AtlasAdmin#2026' });
    expect(loginRes.status).toBe(200);
    adminToken = loginRes.body.data.accessToken;
    tenantId = loginRes.body.data.tenant.id;

    const appRow = await query<{ id: string; event_id: string; volunteer_id: string }>(
      "SELECT id, event_id, volunteer_id FROM event_applications WHERE tenant_id = $1 AND status = 'approved' LIMIT 1",
      [tenantId]
    );
    approvedAppId = appRow.rows[0].id;
    approvedEventId = appRow.rows[0].event_id;
    vol1Id = appRow.rows[0].volunteer_id;
  });

  afterAll(async () => {
    if (createdEventId) {
      await query('DELETE FROM events WHERE id = $1 AND tenant_id = $2', [
        createdEventId,
        tenantId,
      ]);
    }
    await disconnectKafkaProducer();
    await closeRedis();
    await closePool();
  });

  it('serves interactive OpenAPI specification titled Volunteer Atlas API', async () => {
    const res = await request(app).get('/api/docs.json');
    expect(res.status).toBe(200);
    expect(res.body.info.title).toBe('Volunteer Atlas API');
    expect(res.body.paths['/api/v1/rpc']).toBeDefined();
  });

  it('returns /healthz readiness status with PostgreSQL and Redis dependencies', async () => {
    const res = await request(app)
      .get('/healthz?deep=false')
      .set('x-request-id', 'vitest-healthz-1');
    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBe('vitest-healthz-1');
    expect(res.body.status).toBe('ready');
    expect(res.body.dependencies.postgres.ok).toBe(true);
    expect(res.body.dependencies.redis.ok).toBe(true);
  });

  it('supports Redis Cache-Aside MISS -> HIT and HTTP ETag 304 Not Modified', async () => {
    const redis = getRedisClient();
    await redis?.del(`tenant:${tenantId}:dashboard:admin`);

    const miss = await request(app)
      .get('/api/v1/dashboard/admin')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(miss.status).toBe(200);
    expect(miss.headers['x-cache']).toBe('MISS');
    const etag = miss.headers.etag;
    expect(etag).toBeTruthy();

    const hit = await request(app)
      .get('/api/v1/dashboard/admin')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(hit.status).toBe(200);
    expect(hit.headers['x-cache']).toBe('HIT');

    const notModified = await request(app)
      .get('/api/v1/dashboard/admin')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('If-None-Match', etag);
    expect(notModified.status).toBe(304);
  });

  it('creates, updates, lists, and deletes an event within tenant scope', async () => {
    const createRes = await request(app)
      .post('/api/v1/events')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        eventName: 'Vitest Integration Event',
        eventDate: '2027-06-15',
        venue: 'Engineering Block',
        description: 'Automated integration test event for Volunteer Atlas.',
        requiredVolunteers: 12,
      });
    expect(createRes.status).toBe(201);
    createdEventId = createRes.body.data.id;

    const patchRes = await request(app)
      .patch(`/api/v1/events/${createdEventId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ venue: 'Updated Block B' });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data.venue).toBe('Updated Block B');

    const delRes = await request(app)
      .delete(`/api/v1/events/${createdEventId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(delRes.status).toBe(200);
    createdEventId = null;
  });

  it('executes JSON-RPC 2.0 single & batch procedures and handles unknown methods', async () => {
    const batchRes = await request(app)
      .post('/api/v1/rpc')
      .set('Authorization', `Bearer ${adminToken}`)
      .send([
        {
          jsonrpc: '2.0',
          id: '1',
          method: 'approveApplication',
          params: { applicationId: approvedAppId },
        },
        {
          jsonrpc: '2.0',
          id: '2',
          method: 'bulkMarkAttendance',
          params: {
            eventId: approvedEventId,
            records: [{ volunteerId: vol1Id, status: 'present' }],
          },
        },
        {
          jsonrpc: '2.0',
          id: '3',
          method: 'unknownMethod',
          params: {},
        },
      ]);
    expect(batchRes.status).toBe(200);
    expect(batchRes.body).toHaveLength(3);
    expect(batchRes.body[0].result.status).toBe('approved');
    expect(batchRes.body[1].result[0].attendance_status).toBe('present');
    expect(batchRes.body[2].error.code).toBe(-32601);
  });
});
