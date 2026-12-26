import QRCode from 'qrcode';
import { invalidateTenantDashboardCache } from '../../cache/cache-keys.js';
import { query } from '../../config/database.js';
import { loadEnv } from '../../config/env.js';
import type { AttendanceStatus } from '../../domain/constants.js';
import { publishAuditEvent } from '../../kafka/kafka.producer.js';
import { emitAttendanceUpdated } from '../../sockets/socket.emitter.js';
import { badRequest, forbidden, notFound } from '../../utils/errors.js';
import { isWithinQrCheckInWindow } from '../../utils/event-time.js';
import { signEventCheckInToken, verifyEventCheckInToken } from '../../utils/jwt.js';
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
    await invalidateTenantDashboardCache(input.tenantId);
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

  async getEventCheckInQr(input: { tenantId: string; eventId: string }): Promise<{
    eventId: string;
    eventName: string;
    eventDate: Date | string;
    venue: string;
    token: string;
    checkinUrl: string;
    qrDataUrl: string;
    expiresInHours: number;
  }> {
    const event = await this.eventsRepo.findByIdInTenant(input.eventId, input.tenantId);
    if (!event) {
      throw notFound('Event not found in this organization');
    }

    const token = signEventCheckInToken({ tenantId: input.tenantId, eventId: input.eventId });
    const baseFrontend = loadEnv().FRONTEND_URL.replace(/\/+$/, '');
    const checkinUrl = `${baseFrontend}/volunteer/check-in?token=${encodeURIComponent(token)}`;
    const qrDataUrl = await QRCode.toDataURL(checkinUrl, {
      width: 260,
      margin: 2,
      color: { dark: '#1a365d', light: '#ffffff' },
    });

    return {
      eventId: event.id,
      eventName: event.event_name,
      eventDate: event.event_date,
      venue: event.venue,
      token,
      checkinUrl,
      qrDataUrl,
      expiresInHours: 12,
    };
  }

  async checkInWithQrToken(input: {
    tenantId: string;
    volunteerId: string;
    token: string;
    requestId?: string;
    enforceWindow?: boolean;
  }): Promise<{
    eventId: string;
    eventName: string;
    volunteerId: string;
    attendanceStatus: 'present';
    checkedInAt: string;
  }> {
    const { tenantId: tokenTenantId, eventId } = verifyEventCheckInToken(input.token.trim());
    if (tokenTenantId !== input.tenantId) {
      throw forbidden(
        'Cross-tenant check-in denied: this QR code belongs to another organization',
        'CROSS_TENANT_ACCESS_DENIED'
      );
    }

    const event = await this.eventsRepo.findByIdInTenant(eventId, input.tenantId);
    if (!event) {
      throw notFound('Event not found in this organization');
    }

    const shouldEnforceWindow = input.enforceWindow ?? process.env.NODE_ENV !== 'test';
    if (shouldEnforceWindow) {
      const windowCheck = isWithinQrCheckInWindow(event.start_at, event.end_at);
      if (!windowCheck.allowed) {
        throw forbidden(
          windowCheck.reason ??
            'QR check-in is only available from 30 minutes before start until end.',
          'QR_CHECKIN_OUTSIDE_WINDOW'
        );
      }
    }

    const approvedRes = await query<{ id: string }>(
      `SELECT id FROM event_applications
       WHERE tenant_id = $1 AND event_id = $2 AND volunteer_id = $3 AND status = 'approved'
       LIMIT 1`,
      [input.tenantId, eventId, input.volunteerId]
    );
    if (!approvedRes.rows[0]) {
      throw forbidden(
        'Only approved volunteers for this event can check in via QR code',
        'NOT_APPROVED_FOR_EVENT'
      );
    }

    const saved = await this.repo.upsertAttendanceForEvent({
      tenantId: input.tenantId,
      eventId,
      markedBy: input.volunteerId,
      records: [{ volunteerId: input.volunteerId, status: 'present' }],
    });

    await invalidateTenantDashboardCache(input.tenantId);
    const updatedAt = new Date(saved[0]?.updated_at ?? Date.now()).toISOString();

    emitAttendanceUpdated({
      tenantId: input.tenantId,
      eventId,
      volunteerId: input.volunteerId,
      attendanceStatus: 'present',
      updatedAt,
    });

    await publishAuditEvent({
      tenantId: input.tenantId,
      actorUserId: input.volunteerId,
      action: 'ATTENDANCE_QR_CHECKIN',
      entityType: 'event',
      entityId: eventId,
      metadata: { eventName: event.event_name, mode: 'qr_token' },
      requestId: input.requestId,
      timestamp: updatedAt,
    });

    return {
      eventId,
      eventName: event.event_name,
      volunteerId: input.volunteerId,
      attendanceStatus: 'present',
      checkedInAt: updatedAt,
    };
  }
}
