import { query } from '../../config/database.js';

export interface EventRow {
  id: string;
  tenant_id: string;
  created_by: string | null;
  event_name: string;
  event_date: Date;
  start_at: Date | null;
  end_at: Date | null;
  status?: string;
  derived_status?: 'UPCOMING' | 'ONGOING' | 'COMPLETED';
  venue: string;
  description: string;
  required_volunteers: number;
  created_at: Date;
  updated_at: Date;
  approved_count?: number;
  applications_count?: number;
  certificates_count?: number;
  my_application_status?: string | null;
}

export interface EventVolunteerRow {
  application_id: string;
  volunteer_id: string;
  volunteer_name: string;
  volunteer_email: string;
  volunteer_phone: string | null;
  volunteer_department: string | null;
  application_status: string;
  role_name: string | null;
  attendance_status: string | null;
  applied_at: Date;
}

export class EventsRepository {
  async listInTenant(input: {
    tenantId: string;
    volunteerId?: string;
    page: number;
    limit: number;
    search?: string;
    upcomingOnly?: boolean;
    sortBy: 'event_date' | 'created_at' | 'event_name';
    sortOrder: 'asc' | 'desc';
  }): Promise<{ rows: EventRow[]; total: number }> {
    const conditions: string[] = ['e.tenant_id = $1'];
    const params: unknown[] = [input.tenantId];

    if (input.search) {
      params.push(`%${input.search}%`);
      conditions.push(`(e.event_name ILIKE $${params.length} OR e.venue ILIKE $${params.length})`);
    }
    if (input.upcomingOnly) {
      conditions.push(`e.event_date >= CURRENT_DATE`);
    }

    const whereSql = conditions.join(' AND ');
    const orderCol =
      input.sortBy === 'event_date'
        ? 'e.event_date'
        : input.sortBy === 'event_name'
          ? 'e.event_name'
          : 'e.created_at';
    const orderDir = input.sortOrder === 'asc' ? 'ASC' : 'DESC';

    const countRes = await query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM events e WHERE ${whereSql}`,
      params
    );
    const total = countRes.rows[0]?.total ?? 0;

    const offset = (input.page - 1) * input.limit;
    const volunteerParamIdx = input.volunteerId ? params.length + 1 : null;
    const listParams = input.volunteerId
      ? [...params, input.volunteerId, input.limit, offset]
      : [...params, input.limit, offset];

    const myStatusSelect = volunteerParamIdx
      ? `, MAX(CASE WHEN ea.volunteer_id = $${volunteerParamIdx} THEN ea.status ELSE NULL END) AS my_application_status`
      : '';

    const limitParamIdx = listParams.length - 1;
    const offsetParamIdx = listParams.length;

    const listRes = await query<EventRow>(
      `SELECT
         e.*,
         COUNT(DISTINCT ea.id) FILTER (WHERE ea.status = 'approved')::int AS approved_count,
         COUNT(DISTINCT ea.id)::int AS applications_count,
         COUNT(DISTINCT c.id)::int AS certificates_count
         ${myStatusSelect}
       FROM events e
       LEFT JOIN event_applications ea
         ON ea.event_id = e.id AND ea.tenant_id = e.tenant_id
       LEFT JOIN certificates c
         ON c.event_id = e.id
       WHERE ${whereSql}
       GROUP BY e.id
       ORDER BY ${orderCol} ${orderDir}
       LIMIT $${limitParamIdx} OFFSET $${offsetParamIdx}`,
      listParams
    );

    return { rows: listRes.rows, total };
  }

  async findByIdInTenant(
    eventId: string,
    tenantId: string,
    volunteerId?: string
  ): Promise<EventRow | null> {
    const params: unknown[] = volunteerId ? [eventId, tenantId, volunteerId] : [eventId, tenantId];
    const myStatusSelect = volunteerId
      ? `, MAX(CASE WHEN ea.volunteer_id = $3 THEN ea.status ELSE NULL END) AS my_application_status`
      : '';

    const res = await query<EventRow>(
      `SELECT
         e.*,
         COUNT(DISTINCT ea.id) FILTER (WHERE ea.status = 'approved')::int AS approved_count,
         COUNT(DISTINCT ea.id)::int AS applications_count
         ${myStatusSelect}
       FROM events e
       LEFT JOIN event_applications ea
         ON ea.event_id = e.id AND ea.tenant_id = e.tenant_id
       WHERE e.id = $1 AND e.tenant_id = $2
       GROUP BY e.id
       LIMIT 1`,
      params
    );
    return res.rows[0] ?? null;
  }

  async create(input: {
    tenantId: string;
    createdBy: string;
    eventName: string;
    eventDate: string;
    startAt?: Date | null;
    endAt?: Date | null;
    venue: string;
    description: string;
    requiredVolunteers: number;
  }): Promise<EventRow> {
    const res = await query<EventRow>(
      `INSERT INTO events (tenant_id, created_by, event_name, event_date, start_at, end_at, venue, description, required_volunteers)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       RETURNING *`,
      [
        input.tenantId,
        input.createdBy,
        input.eventName,
        input.eventDate,
        input.startAt ? input.startAt.toISOString() : null,
        input.endAt ? input.endAt.toISOString() : null,
        input.venue,
        input.description,
        input.requiredVolunteers,
      ]
    );
    return res.rows[0];
  }

  async updateInTenant(
    eventId: string,
    tenantId: string,
    input: Partial<{
      eventName: string;
      eventDate: string;
      startAt: Date | null;
      endAt: Date | null;
      venue: string;
      description: string;
      requiredVolunteers: number;
    }>
  ): Promise<EventRow | null> {
    const fields: string[] = [];
    const params: unknown[] = [];

    if (input.eventName !== undefined) {
      params.push(input.eventName);
      fields.push(`event_name = $${params.length}`);
    }
    if (input.eventDate !== undefined) {
      params.push(input.eventDate);
      fields.push(`event_date = $${params.length}`);
    }
    if (input.startAt !== undefined) {
      params.push(input.startAt ? input.startAt.toISOString() : null);
      fields.push(`start_at = $${params.length}`);
    }
    if (input.endAt !== undefined) {
      params.push(input.endAt ? input.endAt.toISOString() : null);
      fields.push(`end_at = $${params.length}`);
    }
    if (input.venue !== undefined) {
      params.push(input.venue);
      fields.push(`venue = $${params.length}`);
    }
    if (input.description !== undefined) {
      params.push(input.description);
      fields.push(`description = $${params.length}`);
    }
    if (input.requiredVolunteers !== undefined) {
      params.push(input.requiredVolunteers);
      fields.push(`required_volunteers = $${params.length}`);
    }

    if (fields.length === 0) {
      return this.findByIdInTenant(eventId, tenantId);
    }

    fields.push('updated_at = NOW()');
    params.push(eventId, tenantId);

    const res = await query<EventRow>(
      `UPDATE events
       SET ${fields.join(', ')}
       WHERE id = $${params.length - 1} AND tenant_id = $${params.length}
       RETURNING *`,
      params
    );
    return res.rows[0] ?? null;
  }

  async deleteInTenant(eventId: string, tenantId: string): Promise<boolean> {
    const res = await query(`DELETE FROM events WHERE id = $1 AND tenant_id = $2`, [
      eventId,
      tenantId,
    ]);
    return (res.rowCount ?? 0) > 0;
  }

  async listEventVolunteers(eventId: string, tenantId: string): Promise<EventVolunteerRow[]> {
    const res = await query<EventVolunteerRow>(
      `SELECT
         ea.id AS application_id,
         u.id AS volunteer_id,
         u.name AS volunteer_name,
         u.email AS volunteer_email,
         u.phone AS volunteer_phone,
         u.department AS volunteer_department,
         ea.status AS application_status,
         ra.role_name,
         att.attendance_status,
         ea.created_at AS applied_at
       FROM event_applications ea
       JOIN users u
         ON u.id = ea.volunteer_id AND u.tenant_id = ea.tenant_id
       LEFT JOIN role_assignments ra
         ON ra.event_id = ea.event_id AND ra.volunteer_id = ea.volunteer_id AND ra.tenant_id = ea.tenant_id
       LEFT JOIN attendance att
         ON att.event_id = ea.event_id AND att.volunteer_id = ea.volunteer_id AND att.tenant_id = ea.tenant_id
       WHERE ea.event_id = $1 AND ea.tenant_id = $2
       ORDER BY ea.created_at DESC`,
      [eventId, tenantId]
    );
    return res.rows;
  }
}
