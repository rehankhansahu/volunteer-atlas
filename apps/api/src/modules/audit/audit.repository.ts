import { query } from '../../config/database.js';
import type { AuditEventPayload } from '../../kafka/topics.js';

export interface AuditLogRow {
  id: string;
  tenant_id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  request_id: string | null;
  created_at: Date;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: string | null;
}

export interface AuditLogFilter {
  tenantId: string;
  action?: string;
  entityType?: string;
  search?: string;
  from?: string;
  to?: string;
}

function buildWhereClause(filter: AuditLogFilter): { whereSql: string; params: unknown[] } {
  const conditions: string[] = ['a.tenant_id = $1'];
  const params: unknown[] = [filter.tenantId];

  if (filter.action) {
    params.push(filter.action);
    conditions.push(`a.action = $${params.length}`);
  }
  if (filter.entityType) {
    params.push(filter.entityType);
    conditions.push(`a.entity_type = $${params.length}`);
  }
  if (filter.from) {
    params.push(filter.from);
    conditions.push(`a.created_at >= $${params.length}::date`);
  }
  if (filter.to) {
    params.push(filter.to);
    conditions.push(`a.created_at < ($${params.length}::date + INTERVAL '1 day')`);
  }
  if (filter.search) {
    params.push(`%${filter.search}%`);
    const idx = params.length;
    conditions.push(
      `(a.action ILIKE $${idx} OR a.entity_type ILIKE $${idx} OR COALESCE(a.request_id, '') ILIKE $${idx} OR COALESCE(u.name, '') ILIKE $${idx} OR COALESCE(u.email, '') ILIKE $${idx})`
    );
  }

  return { whereSql: conditions.join(' AND '), params };
}

export async function insertAuditLogEntry(payload: AuditEventPayload): Promise<void> {
  await query(
    `INSERT INTO audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, metadata, request_id)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
    [
      payload.tenantId,
      payload.actorUserId,
      payload.action,
      payload.entityType,
      payload.entityId,
      JSON.stringify(payload.metadata ?? {}),
      payload.requestId ?? null,
    ]
  );
}

export class AuditRepository {
  async listInTenant(
    filter: AuditLogFilter & { page: number; limit: number }
  ): Promise<{ rows: AuditLogRow[]; total: number; actions: string[] }> {
    const { whereSql, params } = buildWhereClause(filter);

    const countRes = await query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id AND u.tenant_id = a.tenant_id
       WHERE ${whereSql}`,
      params
    );
    const total = countRes.rows[0]?.total ?? 0;

    const offset = (filter.page - 1) * filter.limit;
    const listParams = [...params, filter.limit, offset];
    const listRes = await query<AuditLogRow>(
      `SELECT
         a.id,
         a.tenant_id,
         a.actor_user_id,
         a.action,
         a.entity_type,
         a.entity_id,
         a.metadata,
         a.request_id,
         a.created_at,
         u.name AS actor_name,
         u.email AS actor_email,
         u.role AS actor_role
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id AND u.tenant_id = a.tenant_id
       WHERE ${whereSql}
       ORDER BY a.created_at DESC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );

    const actionsRes = await query<{ action: string }>(
      `SELECT DISTINCT action FROM audit_logs WHERE tenant_id = $1 ORDER BY action ASC`,
      [filter.tenantId]
    );

    return {
      rows: listRes.rows,
      total,
      actions: actionsRes.rows.map((r) => r.action),
    };
  }

  async listForExport(filter: AuditLogFilter, maxRows = 2000): Promise<AuditLogRow[]> {
    const { whereSql, params } = buildWhereClause(filter);
    const res = await query<AuditLogRow>(
      `SELECT
         a.id,
         a.tenant_id,
         a.actor_user_id,
         a.action,
         a.entity_type,
         a.entity_id,
         a.metadata,
         a.request_id,
         a.created_at,
         u.name AS actor_name,
         u.email AS actor_email,
         u.role AS actor_role
       FROM audit_logs a
       LEFT JOIN users u ON u.id = a.actor_user_id AND u.tenant_id = a.tenant_id
       WHERE ${whereSql}
       ORDER BY a.created_at DESC
       LIMIT $${params.length + 1}`,
      [...params, maxRows]
    );
    return res.rows;
  }
}
