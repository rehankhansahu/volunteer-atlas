import { loadEnv } from '../../config/env.js';
import { publishAuditEvent, publishEmailEvent } from '../../kafka/kafka.producer.js';
import { getDailyEmailUsage, GLOBAL_DAILY_EMAIL_CAP } from '../../kafka/mailer.js';
import { badRequest, forbidden, notFound } from '../../utils/errors.js';
import { EventsRepository } from '../events/events.repository.js';
import { createNotification } from '../notifications/notifications.service.js';
import { InvitationsRepository } from './invitations.repository.js';
import {
  signInviteToken,
  signUnsubscribeToken,
  verifyInviteToken,
  verifyUnsubscribeToken,
} from './invitations.tokens.js';

export const PER_EVENT_INVITATION_CAP = 100;

export class InvitationsService {
  constructor(
    private readonly repo = new InvitationsRepository(),
    private readonly eventsRepo = new EventsRepository()
  ) {}

  async previewEligible(tenantId: string, eventId?: string) {
    const [eligibleCount, usage] = await Promise.all([
      this.repo.countEligiblePastVolunteers(tenantId, eventId),
      getDailyEmailUsage(),
    ]);

    const remainingDaily = Math.max(0, usage.cap - usage.count);
    const immediateEstimate = Math.min(eligibleCount, PER_EVENT_INVITATION_CAP, remainingDaily);

    return {
      eligibleCount,
      immediateEstimate,
      queuedEstimate: Math.max(0, eligibleCount - immediateEstimate),
      perEventCap: PER_EVENT_INVITATION_CAP,
      dailyUsed: usage.count,
      dailyCap: GLOBAL_DAILY_EMAIL_CAP,
    };
  }

  async sendForEvent(input: {
    tenantId: string;
    tenantName: string;
    eventId: string;
    actorUserId: string;
  }) {
    const event = await this.eventsRepo.findByIdInTenant(input.eventId, input.tenantId);
    if (!event) {
      throw notFound('Event not found in this organization');
    }

    const eligible = await this.repo.findEligiblePastVolunteers(input.tenantId, input.eventId);
    let newlyQueued = 0;
    for (const vol of eligible) {
      const id = await this.repo.insertQueuedInvitation(
        input.tenantId,
        input.eventId,
        vol.volunteer_id
      );
      if (id) newlyQueued += 1;
    }

    const usage = await getDailyEmailUsage();
    const remainingDaily = Math.max(0, usage.cap - usage.count);
    const dispatchLimit = Math.min(PER_EVENT_INVITATION_CAP, remainingDaily);

    const toDispatch =
      dispatchLimit > 0
        ? await this.repo.listQueuedForEvent(input.tenantId, input.eventId, dispatchLimit)
        : [];

    const env = loadEnv();
    const frontendBase = env.FRONTEND_URL.replace(/\/$/, '');
    const apiBase = frontendBase; // Next.js proxy or direct verify route

    const eventDateStr =
      (event.event_date as unknown) instanceof Date
        ? (event.event_date as unknown as Date).toISOString().slice(0, 10)
        : String(event.event_date).slice(0, 10);

    for (const item of toDispatch) {
      const inviteToken = signInviteToken({
        tenantId: input.tenantId,
        eventId: input.eventId,
        volunteerId: item.volunteer_id,
        invitationId: item.invitation_id,
        eventDate: eventDateStr,
      });
      const unsubToken = signUnsubscribeToken(input.tenantId, item.volunteer_id);

      const inviteUrl = `${frontendBase}/volunteer/events/${input.eventId}?invite=${encodeURIComponent(inviteToken)}`;
      const unsubscribeUrl = `${apiBase}/api/v1/invitations/unsubscribe?token=${encodeURIComponent(unsubToken)}`;

      void publishEmailEvent({
        type: 'EVENT_INVITATION',
        tenantId: input.tenantId,
        tenantName: input.tenantName,
        recipientEmail: item.volunteer_email,
        recipientName: item.volunteer_name,
        eventName: event.event_name,
        eventDate: eventDateStr,
        venue: event.venue,
        count: item.completed_events_count,
        lastEvent: item.last_event_name,
        inviteUrl,
        unsubscribeUrl,
        invitationId: item.invitation_id,
        eventId: input.eventId,
        volunteerId: item.volunteer_id,
        timestamp: new Date().toISOString(),
      });
      void createNotification({
        tenantId: input.tenantId,
        userId: item.volunteer_id,
        type: 'EVENT_INVITATION',
        title: 'New Event Invitation',
        body: `You are invited to volunteer for "${event.event_name}" at ${event.venue}.`,
        link: `/volunteer/events/${input.eventId}`,
      });
    }

    const allInvites = await this.repo.listByEvent(input.tenantId, input.eventId);
    const remainingQueuedCount =
      allInvites.filter((i) => i.status === 'QUEUED').length - toDispatch.length;

    void publishAuditEvent({
      tenantId: input.tenantId,
      actorUserId: input.actorUserId,
      action: 'EVENT_INVITATIONS_DISPATCHED',
      entityType: 'event',
      entityId: input.eventId,
      metadata: {
        newlyQueued,
        dispatchedCount: toDispatch.length,
        remainingQueuedCount: Math.max(0, remainingQueuedCount),
      },
      timestamp: new Date().toISOString(),
    });

    return {
      eligibleCount: eligible.length,
      newlyQueued,
      dispatchedCount: toDispatch.length,
      remainingQueuedCount: Math.max(0, remainingQueuedCount),
      dailyUsed: usage.count,
      dailyCap: usage.cap,
      perEventCap: PER_EVENT_INVITATION_CAP,
    };
  }

  async listForEvent(tenantId: string, eventId: string) {
    const items = await this.repo.listByEvent(tenantId, eventId);
    return {
      summary: {
        total: items.length,
        queued: items.filter((i) => i.status === 'QUEUED').length,
        sent: items.filter((i) => i.status === 'SENT').length,
        failed: items.filter((i) => i.status === 'FAILED').length,
        opened: items.filter((i) => i.status === 'OPENED').length,
        applied: items.filter((i) => i.status === 'APPLIED').length,
        unsubscribed: items.filter((i) => i.status === 'UNSUBSCRIBED').length,
      },
      items,
    };
  }

  async verifyInviteForVolunteer(input: {
    token: string;
    volunteerId: string;
    tenantId: string;
    eventId: string;
  }) {
    const payload = verifyInviteToken(input.token);
    if (!payload) {
      throw badRequest('Invitation link is invalid or has expired');
    }
    if (
      payload.tenantId !== input.tenantId ||
      payload.volunteerId !== input.volunteerId ||
      payload.eventId !== input.eventId
    ) {
      throw forbidden('Invitation link does not belong to your account or organization');
    }

    await this.repo.markOpened(payload.invitationId, payload.tenantId, payload.volunteerId);
    return { valid: true, invitationId: payload.invitationId };
  }

  async unsubscribeByToken(rawToken: string) {
    const payload = verifyUnsubscribeToken(rawToken);
    if (!payload) {
      throw badRequest('Unsubscribe link is invalid or has expired');
    }

    const updated = await this.repo.optOutVolunteer(payload.tenantId, payload.volunteerId);
    if (!updated) {
      throw notFound('Volunteer account not found');
    }
    return { unsubscribed: true };
  }

  async getPreferences(tenantId: string, volunteerId: string) {
    const optOut = await this.repo.getOptOutStatus(tenantId, volunteerId);
    return { invitationsOptOut: optOut };
  }

  async updatePreferences(tenantId: string, volunteerId: string, invitationsOptOut: boolean) {
    await this.repo.setOptOutStatus(tenantId, volunteerId, invitationsOptOut);
    return { invitationsOptOut };
  }
}
