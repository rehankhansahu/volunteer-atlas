import { query } from '../../config/database.js';

export interface EligiblePastVolunteerRow {
  volunteer_id: string;
  volunteer_name: string;
  volunteer_email: string;
  completed_events_count: number;
  last_event_name: string;
}

export interface EventInvitationRow {
  id: string;
  tenant_id: string;
  event_id: string;
  volunteer_id: string;
  volunteer_name?: string;
  status: 'QUEUED' | 'SENT' | 'FAILED' | 'OPENED' | 'APPLIED' | 'UNSUBSCRIBED';
  sent_at: string | null;
  applied_at: string | null;
  created_at: string;
}

export class InvitationsRepository {
  async countEligiblePastVolunteers(tenantId: string, eventId?: string): Promise<number> {
    if (eventId) {
      const res = await query<{ cnt: number }>(
        `SELECT COUNT(DISTINCT u.id)::int AS cnt
         FROM users u
         JOIN attendance a ON a.volunteer_id = u.id AND a.tenant_id = u.tenant_id AND a.attendance_status = 'present'
         JOIN events pe ON pe.id = a.event_id AND pe.tenant_id = u.tenant_id
           AND (pe.status = 'COMPLETED' OR pe.event_date < CURRENT_DATE)
         WHERE u.tenant_id = $1
           AND u.role = 'VOLUNTEER'
           AND u.is_active = TRUE
           AND u.invitations_opt_out = FALSE
           AND NOT EXISTS (
             SELECT 1 FROM event_applications ea
             WHERE ea.tenant_id = $1 AND ea.event_id = $2 AND ea.volunteer_id = u.id
           )
           AND NOT EXISTS (
             SELECT 1 FROM event_invitations ei
             WHERE ei.tenant_id = $1 AND ei.event_id = $2 AND ei.volunteer_id = u.id
           )`,
        [tenantId, eventId]
      );
      return res.rows[0]?.cnt ?? 0;
    }

    const res = await query<{ cnt: number }>(
      `SELECT COUNT(DISTINCT u.id)::int AS cnt
       FROM users u
       JOIN attendance a ON a.volunteer_id = u.id AND a.tenant_id = u.tenant_id AND a.attendance_status = 'present'
       JOIN events pe ON pe.id = a.event_id AND pe.tenant_id = u.tenant_id
         AND (pe.status = 'COMPLETED' OR pe.event_date < CURRENT_DATE)
       WHERE u.tenant_id = $1
         AND u.role = 'VOLUNTEER'
         AND u.is_active = TRUE
         AND u.invitations_opt_out = FALSE`,
      [tenantId]
    );
    return res.rows[0]?.cnt ?? 0;
  }

  async findEligiblePastVolunteers(
    tenantId: string,
    eventId: string
  ): Promise<EligiblePastVolunteerRow[]> {
    const res = await query<EligiblePastVolunteerRow>(
      `SELECT u.id AS volunteer_id,
              u.name AS volunteer_name,
              u.email AS volunteer_email,
              COUNT(DISTINCT pe.id)::int AS completed_events_count,
              (
                SELECT pe2.event_name
                FROM attendance a2
                JOIN events pe2 ON pe2.id = a2.event_id AND pe2.tenant_id = a2.tenant_id
                WHERE a2.tenant_id = $1
                  AND a2.volunteer_id = u.id
                  AND a2.attendance_status = 'present'
                  AND (pe2.status = 'COMPLETED' OR pe2.event_date < CURRENT_DATE)
                ORDER BY pe2.event_date DESC
                LIMIT 1
              ) AS last_event_name
       FROM users u
       JOIN attendance a ON a.volunteer_id = u.id AND a.tenant_id = u.tenant_id AND a.attendance_status = 'present'
       JOIN events pe ON pe.id = a.event_id AND pe.tenant_id = u.tenant_id
         AND (pe.status = 'COMPLETED' OR pe.event_date < CURRENT_DATE)
       WHERE u.tenant_id = $1
         AND u.role = 'VOLUNTEER'
         AND u.is_active = TRUE
         AND u.invitations_opt_out = FALSE
         AND NOT EXISTS (
           SELECT 1 FROM event_applications ea
           WHERE ea.tenant_id = $1 AND ea.event_id = $2 AND ea.volunteer_id = u.id
         )
         AND NOT EXISTS (
           SELECT 1 FROM event_invitations ei
           WHERE ei.tenant_id = $1 AND ei.event_id = $2 AND ei.volunteer_id = u.id
         )
       GROUP BY u.id, u.name, u.email`,
      [tenantId, eventId]
    );
    return res.rows;
  }

  async insertQueuedInvitation(
    tenantId: string,
    eventId: string,
    volunteerId: string
  ): Promise<string | null> {
    const res = await query<{ id: string }>(
      `INSERT INTO event_invitations (tenant_id, event_id, volunteer_id, status)
       VALUES ($1, $2, $3, 'QUEUED')
       ON CONFLICT (event_id, volunteer_id) DO NOTHING
       RETURNING id`,
      [tenantId, eventId, volunteerId]
    );
    return res.rows[0]?.id ?? null;
  }

  async listQueuedForEvent(
    tenantId: string,
    eventId: string,
    limit: number
  ): Promise<
    Array<{
      invitation_id: string;
      volunteer_id: string;
      volunteer_name: string;
      volunteer_email: string;
      completed_events_count: number;
      last_event_name: string;
    }>
  > {
    const res = await query<{
      invitation_id: string;
      volunteer_id: string;
      volunteer_name: string;
      volunteer_email: string;
      completed_events_count: number;
      last_event_name: string;
    }>(
      `SELECT ei.id AS invitation_id,
              u.id AS volunteer_id,
              u.name AS volunteer_name,
              u.email AS volunteer_email,
              COALESCE((
                SELECT COUNT(DISTINCT pe.id)::int
                FROM attendance a
                JOIN events pe ON pe.id = a.event_id AND pe.tenant_id = a.tenant_id
                WHERE a.tenant_id = $1 AND a.volunteer_id = u.id AND a.attendance_status = 'present'
                  AND (pe.status = 'COMPLETED' OR pe.event_date < CURRENT_DATE)
              ), 1) AS completed_events_count,
              COALESCE((
                SELECT pe2.event_name
                FROM attendance a2
                JOIN events pe2 ON pe2.id = a2.event_id AND pe2.tenant_id = a2.tenant_id
                WHERE a2.tenant_id = $1 AND a2.volunteer_id = u.id AND a2.attendance_status = 'present'
                  AND (pe2.status = 'COMPLETED' OR pe2.event_date < CURRENT_DATE)
                ORDER BY pe2.event_date DESC
                LIMIT 1
              ), 'Previous Event') AS last_event_name
       FROM event_invitations ei
       JOIN users u ON u.id = ei.volunteer_id AND u.tenant_id = ei.tenant_id
       WHERE ei.tenant_id = $1
         AND ei.event_id = $2
         AND ei.status = 'QUEUED'
         AND u.is_active = TRUE
         AND u.invitations_opt_out = FALSE
       ORDER BY ei.created_at ASC
       LIMIT $3`,
      [tenantId, eventId, limit]
    );
    return res.rows;
  }

  async listByEvent(tenantId: string, eventId: string): Promise<EventInvitationRow[]> {
    const res = await query<EventInvitationRow>(
      `SELECT ei.id, ei.tenant_id, ei.event_id, ei.volunteer_id, u.name AS volunteer_name,
              ei.status, ei.sent_at, ei.applied_at, ei.created_at
       FROM event_invitations ei
       JOIN users u ON u.id = ei.volunteer_id
       WHERE ei.tenant_id = $1 AND ei.event_id = $2
       ORDER BY ei.created_at DESC`,
      [tenantId, eventId]
    );
    return res.rows;
  }

  async markOpened(invitationId: string, tenantId: string, volunteerId: string): Promise<boolean> {
    const res = await query(
      `UPDATE event_invitations
       SET status = CASE WHEN status IN ('QUEUED', 'SENT') THEN 'OPENED' ELSE status END,
           updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2 AND volunteer_id = $3`,
      [invitationId, tenantId, volunteerId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async markAppliedIfInvited(
    tenantId: string,
    eventId: string,
    volunteerId: string
  ): Promise<void> {
    await query(
      `UPDATE event_invitations
       SET status = 'APPLIED', applied_at = NOW(), updated_at = NOW()
       WHERE tenant_id = $1 AND event_id = $2 AND volunteer_id = $3`,
      [tenantId, eventId, volunteerId]
    );
  }

  async optOutVolunteer(tenantId: string, volunteerId: string): Promise<boolean> {
    const res = await query(
      `UPDATE users
       SET invitations_opt_out = TRUE, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [volunteerId, tenantId]
    );
    await query(
      `UPDATE event_invitations
       SET status = 'UNSUBSCRIBED', updated_at = NOW()
       WHERE tenant_id = $1 AND volunteer_id = $2 AND status IN ('QUEUED', 'SENT', 'OPENED')`,
      [tenantId, volunteerId]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async getOptOutStatus(tenantId: string, volunteerId: string): Promise<boolean> {
    const res = await query<{ invitations_opt_out: boolean }>(
      `SELECT invitations_opt_out FROM users WHERE id = $1 AND tenant_id = $2 LIMIT 1`,
      [volunteerId, tenantId]
    );
    return Boolean(res.rows[0]?.invitations_opt_out);
  }

  async setOptOutStatus(tenantId: string, volunteerId: string, optOut: boolean): Promise<void> {
    await query(
      `UPDATE users
       SET invitations_opt_out = $3, updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [volunteerId, tenantId, optOut]
    );
  }
}
