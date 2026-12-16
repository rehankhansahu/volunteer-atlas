import { query, withTransaction } from '../../config/database.js';

export interface TelegramLinkStatusRow {
  telegram_chat_id: string | null;
  telegram_linked_at: string | null;
}

export class TelegramRepository {
  async getStatus(userId: string, tenantId: string): Promise<TelegramLinkStatusRow | null> {
    const res = await query<TelegramLinkStatusRow>(
      `SELECT telegram_chat_id, telegram_linked_at
       FROM users
       WHERE id = $1 AND tenant_id = $2
       LIMIT 1`,
      [userId, tenantId]
    );
    return res.rows[0] ?? null;
  }

  async createLinkToken(
    userId: string,
    tenantId: string,
    tokenHash: string,
    expiresAt: Date
  ): Promise<void> {
    await withTransaction(async (client) => {
      await client.query(
        `DELETE FROM telegram_link_tokens
         WHERE user_id = $1 AND tenant_id = $2 AND used_at IS NULL`,
        [userId, tenantId]
      );
      await client.query(
        `INSERT INTO telegram_link_tokens (tenant_id, user_id, token_hash, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [tenantId, userId, tokenHash, expiresAt.toISOString()]
      );
    });
  }

  async consumeLinkToken(
    tokenHash: string,
    chatId: string
  ): Promise<{ ok: true; userId: string; tenantId: string; userName: string } | { ok: false }> {
    return withTransaction(async (client) => {
      const tokenRes = await client.query<{
        id: string;
        user_id: string;
        tenant_id: string;
      }>(
        `UPDATE telegram_link_tokens
         SET used_at = NOW()
         WHERE token_hash = $1
           AND used_at IS NULL
           AND expires_at > NOW()
         RETURNING id, user_id, tenant_id`,
        [tokenHash]
      );

      const row = tokenRes.rows[0];
      if (!row) {
        return { ok: false };
      }

      const userRes = await client.query<{ name: string }>(
        `UPDATE users
         SET telegram_chat_id = $1, telegram_linked_at = NOW(), updated_at = NOW()
         WHERE id = $2 AND tenant_id = $3
         RETURNING name`,
        [chatId, row.user_id, row.tenant_id]
      );

      if (!userRes.rows[0]) {
        return { ok: false };
      }

      return {
        ok: true,
        userId: row.user_id,
        tenantId: row.tenant_id,
        userName: userRes.rows[0].name,
      };
    });
  }

  async disconnect(userId: string, tenantId: string): Promise<void> {
    await query(
      `UPDATE users
       SET telegram_chat_id = NULL, telegram_linked_at = NULL, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [userId, tenantId]
    );
  }
}
