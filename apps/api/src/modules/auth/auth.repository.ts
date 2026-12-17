import crypto from 'node:crypto';
import type { PoolClient } from 'pg';
import { query, withTransaction } from '../../config/database.js';
import type { Role, UserRecord } from '../../domain/types.js';

export interface RefreshTokenRecord {
  id: string;
  tenant_id: string;
  user_id: string;
  token_hash: string;
  family_id: string;
  expires_at: Date;
  revoked_at: Date | null;
  replaced_by_token_id: string | null;
  created_at: Date;
}

export class AuthRepository {
  async findUserByIdInTenant(
    userId: string,
    tenantId: string,
    includeInactive = false
  ): Promise<UserRecord | null> {
    const activeSql = includeInactive ? '' : 'AND is_active = TRUE';
    const res = await query<UserRecord>(
      `SELECT * FROM users WHERE id = $1 AND tenant_id = $2 ${activeSql} LIMIT 1`,
      [userId, tenantId]
    );
    return res.rows[0] ?? null;
  }

  async findUserByIdentifierInTenant(
    identifier: string,
    tenantId: string,
    includeInactive = false
  ): Promise<UserRecord | null> {
    const normalized = identifier.trim().toLowerCase();
    const activeSql = includeInactive ? '' : 'AND is_active = TRUE';
    const res = await query<UserRecord>(
      `SELECT * FROM users
       WHERE tenant_id = $1
         ${activeSql}
         AND (LOWER(email) = $2 OR LOWER(username) = $2)
       LIMIT 1`,
      [tenantId, normalized]
    );
    return res.rows[0] ?? null;
  }

  async findUserByUsernameInTenant(username: string, tenantId: string): Promise<UserRecord | null> {
    const normalized = username.trim().toLowerCase();
    const res = await query<UserRecord>(
      `SELECT * FROM users
       WHERE tenant_id = $1
         AND is_active = TRUE
         AND LOWER(username) = $2
       LIMIT 1`,
      [tenantId, normalized]
    );
    return res.rows[0] ?? null;
  }

  async createVolunteerUser(input: {
    tenantId: string;
    name: string;
    email: string;
    phone: string | null;
    department: string | null;
    passwordHash: string | null;
    role?: Role;
    profileCompleted?: boolean;
  }): Promise<UserRecord> {
    const profileCompleted =
      typeof input.profileCompleted === 'boolean'
        ? input.profileCompleted
        : Boolean(input.phone && input.department);
    const res = await query<UserRecord>(
      `INSERT INTO users (tenant_id, role, name, email, phone, department, password_hash, profile_completed)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       RETURNING *`,
      [
        input.tenantId,
        input.role ?? 'VOLUNTEER',
        input.name.trim(),
        input.email.trim().toLowerCase(),
        input.phone,
        input.department,
        input.passwordHash,
        profileCompleted,
      ]
    );
    return res.rows[0];
  }

  async completeVolunteerProfile(input: {
    userId: string;
    tenantId: string;
    fullName: string;
    phone: string;
    department: string;
  }): Promise<UserRecord | null> {
    const res = await query<UserRecord>(
      `UPDATE users
       SET name = $3,
           phone = $4,
           department = $5,
           profile_completed = TRUE,
           updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2 AND role = 'VOLUNTEER'
       RETURNING *`,
      [
        input.userId,
        input.tenantId,
        input.fullName.trim(),
        input.phone.trim(),
        input.department.trim(),
      ]
    );
    return res.rows[0] ?? null;
  }

  async findOAuthAccount(
    tenantId: string,
    provider: 'google',
    providerUserId: string
  ): Promise<{ user_id: string } | null> {
    const res = await query<{ user_id: string }>(
      `SELECT user_id FROM oauth_accounts
       WHERE tenant_id = $1 AND provider = $2 AND provider_user_id = $3
       LIMIT 1`,
      [tenantId, provider, providerUserId]
    );
    return res.rows[0] ?? null;
  }

  async linkOAuthAccount(input: {
    tenantId: string;
    userId: string;
    provider: 'google';
    providerUserId: string;
  }): Promise<void> {
    await query(
      `INSERT INTO oauth_accounts (tenant_id, user_id, provider, provider_user_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tenant_id, provider, provider_user_id) DO NOTHING`,
      [input.tenantId, input.userId, input.provider, input.providerUserId]
    );
  }

  async createRefreshToken(
    input: {
      tenantId: string;
      userId: string;
      tokenHash: string;
      familyId?: string;
      expiresAt: Date;
    },
    client?: PoolClient
  ): Promise<RefreshTokenRecord> {
    const familyId = input.familyId ?? crypto.randomUUID();
    const sql = `INSERT INTO refresh_tokens (tenant_id, user_id, token_hash, family_id, expires_at)
                 VALUES ($1, $2, $3, $4, $5)
                 RETURNING *`;
    const params = [input.tenantId, input.userId, input.tokenHash, familyId, input.expiresAt];
    const res = client
      ? await client.query<RefreshTokenRecord>(sql, params)
      : await query<RefreshTokenRecord>(sql, params);
    return res.rows[0];
  }

  async rotateRefreshToken(
    oldTokenHash: string,
    newTokenHash: string,
    newExpiresAt: Date
  ): Promise<
    | { status: 'not_found' }
    | { status: 'expired' }
    | { status: 'reused' }
    | { status: 'rotated'; userId: string; tenantId: string }
  > {
    return withTransaction(async (client) => {
      const existingRes = await client.query<RefreshTokenRecord>(
        `SELECT * FROM refresh_tokens WHERE token_hash = $1 FOR UPDATE`,
        [oldTokenHash]
      );
      const existing = existingRes.rows[0];
      if (!existing) {
        return { status: 'not_found' };
      }

      if (existing.revoked_at !== null) {
        // Token reuse detected: revoke the entire token family immediately
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = NOW() WHERE family_id = $1 AND revoked_at IS NULL`,
          [existing.family_id]
        );
        return { status: 'reused' };
      }

      if (new Date(existing.expires_at).getTime() <= Date.now()) {
        await client.query(`UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1`, [
          existing.id,
        ]);
        return { status: 'expired' };
      }

      const inserted = await this.createRefreshToken(
        {
          tenantId: existing.tenant_id,
          userId: existing.user_id,
          tokenHash: newTokenHash,
          familyId: existing.family_id,
          expiresAt: newExpiresAt,
        },
        client
      );

      await client.query(
        `UPDATE refresh_tokens SET revoked_at = NOW(), replaced_by_token_id = $1 WHERE id = $2`,
        [inserted.id, existing.id]
      );

      return { status: 'rotated', userId: existing.user_id, tenantId: existing.tenant_id };
    });
  }

  async revokeRefreshTokenFamilyByHash(tokenHash: string): Promise<void> {
    await query(
      `UPDATE refresh_tokens
       SET revoked_at = NOW()
       WHERE family_id = (SELECT family_id FROM refresh_tokens WHERE token_hash = $1 LIMIT 1)
         AND revoked_at IS NULL`,
      [tokenHash]
    );
  }
}
