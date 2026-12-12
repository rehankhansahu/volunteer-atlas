import { query, withTransaction } from '../../config/database.js';
import type { AttendanceStatus } from '../../domain/constants.js';

export interface AttendanceRow {
  id: string;
  tenant_id: string;
  volunteer_id: string;
  event_id: string;
  attendance_status: AttendanceStatus;
  marked_by: string | null;
  created_at: Date;
  updated_at: Date;
  volunteer_name?: string;
  volunteer_email?: string;
  event_name?: string;
  event_date?: Date;
  venue?: string;
}

export interface ApprovedVolunteerAttendanceRow {
  volunteer_id: string;
  volunteer_name: string;
  volunteer_email: string;
  volunteer_department: string | null;
  attendance_status: AttendanceStatus | null;
}

export class AttendanceRepository {
  async listInTenant(input: {
    tenantId: string;
    volunteerId?: string;
    eventId?: string;
  }): Promise<AttendanceRow[]> {
    const conditions: string[] = ['a.tenant_id = $1'];
    const params: unknown[] = [input.tenantId];

    if (input.volunteerId) {
      params.push(input.volunteerId);
      conditions.push(`a.volunteer_id = $${params.length}`);
    }
    if (input.eventId) {
      params.push(input.eventId);
      conditions.push(`a.event_id = $${params.length}`);
    }

    const res = await query<AttendanceRow>(
      `SELECT
         a.*,
         u.name AS volunteer_name,
         u.email AS volunteer_email,
         e.event_name,
         e.event_date,
         e.venue
       FROM attendance a
       JOIN users u ON u.id = a.volunteer_id AND u.tenant_id = a.tenant_id
       JOIN events e ON e.id = a.event_id AND e.tenant_id = a.tenant_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY e.event_date DESC, a.created_at DESC`,
      params
    );
    return res.rows;
  }

  async listEventApprovedWithAttendance(
    eventId: string,
    tenantId: string
  ): Promise<ApprovedVolunteerAttendanceRow[]> {
    const res = await query<ApprovedVolunteerAttendanceRow>(
      `SELECT
         u.id AS volunteer_id,
         u.name AS volunteer_name,
         u.email AS volunteer_email,
         u.department AS volunteer_department,
         a.attendance_status
       FROM event_applications ea
       JOIN users u ON u.id = ea.volunteer_id AND u.tenant_id = ea.tenant_id
       LEFT JOIN attendance a
         ON a.event_id = ea.event_id AND a.volunteer_id = ea.volunteer_id AND a.tenant_id = ea.tenant_id
       WHERE ea.tenant_id = $1 AND ea.event_id = $2 AND ea.status = 'approved'
       ORDER BY u.name ASC`,
      [tenantId, eventId]
    );
    return res.rows;
  }

  async upsertAttendanceForEvent(input: {
    tenantId: string;
    eventId: string;
    markedBy: string;
    records: Array<{ volunteerId: string; status: AttendanceStatus }>;
  }): Promise<AttendanceRow[]> {
    return withTransaction(async (client) => {
      const saved: AttendanceRow[] = [];
      for (const item of input.records) {
        const res = await client.query<AttendanceRow>(
          `INSERT INTO attendance (tenant_id, volunteer_id, event_id, attendance_status, marked_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (tenant_id, volunteer_id, event_id) DO UPDATE
             SET attendance_status = EXCLUDED.attendance_status,
                 marked_by = EXCLUDED.marked_by,
                 updated_at = NOW()
           RETURNING *`,
          [input.tenantId, item.volunteerId, input.eventId, item.status, input.markedBy]
        );
        saved.push(res.rows[0]);
      }
      return saved;
    });
  }
}
