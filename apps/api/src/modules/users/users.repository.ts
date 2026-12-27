import { query, withTransaction } from '../../config/database.js';
import type { UserRecord } from '../../domain/types.js';

export interface VolunteerListRow {
  id: string;
  tenant_id: string;
  name: string;
  email: string;
  phone: string | null;
  department: string | null;
  created_at: Date;
  applications_count: number;
  certificates_count: number;
}

export interface AdminDashboardStats {
  totalVolunteers: number;
  totalEvents: number;
  pendingApplications: number;
  totalCertificates: number;
}

export interface VolunteerDashboardStats {
  totalApplications: number;
  approvedApplications: number;
  pendingApplications: number;
  totalCertificates: number;
}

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

  async deleteUserHardTransaction(
    userId: string,
    tenantId: string,
    role: string,
    actorUserId: string
  ): Promise<void> {
    await withTransaction(async (client) => {
      // Preserve verified certificates by anonymizing snapshot before FK SET NULL
      await client.query(
        `UPDATE certificates c
         SET volunteer_name_snapshot = 'Deleted Volunteer',
             event_name_snapshot = COALESCE(c.event_name_snapshot, e.event_name),
             organization_name_snapshot = COALESCE(c.organization_name_snapshot, t.name),
             volunteer_id = NULL,
             updated_at = NOW()
         FROM events e, tenants t
         WHERE c.volunteer_id = $1
           AND c.event_id = e.id
           AND c.tenant_id = t.id`,
        [userId]
      );
      await client.query(
        `UPDATE certificates
         SET volunteer_name_snapshot = 'Deleted Volunteer',
             volunteer_id = NULL,
             updated_at = NOW()
         WHERE volunteer_id = $1`,
        [userId]
      );
      await client.query(`UPDATE audit_logs SET actor_user_id = NULL WHERE actor_user_id = $1`, [
        userId,
      ]);
      await client.query(
        `INSERT INTO audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, 'USER_DELETED_BY_SUPERADMIN', 'user', NULL, $3)`,
        [tenantId, actorUserId, JSON.stringify({ deletedRole: role })]
      );
      // Revoke tokens explicitly before cascade delete
      await client.query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [userId]);
      await client.query(`DELETE FROM users WHERE id = $1`, [userId]);
    });
  }

  async listAllUsersManaged(input: {
    page: number;
    limit: number;
    search?: string;
    tenantSlug?: string;
    role?: string;
  }): Promise<{
    rows: Array<{
      id: string;
      tenant_id: string;
      tenant_slug: string;
      tenant_name: string;
      role: string;
      name: string;
      username: string | null;
      email: string;
      department: string | null;
      is_active: boolean;
      created_at: Date;
      is_last_admin: boolean;
    }>;
    total: number;
  }> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (input.search) {
      params.push(`%${input.search}%`);
      conditions.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
    }
    if (input.tenantSlug) {
      params.push(input.tenantSlug);
      conditions.push(`t.slug = $${params.length}`);
    }
    if (input.role && ['SUPER_ADMIN', 'TENANT_ADMIN', 'VOLUNTEER'].includes(input.role)) {
      params.push(input.role);
      conditions.push(`u.role = $${params.length}`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRes = await query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM users u
       JOIN tenants t ON t.id = u.tenant_id
       ${whereSql}`,
      params
    );
    const total = countRes.rows[0]?.total ?? 0;

    const offset = (input.page - 1) * input.limit;
    const listParams = [...params, input.limit, offset];
    const listRes = await query<{
      id: string;
      tenant_id: string;
      tenant_slug: string;
      tenant_name: string;
      role: string;
      name: string;
      username: string | null;
      email: string;
      department: string | null;
      is_active: boolean;
      created_at: Date;
      is_last_admin: boolean;
    }>(
      `SELECT
         u.id,
         u.tenant_id,
         t.slug AS tenant_slug,
         t.name AS tenant_name,
         u.role,
         u.name,
         u.username,
         u.email,
         u.department,
         u.is_active,
         u.created_at,
         (
           u.role = 'TENANT_ADMIN'
           AND (
             SELECT COUNT(*)::int FROM users ua
             WHERE ua.tenant_id = u.tenant_id AND ua.role = 'TENANT_ADMIN'
           ) <= 1
         ) AS is_last_admin
       FROM users u
       JOIN tenants t ON t.id = u.tenant_id
       ${whereSql}
       ORDER BY u.created_at DESC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );
    return { rows: listRes.rows, total };
  }

  async listVolunteersInTenant(input: {
    tenantId: string;
    page: number;
    limit: number;
    search?: string;
    department?: string;
    sortBy: 'name' | 'created_at' | 'department';
    sortOrder: 'asc' | 'desc';
  }): Promise<{ rows: VolunteerListRow[]; total: number }> {
    const conditions: string[] = [`u.tenant_id = $1`, `u.role = 'VOLUNTEER'`];
    const params: unknown[] = [input.tenantId];

    if (input.search) {
      params.push(`%${input.search}%`);
      conditions.push(`(u.name ILIKE $${params.length} OR u.email ILIKE $${params.length})`);
    }
    if (input.department) {
      params.push(input.department);
      conditions.push(`u.department ILIKE $${params.length}`);
    }

    const whereSql = conditions.join(' AND ');
    const orderCol =
      input.sortBy === 'name'
        ? 'u.name'
        : input.sortBy === 'department'
          ? 'u.department'
          : 'u.created_at';
    const orderDir = input.sortOrder === 'asc' ? 'ASC' : 'DESC';

    const countRes = await query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM users u WHERE ${whereSql}`,
      params
    );
    const total = countRes.rows[0]?.total ?? 0;

    const offset = (input.page - 1) * input.limit;
    const listParams = [...params, input.limit, offset];

    const listRes = await query<VolunteerListRow>(
      `SELECT
         u.id,
         u.tenant_id,
         u.name,
         u.email,
         u.phone,
         u.department,
         u.created_at,
         COUNT(DISTINCT ea.id)::int AS applications_count,
         COUNT(DISTINCT c.id)::int AS certificates_count
       FROM users u
       LEFT JOIN event_applications ea
         ON ea.volunteer_id = u.id AND ea.tenant_id = u.tenant_id
       LEFT JOIN certificates c
         ON c.volunteer_id = u.id AND c.tenant_id = u.tenant_id
       WHERE ${whereSql}
       GROUP BY u.id
       ORDER BY ${orderCol} ${orderDir}
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );

    return { rows: listRes.rows, total };
  }

  async getVolunteerActivity(userId: string, tenantId: string) {
    const res = await query<{
      application_id: string;
      event_id: string;
      event_name: string;
      event_date: Date;
      venue: string;
      status: string;
      role_name: string | null;
      attendance_status: string | null;
      certificate_id: string | null;
      certificate_code: string | null;
    }>(
      `SELECT
         ea.id AS application_id,
         e.id AS event_id,
         e.event_name,
         e.event_date,
         e.venue,
         ea.status,
         ra.role_name,
         att.attendance_status,
         c.id AS certificate_id,
         c.certificate_code
       FROM event_applications ea
       JOIN events e
         ON e.id = ea.event_id AND e.tenant_id = ea.tenant_id
       LEFT JOIN role_assignments ra
         ON ra.event_id = ea.event_id AND ra.volunteer_id = ea.volunteer_id AND ra.tenant_id = ea.tenant_id
       LEFT JOIN attendance att
         ON att.event_id = ea.event_id AND att.volunteer_id = ea.volunteer_id AND att.tenant_id = ea.tenant_id
       LEFT JOIN certificates c
         ON c.event_id = ea.event_id AND c.volunteer_id = ea.volunteer_id AND c.tenant_id = ea.tenant_id
       WHERE ea.tenant_id = $1 AND ea.volunteer_id = $2
       ORDER BY e.event_date DESC, ea.created_at DESC`,
      [tenantId, userId]
    );
    return res.rows;
  }

  async getAdminDashboardStats(tenantId: string): Promise<AdminDashboardStats> {
    const res = await query<{
      total_volunteers: number;
      total_events: number;
      pending_applications: number;
      total_certificates: number;
    }>(
      `SELECT
         (SELECT COUNT(*)::int FROM users WHERE tenant_id = $1 AND role = 'VOLUNTEER') AS total_volunteers,
         (SELECT COUNT(*)::int FROM events WHERE tenant_id = $1) AS total_events,
         (SELECT COUNT(*)::int FROM event_applications WHERE tenant_id = $1 AND status = 'pending') AS pending_applications,
         (SELECT COUNT(*)::int FROM certificates WHERE tenant_id = $1) AS total_certificates`,
      [tenantId]
    );
    const row = res.rows[0];
    return {
      totalVolunteers: row?.total_volunteers ?? 0,
      totalEvents: row?.total_events ?? 0,
      pendingApplications: row?.pending_applications ?? 0,
      totalCertificates: row?.total_certificates ?? 0,
    };
  }

  async getVolunteerDashboardStats(
    volunteerId: string,
    tenantId: string
  ): Promise<VolunteerDashboardStats> {
    const res = await query<{
      total_applications: number;
      approved_applications: number;
      pending_applications: number;
      total_certificates: number;
    }>(
      `SELECT
         (SELECT COUNT(*)::int FROM event_applications WHERE tenant_id = $1 AND volunteer_id = $2) AS total_applications,
         (SELECT COUNT(*)::int FROM event_applications WHERE tenant_id = $1 AND volunteer_id = $2 AND status = 'approved') AS approved_applications,
         (SELECT COUNT(*)::int FROM event_applications WHERE tenant_id = $1 AND volunteer_id = $2 AND status = 'pending') AS pending_applications,
         (SELECT COUNT(*)::int FROM certificates WHERE tenant_id = $1 AND volunteer_id = $2) AS total_certificates`,
      [tenantId, volunteerId]
    );
    const row = res.rows[0];
    return {
      totalApplications: row?.total_applications ?? 0,
      approvedApplications: row?.approved_applications ?? 0,
      pendingApplications: row?.pending_applications ?? 0,
      totalCertificates: row?.total_certificates ?? 0,
    };
  }
}
