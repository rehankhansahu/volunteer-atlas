import bcrypt from 'bcryptjs';
import { createDirectPool } from '../config/database.js';

const BCRYPT_ROUNDS = 12;

export async function syncSingleSuperAdmin(): Promise<void> {
  const username = process.env.SUPERADMIN_USERNAME?.trim();
  const password = process.env.SUPERADMIN_PASSWORD;
  const email =
    process.env.SUPERADMIN_NOTIFY_EMAIL?.trim() || 'platform-superadmin@volunteer-atlas.local';

  if (!username || !password) {
    throw new Error(
      'SUPERADMIN_USERNAME and SUPERADMIN_PASSWORD environment variables are required'
    );
  }

  const pool = createDirectPool();
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    const rootTenantRes = await client.query<{ id: string }>(
      `SELECT id FROM tenants WHERE slug = 'comsats-welfare' LIMIT 1`
    );
    const rootTenantId = rootTenantRes.rows[0]?.id;
    if (!rootTenantId) {
      throw new Error('Root tenant comsats-welfare not found');
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    // Find existing SUPER_ADMIN accounts (prefer one already matching username or on root tenant)
    const existingRes = await client.query<{
      id: string;
      tenant_id: string;
      username: string | null;
    }>(
      `SELECT id, tenant_id, username
       FROM users
       WHERE role = 'SUPER_ADMIN'
       ORDER BY (LOWER(username) = LOWER($1)) DESC, (tenant_id = $2) DESC, created_at ASC`,
      [username, rootTenantId]
    );

    let primaryId = existingRes.rows[0]?.id;

    if (primaryId) {
      await client.query(
        `UPDATE users
         SET tenant_id = $1,
             name = 'Platform SuperAdmin',
             username = $2,
             email = $3,
             password_hash = $4,
             is_active = TRUE,
             profile_completed = TRUE,
             updated_at = NOW()
         WHERE id = $5`,
        [rootTenantId, username, email, passwordHash, primaryId]
      );
    } else {
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO users (tenant_id, name, username, email, password_hash, role, is_active, profile_completed)
         VALUES ($1, 'Platform SuperAdmin', $2, $3, $4, 'SUPER_ADMIN', TRUE, TRUE)
         RETURNING id`,
        [rootTenantId, username, email, passwordHash]
      );
      primaryId = inserted.rows[0].id;
    }

    // Remove any extra SUPER_ADMIN accounts safely
    const extraIds = existingRes.rows.slice(1).map((r) => r.id);
    if (extraIds.length > 0) {
      await client.query(
        `UPDATE audit_logs SET actor_user_id = NULL WHERE actor_user_id = ANY($1::uuid[])`,
        [extraIds]
      );
      await client.query(
        `UPDATE tenant_registration_requests SET reviewed_by = $1 WHERE reviewed_by = ANY($2::uuid[])`,
        [primaryId, extraIds]
      );
      await client.query(`DELETE FROM refresh_tokens WHERE user_id = ANY($1::uuid[])`, [extraIds]);
      await client.query(`DELETE FROM oauth_accounts WHERE user_id = ANY($1::uuid[])`, [extraIds]);
      await client.query(`DELETE FROM users WHERE id = ANY($1::uuid[])`, [extraIds]);
    }

    // Revoke all existing refresh tokens for the primary SUPER_ADMIN so old sessions end
    await client.query(
      `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
      [primaryId]
    );

    await client.query('COMMIT');
    process.stdout.write('Single SUPER_ADMIN synced successfully.\n');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1]?.includes('sync-superadmin')) {
  syncSingleSuperAdmin().catch((err) => {
    process.stderr.write(
      `Failed to sync SUPER_ADMIN: ${err instanceof Error ? err.message : String(err)}\n`
    );
    process.exit(1);
  });
}
