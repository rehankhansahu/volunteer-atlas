import { query } from '../../config/database.js';
import { emitNotificationNew } from '../../sockets/socket.emitter.js';
import { logger } from '../../utils/logger.js';

export interface NotificationRow {
  id: string;
  tenant_id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read_at: Date | null;
  created_at: Date;
}

const RETENTION_DAYS = 30;
const RETENTION_MAX_PER_USER = 200;

export async function createNotification(input: {
  tenantId: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  link?: string | null;
}): Promise<NotificationRow | null> {
  try {
    const cleanTitle = input.title.trim().slice(0, 180);
    const cleanBody = input.body.trim().slice(0, 500);
    const cleanLink = input.link?.trim().slice(0, 255) || null;

    const inserted = await query<NotificationRow>(
      `INSERT INTO notifications (tenant_id, user_id, type, title, body, link)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING *`,
      [input.tenantId, input.userId, input.type.slice(0, 60), cleanTitle, cleanBody, cleanLink]
    );
    const row = inserted.rows[0];
    if (!row) return null;

    // Lazy retention cleanup: drop >30 days old or beyond newest 200 for this user
    await query(
      `DELETE FROM notifications
       WHERE user_id = $1
         AND (
           created_at < NOW() - ($2::int * INTERVAL '1 day')
           OR id IN (
             SELECT id FROM notifications
             WHERE user_id = $1
             ORDER BY created_at DESC
             OFFSET $3
           )
         )`,
      [input.userId, RETENTION_DAYS, RETENTION_MAX_PER_USER]
    ).catch(() => undefined);

    emitNotificationNew({
      id: row.id,
      tenantId: row.tenant_id,
      userId: row.user_id,
      type: row.type,
      title: row.title,
      body: row.body,
      link: row.link,
      readAt: row.read_at ? new Date(row.read_at).toISOString() : null,
      createdAt: new Date(row.created_at).toISOString(),
    });

    return row;
  } catch (err) {
    logger.warn(
      {
        event: 'NOTIFICATION_CREATE_FAILED',
        type: input.type,
        error: err instanceof Error ? err.message : String(err),
      },
      'Failed to create notification'
    );
    return null;
  }
}

export class NotificationsService {
  async listForUser(input: {
    tenantId: string;
    userId: string;
    page: number;
    limit: number;
  }): Promise<{
    items: NotificationRow[];
    unreadCount: number;
    meta: { page: number; limit: number; total: number; totalPages: number };
  }> {
    const offset = (input.page - 1) * input.limit;
    const [listRes, countRes, unreadRes] = await Promise.all([
      query<NotificationRow>(
        `SELECT * FROM notifications
         WHERE tenant_id = $1 AND user_id = $2
         ORDER BY created_at DESC
         LIMIT $3 OFFSET $4`,
        [input.tenantId, input.userId, input.limit, offset]
      ),
      query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM notifications WHERE tenant_id = $1 AND user_id = $2`,
        [input.tenantId, input.userId]
      ),
      query<{ unread: number }>(
        `SELECT COUNT(*)::int AS unread
         FROM notifications
         WHERE tenant_id = $1 AND user_id = $2 AND read_at IS NULL`,
        [input.tenantId, input.userId]
      ),
    ]);

    const total = countRes.rows[0]?.total ?? 0;
    return {
      items: listRes.rows,
      unreadCount: unreadRes.rows[0]?.unread ?? 0,
      meta: {
        page: input.page,
        limit: input.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / input.limit)),
      },
    };
  }

  async markRead(input: {
    id: string;
    tenantId: string;
    userId: string;
  }): Promise<NotificationRow | null> {
    const res = await query<NotificationRow>(
      `UPDATE notifications
       SET read_at = COALESCE(read_at, NOW())
       WHERE id = $1 AND tenant_id = $2 AND user_id = $3
       RETURNING *`,
      [input.id, input.tenantId, input.userId]
    );
    return res.rows[0] ?? null;
  }

  async markAllRead(input: { tenantId: string; userId: string }): Promise<{ updated: number }> {
    const res = await query(
      `UPDATE notifications
       SET read_at = NOW()
       WHERE tenant_id = $1 AND user_id = $2 AND read_at IS NULL`,
      [input.tenantId, input.userId]
    );
    return { updated: res.rowCount ?? 0 };
  }
}
