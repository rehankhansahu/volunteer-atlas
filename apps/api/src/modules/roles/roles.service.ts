import { query } from '../../config/database.js';
import { VOLUNTEER_ROLES, type VolunteerRoleName } from '../../domain/constants.js';
import { emitRoleAssigned } from '../../sockets/socket.emitter.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { EventsRepository } from '../events/events.repository.js';
import { createNotification } from '../notifications/notifications.service.js';
import {
  RolesRepository,
  type ApprovedVolunteerRoleRow,
  type RoleAssignmentRow,
} from './roles.repository.js';

export class RolesService {
  constructor(
    private readonly repo = new RolesRepository(),
    private readonly eventsRepo = new EventsRepository()
  ) {}

  async listRoles(input: {
    tenantId: string;
    volunteerId?: string;
    eventId?: string;
  }): Promise<RoleAssignmentRow[]> {
    return this.repo.listInTenant(input);
  }

  async getEventRoleForm(
    eventId: string,
    tenantId: string
  ): Promise<{
    event: Awaited<ReturnType<EventsRepository['findByIdInTenant']>>;
    volunteers: ApprovedVolunteerRoleRow[];
    availableRoles: readonly string[];
  }> {
    const event = await this.eventsRepo.findByIdInTenant(eventId, tenantId);
    if (!event) {
      throw notFound('Event not found in this organization');
    }
    const volunteers = await this.repo.listEventApprovedWithRoles(eventId, tenantId);
    return { event, volunteers, availableRoles: VOLUNTEER_ROLES };
  }

  async assignRolesForEvent(input: {
    tenantId: string;
    eventId: string;
    assignedBy: string;
    assignments: Array<{ volunteerId: string; roleName: VolunteerRoleName }>;
  }): Promise<RoleAssignmentRow[]> {
    const event = await this.eventsRepo.findByIdInTenant(input.eventId, input.tenantId);
    if (!event) {
      throw notFound('Event not found in this organization');
    }

    const volunteerIds = input.assignments.map((a) => a.volunteerId);
    const approvedRes = await query<{ volunteer_id: string }>(
      `SELECT volunteer_id FROM event_applications
       WHERE tenant_id = $1 AND event_id = $2 AND status = 'approved' AND volunteer_id = ANY($3::uuid[])`,
      [input.tenantId, input.eventId, volunteerIds]
    );
    const approvedSet = new Set(approvedRes.rows.map((r) => r.volunteer_id));
    for (const vid of volunteerIds) {
      if (!approvedSet.has(vid)) {
        throw badRequest(`Volunteer ${vid} is not approved for this event in your organization`);
      }
    }

    const saved = await this.repo.upsertRolesForEvent(input);
    for (const row of saved) {
      emitRoleAssigned({
        tenantId: row.tenant_id,
        eventId: row.event_id,
        volunteerId: row.volunteer_id,
        roleName: row.role_name,
        updatedAt: new Date(row.updated_at).toISOString(),
      });
      void createNotification({
        tenantId: row.tenant_id,
        userId: row.volunteer_id,
        type: 'ROLE_ASSIGNED',
        title: 'Role Assigned',
        body: `You have been assigned "${row.role_name}" for "${event.event_name}".`,
        link: '/volunteer/roles',
      });
    }
    return saved;
  }
}
