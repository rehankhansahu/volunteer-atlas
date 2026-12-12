import { query, withTransaction } from '../../config/database.js';
import type { VolunteerRoleName } from '../../domain/constants.js';

export interface RoleAssignmentRow {
  id: string;
  tenant_id: string;
  volunteer_id: string;
  event_id: string;
  role_name: VolunteerRoleName;
  assigned_by: string | null;
  created_at: Date;
  updated_at: Date;
  volunteer_name?: string;
  volunteer_email?: string;
  event_name?: string;
  event_date?: Date;
  venue?: string;
}

export interface ApprovedVolunteerRoleRow {
  volunteer_id: string;
  volunteer_name: string;
  volunteer_email: string;
  volunteer_department: string | null;
  role_name: VolunteerRoleName | null;
}

export class RolesRepository {
  async listInTenant(input: {
    tenantId: string;
    volunteerId?: string;
    eventId?: string;
  }): Promise<RoleAssignmentRow[]> {
    const conditions: string[] = ['ra.tenant_id = $1'];
    const params: unknown[] = [input.tenantId];

    if (input.volunteerId) {
      params.push(input.volunteerId);
      conditions.push(`ra.volunteer_id = $${params.length}`);
    }
    if (input.eventId) {
      params.push(input.eventId);
      conditions.push(`ra.event_id = $${params.length}`);
    }

    const res = await query<RoleAssignmentRow>(
      `SELECT
         ra.*,
         u.name AS volunteer_name,
         u.email AS volunteer_email,
         e.event_name,
         e.event_date,
         e.venue
       FROM role_assignments ra
       JOIN users u ON u.id = ra.volunteer_id AND u.tenant_id = ra.tenant_id
       JOIN events e ON e.id = ra.event_id AND e.tenant_id = ra.tenant_id
       WHERE ${conditions.join(' AND ')}
       ORDER BY e.event_date DESC, ra.created_at DESC`,
      params
    );
    return res.rows;
  }

  async listEventApprovedWithRoles(
    eventId: string,
    tenantId: string
  ): Promise<ApprovedVolunteerRoleRow[]> {
    const res = await query<ApprovedVolunteerRoleRow>(
      `SELECT
         u.id AS volunteer_id,
         u.name AS volunteer_name,
         u.email AS volunteer_email,
         u.department AS volunteer_department,
         ra.role_name
       FROM event_applications ea
       JOIN users u ON u.id = ea.volunteer_id AND u.tenant_id = ea.tenant_id
       LEFT JOIN role_assignments ra
         ON ra.event_id = ea.event_id AND ra.volunteer_id = ea.volunteer_id AND ra.tenant_id = ea.tenant_id
       WHERE ea.tenant_id = $1 AND ea.event_id = $2 AND ea.status = 'approved'
       ORDER BY u.name ASC`,
      [tenantId, eventId]
    );
    return res.rows;
  }

  async upsertRolesForEvent(input: {
    tenantId: string;
    eventId: string;
    assignedBy: string;
    assignments: Array<{ volunteerId: string; roleName: VolunteerRoleName }>;
  }): Promise<RoleAssignmentRow[]> {
    return withTransaction(async (client) => {
      const saved: RoleAssignmentRow[] = [];
      for (const item of input.assignments) {
        const res = await client.query<RoleAssignmentRow>(
          `INSERT INTO role_assignments (tenant_id, volunteer_id, event_id, role_name, assigned_by)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (tenant_id, volunteer_id, event_id) DO UPDATE
             SET role_name = EXCLUDED.role_name,
                 assigned_by = EXCLUDED.assigned_by,
                 updated_at = NOW()
           RETURNING *`,
          [input.tenantId, item.volunteerId, input.eventId, item.roleName, input.assignedBy]
        );
        saved.push(res.rows[0]);
      }
      return saved;
    });
  }
}
