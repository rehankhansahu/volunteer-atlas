import { query } from '../../config/database.js';
import type { ApplicationStatus } from '../../domain/constants.js';

export interface ApplicationRow {
  id: string;
  tenant_id: string;
  volunteer_id: string;
  event_id: string;
  status: ApplicationStatus;
  reviewed_by: string | null;
  reviewed_at: Date | null;
  created_at: Date;
  updated_at: Date;
  volunteer_name?: string;
  volunteer_email?: string;
  volunteer_department?: string | null;
  event_name?: string;
  event_date?: Date;
  venue?: string;
}

export class ApplicationsRepository {
  async findByIdAnyTenant(id: string): Promise<ApplicationRow | null> {
    const res = await query<ApplicationRow>(
      `SELECT * FROM event_applications WHERE id = $1 LIMIT 1`,
      [id]
    );
    return res.rows[0] ?? null;
  }

  async findByIdInTenant(id: string, tenantId: string): Promise<ApplicationRow | null> {
    const res = await query<ApplicationRow>(
      `SELECT
         ea.*,
         u.name AS volunteer_name,
         u.email AS volunteer_email,
         u.department AS volunteer_department,
         e.event_name,
         e.event_date,
         e.venue
       FROM event_applications ea
       JOIN users u ON u.id = ea.volunteer_id AND u.tenant_id = ea.tenant_id
       JOIN events e ON e.id = ea.event_id AND e.tenant_id = ea.tenant_id
       WHERE ea.id = $1 AND ea.tenant_id = $2
       LIMIT 1`,
      [id, tenantId]
    );
    return res.rows[0] ?? null;
  }

  async findByVolunteerAndEvent(
    tenantId: string,
    volunteerId: string,
    eventId: string
  ): Promise<ApplicationRow | null> {
    const res = await query<ApplicationRow>(
      `SELECT * FROM event_applications
       WHERE tenant_id = $1 AND volunteer_id = $2 AND event_id = $3
       LIMIT 1`,
      [tenantId, volunteerId, eventId]
    );
    return res.rows[0] ?? null;
  }

  async listInTenant(input: {
    tenantId: string;
    volunteerId?: string;
    eventId?: string;
    status?: ApplicationStatus;
    search?: string;
    page: number;
    limit: number;
    sortOrder: 'asc' | 'desc';
  }): Promise<{ rows: ApplicationRow[]; total: number }> {
    const conditions: string[] = ['ea.tenant_id = $1'];
    const params: unknown[] = [input.tenantId];

    if (input.volunteerId) {
      params.push(input.volunteerId);
      conditions.push(`ea.volunteer_id = $${params.length}`);
    }
    if (input.eventId) {
      params.push(input.eventId);
      conditions.push(`ea.event_id = $${params.length}`);
    }
    if (input.status) {
      params.push(input.status);
      conditions.push(`ea.status = $${params.length}`);
    }
    if (input.search) {
      params.push(`%${input.search}%`);
      conditions.push(`(u.name ILIKE $${params.length} OR e.event_name ILIKE $${params.length})`);
    }

    const whereSql = conditions.join(' AND ');
    const orderDir = input.sortOrder === 'asc' ? 'ASC' : 'DESC';

    const countRes = await query<{ total: number }>(
      `SELECT COUNT(*)::int AS total
       FROM event_applications ea
       JOIN users u ON u.id = ea.volunteer_id AND u.tenant_id = ea.tenant_id
       JOIN events e ON e.id = ea.event_id AND e.tenant_id = ea.tenant_id
       WHERE ${whereSql}`,
      params
    );
    const total = countRes.rows[0]?.total ?? 0;

    const offset = (input.page - 1) * input.limit;
    const listParams = [...params, input.limit, offset];
    const listRes = await query<ApplicationRow>(
      `SELECT
         ea.*,
         u.name AS volunteer_name,
         u.email AS volunteer_email,
         u.department AS volunteer_department,
         e.event_name,
         e.event_date,
         e.venue
       FROM event_applications ea
       JOIN users u ON u.id = ea.volunteer_id AND u.tenant_id = ea.tenant_id
       JOIN events e ON e.id = ea.event_id AND e.tenant_id = ea.tenant_id
       WHERE ${whereSql}
       ORDER BY ea.created_at ${orderDir}
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );

    return { rows: listRes.rows, total };
  }

  async create(input: {
    tenantId: string;
    volunteerId: string;
    eventId: string;
  }): Promise<ApplicationRow> {
    const res = await query<ApplicationRow>(
      `INSERT INTO event_applications (tenant_id, volunteer_id, event_id, status)
       VALUES ($1, $2, $3, 'pending')
       RETURNING *`,
      [input.tenantId, input.volunteerId, input.eventId]
    );
    return res.rows[0];
  }

  async updateStatusInTenant(input: {
    id: string;
    tenantId: string;
    status: 'approved' | 'rejected';
    reviewedBy: string;
  }): Promise<ApplicationRow | null> {
    const res = await query<ApplicationRow>(
      `UPDATE event_applications
       SET status = $3, reviewed_by = $4, reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2
       RETURNING *`,
      [input.id, input.tenantId, input.status, input.reviewedBy]
    );
    return res.rows[0] ?? null;
  }
}
