import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import * as db from '../config/database.js';
import * as redis from '../cache/redis.js';

describe('DB-free keep-alive /ping endpoint', () => {
  it('returns 200 { ok: true } with zero PostgreSQL or Redis calls', async () => {
    const querySpy = vi.spyOn(db, 'query');
    const poolSpy = vi.spyOn(db, 'getPool');
    const redisSpy = vi.spyOn(redis, 'pingRedis');

    try {
      const app = createApp();
      const res = await request(app).get('/ping');
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body.ok).toBe(true);
      expect(res.body.service).toBe('volunteer-atlas-api');
      expect(querySpy).not.toHaveBeenCalled();
      expect(poolSpy).not.toHaveBeenCalled();
      expect(redisSpy).not.toHaveBeenCalled();
    } finally {
      querySpy.mockRestore();
      poolSpy.mockRestore();
      redisSpy.mockRestore();
    }
  });
});
