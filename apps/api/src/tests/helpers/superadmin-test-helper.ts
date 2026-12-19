import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import request from 'supertest';
import type { Express } from 'express';
import { query } from '../../config/database.js';

export async function loginTestSuperAdmin(app: Express): Promise<{
  token: string;
  username: string;
  password: string;
  cleanup: () => Promise<void>;
}> {
  const envUser = process.env.E2E_SUPERADMIN_USERNAME?.trim();
  const envPass = process.env.E2E_SUPERADMIN_PASSWORD;

  if (envUser && envPass) {
    const res = await request(app)
      .post('/api/v1/auth/superadmin/login')
      .send({ username: envUser, password: envPass });
    if (res.status === 200 && res.body?.data?.accessToken) {
      return {
        token: res.body.data.accessToken as string,
        username: envUser,
        password: envPass,
        cleanup: async () => undefined,
      };
    }
  }

  const tenantRes = await query<{ id: string }>(
    `SELECT id FROM tenants WHERE slug = 'comsats-welfare' LIMIT 1`
  );
  const tenantId = tenantRes.rows[0]?.id;
  if (!tenantId) {
    throw new Error('comsats-welfare tenant not found');
  }

  const tempUsername = `test_sa_${crypto.randomBytes(4).toString('hex')}`;
  const tempPassword = crypto.randomBytes(16).toString('base64url');
  const hash = await bcrypt.hash(tempPassword, 10);

  const inserted = await query<{ id: string }>(
    `INSERT INTO users (tenant_id, role, name, username, email, password_hash, is_active, profile_completed)
     VALUES ($1, 'SUPER_ADMIN', 'Temp Test SuperAdmin', $2, $3, $4, TRUE, TRUE)
     RETURNING id`,
    [tenantId, tempUsername, `${tempUsername}@test.local`, hash]
  );
  const userId = inserted.rows[0].id;

  const loginRes = await request(app)
    .post('/api/v1/auth/superadmin/login')
    .send({ username: tempUsername, password: tempPassword });

  if (loginRes.status !== 200) {
    await query(`DELETE FROM users WHERE id = $1`, [userId]);
    throw new Error(`Temp superadmin login failed with status ${loginRes.status}`);
  }

  return {
    token: loginRes.body.data.accessToken as string,
    username: tempUsername,
    password: tempPassword,
    cleanup: async () => {
      await query(`UPDATE audit_logs SET actor_user_id = NULL WHERE actor_user_id = $1`, [userId]);
      await query(
        `UPDATE tenant_registration_requests SET reviewed_by = NULL WHERE reviewed_by = $1`,
        [userId]
      );
      await query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId]);
      await query(`DELETE FROM users WHERE id = $1`, [userId]);
    },
  };
}
