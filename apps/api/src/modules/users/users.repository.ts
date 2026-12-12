import { query } from '../../config/database.js';
import type { UserRecord } from '../../domain/types.js';

export class UsersRepository {
  async findByIdInTenant(userId: string, tenantId: string): Promise<UserRecord | null> {
    const res = await query<UserRecord>(
      `SELECT * FROM users WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [userId, tenantId]
    );
    return res.rows[0] ?? null;
  }

  async findByIdAnyTenant(userId: string): Promise<UserRecord | null> {
    const res = await query<UserRecord>(`SELECT * FROM users WHERE id = $1 LIMIT 1`, [userId]);
    return res.rows[0] ?? null;
  }
}
