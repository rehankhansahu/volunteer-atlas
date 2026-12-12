import { query } from '../../config/database.js';
import type { AttendanceStatus } from '../../domain/constants.js';
import { emitAttendanceUpdated } from '../../sockets/socket.emitter.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { EventsRepository } from '../events/events.repository.js';
import {
  AttendanceRepository,
  type ApprovedVolunteerAttendanceRow,
  type AttendanceRow,
} from './attendance.repository.js';

export class AttendanceService {
  constructor(
    private readonly repo = new AttendanceRepository(),
    private readonly eventsRepo = new EventsRepository()
  ) {}

  async listAttendance(input: {
    tenantId: string;
    volunteerId?: string;
    eventId?: string;
  }): Promise<AttendanceRow[]> {
    return this.repo.listInTenant(input);
  }

  async getEventAttendanceForm(
    eventId: string,
    tenantId: string
  ): Promise<{
    event: Awaited<ReturnType<EventsRepository['findByIdInTenant']>>;
    volunteers: ApprovedVolunteerAttendanceRow[];
  }> {
    const event = await this.eventsRepo.findByIdInTenant(eventId, tenantId);
    if (!event) {
      throw notFound('Event not found in this organization');
    }
    const volunteers = await this.repo.listEventApprovedWithAttendance(eventId, tenantId);
    return { event, volunteers };
  }

  async saveEventAttendance(input: {
    tenantId: string;
    eventId: string;
    markedBy: string;
    records: Array<{ volunteerId: string; status: AttendanceStatus }>;
  }): Promise<AttendanceRow[]> {
    const event = await this.eventsRepo.findByIdInTenant(input.eventId, input.tenantId);
    if (!event) {
      throw notFound('Event not found in this organization');
    }

    const volunteerIds = input.records.map((r) => r.volunteerId);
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

    const saved = await this.repo.upsertAttendanceForEvent(input);
    for (const row of saved) {
      emitAttendanceUpdated({
        tenantId: row.tenant_id,
        eventId: row.event_id,
        volunteerId: row.volunteer_id,
        attendanceStatus: row.attendance_status,
        updatedAt: new Date(row.updated_at).toISOString(),
      });
    }
    return saved;
  }
}
