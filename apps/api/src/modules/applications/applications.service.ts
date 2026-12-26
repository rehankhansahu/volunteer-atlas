import { invalidateTenantEventsCache } from '../../cache/cache-keys.js';
import { query } from '../../config/database.js';
import type { ApplicationStatus } from '../../domain/constants.js';
import {
  publishAuditEvent,
  publishAutomationEvent,
  publishEmailEvent,
} from '../../kafka/kafka.producer.js';
import { emitApplicationUpdated } from '../../sockets/socket.emitter.js';
import { conflict, notFound } from '../../utils/errors.js';
import { buildPaginatedResult, type PaginatedResult } from '../../utils/pagination.js';
import { EventsRepository } from '../events/events.repository.js';
import { InvitationsRepository } from '../invitations/invitations.repository.js';
import { createNotification } from '../notifications/notifications.service.js';
import { ApplicationsRepository, type ApplicationRow } from './applications.repository.js';

export class ApplicationsService {
  constructor(
    private readonly repo = new ApplicationsRepository(),
    private readonly eventsRepo = new EventsRepository()
  ) {}

  async listApplications(input: {
    tenantId: string;
    volunteerId?: string;
    eventId?: string;
    status?: ApplicationStatus;
    search?: string;
    page: number;
    limit: number;
    sortOrder: 'asc' | 'desc';
  }): Promise<PaginatedResult<ApplicationRow>> {
    const { rows, total } = await this.repo.listInTenant(input);
    return buildPaginatedResult(rows, total, input.page, input.limit);
  }

  async getByIdInTenant(id: string, tenantId: string): Promise<ApplicationRow> {
    const app = await this.repo.findByIdInTenant(id, tenantId);
    if (!app) {
      throw notFound('Application not found in this organization');
    }
    return app;
  }

  async applyToEvent(input: {
    tenantId: string;
    volunteerId: string;
    eventId: string;
  }): Promise<ApplicationRow> {
    const event = await this.eventsRepo.findByIdInTenant(input.eventId, input.tenantId);
    if (!event) {
      throw notFound('Event not found in this organization');
    }

    const existing = await this.repo.findByVolunteerAndEvent(
      input.tenantId,
      input.volunteerId,
      input.eventId
    );
    if (existing) {
      throw conflict('You have already applied to this event');
    }

    const created = await this.repo.create(input);
    await new InvitationsRepository()
      .markAppliedIfInvited(input.tenantId, input.eventId, input.volunteerId)
      .catch(() => undefined);
    await invalidateTenantEventsCache(input.tenantId, input.eventId);
    emitApplicationUpdated({
      tenantId: created.tenant_id,
      applicationId: created.id,
      eventId: created.event_id,
      volunteerId: created.volunteer_id,
      status: created.status,
      updatedAt: new Date(created.updated_at).toISOString(),
    });
    const detailedCreated = await this.repo.findByIdInTenant(created.id, input.tenantId);
    if (detailedCreated?.volunteer_email && detailedCreated.volunteer_name) {
      void publishEmailEvent({
        type: 'APPLICATION_SUBMITTED',
        tenantId: input.tenantId,
        tenantName: 'Volunteer Atlas',
        recipientEmail: detailedCreated.volunteer_email,
        recipientName: detailedCreated.volunteer_name,
        eventName: detailedCreated.event_name,
        timestamp: new Date().toISOString(),
      });
    }
    void publishAuditEvent({
      tenantId: input.tenantId,
      actorUserId: input.volunteerId,
      action: 'APPLICATION_SUBMITTED',
      entityType: 'event_application',
      entityId: created.id,
      metadata: { eventId: input.eventId },
      timestamp: new Date().toISOString(),
    });
    return created;
  }

  async reviewApplication(input: {
    id: string;
    tenantId: string;
    status: 'approved' | 'rejected';
    reviewedBy: string;
  }): Promise<ApplicationRow> {
    const updated = await this.repo.updateStatusInTenant(input);
    if (!updated) {
      throw notFound('Application not found in this organization');
    }
    await invalidateTenantEventsCache(input.tenantId, updated.event_id);
    emitApplicationUpdated({
      tenantId: updated.tenant_id,
      applicationId: updated.id,
      eventId: updated.event_id,
      volunteerId: updated.volunteer_id,
      status: updated.status,
      updatedAt: new Date(updated.updated_at).toISOString(),
    });
    const detailed = await this.repo.findByIdInTenant(updated.id, input.tenantId);
    void createNotification({
      tenantId: updated.tenant_id,
      userId: updated.volunteer_id,
      type: updated.status === 'approved' ? 'APPLICATION_APPROVED' : 'APPLICATION_REJECTED',
      title: updated.status === 'approved' ? 'Application Approved' : 'Application Rejected',
      body:
        updated.status === 'approved'
          ? `Your application for "${detailed?.event_name ?? 'event'}" has been approved.`
          : `Your application for "${detailed?.event_name ?? 'event'}" was not approved.`,
      link: '/volunteer/applications',
    });
    if (detailed?.volunteer_email && detailed.volunteer_name) {
      void publishEmailEvent({
        type: input.status === 'approved' ? 'APPLICATION_APPROVED' : 'APPLICATION_REJECTED',
        tenantId: input.tenantId,
        tenantName: 'Volunteer Atlas',
        recipientEmail: detailed.volunteer_email,
        recipientName: detailed.volunteer_name,
        eventName: detailed.event_name,
        timestamp: new Date().toISOString(),
      });
    }
    void publishAuditEvent({
      tenantId: input.tenantId,
      actorUserId: input.reviewedBy,
      action: input.status === 'approved' ? 'APPLICATION_APPROVED' : 'APPLICATION_REJECTED',
      entityType: 'event_application',
      entityId: updated.id,
      metadata: { eventId: updated.event_id, volunteerId: updated.volunteer_id },
      timestamp: new Date().toISOString(),
    });
    void this.maybePublishAutomation(
      updated.tenant_id,
      updated.volunteer_id,
      updated.event_id,
      input.status
    );
    return updated;
  }

  private async maybePublishAutomation(
    tenantId: string,
    volunteerId: string,
    eventId: string,
    status: 'approved' | 'rejected'
  ): Promise<void> {
    try {
      const res = await query<{
        tenant_slug: string;
        volunteer_name: string;
        telegram_chat_id: string | null;
        event_name: string;
        event_date: string;
        enabled: boolean;
        webhook_url: string | null;
        application_approved: boolean;
        application_rejected: boolean;
      }>(
        `SELECT t.slug AS tenant_slug,
                u.name AS volunteer_name,
                u.telegram_chat_id,
                e.event_name,
                e.event_date::text AS event_date,
                tas.enabled,
                tas.webhook_url,
                tas.application_approved,
                tas.application_rejected
         FROM tenant_automation_settings tas
         JOIN tenants t ON t.id = tas.tenant_id
         JOIN users u ON u.id = $2 AND u.tenant_id = tas.tenant_id
         JOIN events e ON e.id = $3 AND e.tenant_id = tas.tenant_id
         WHERE tas.tenant_id = $1
         LIMIT 1`,
        [tenantId, volunteerId, eventId]
      );

      const row = res.rows[0];
      if (!row || !row.enabled || !row.webhook_url || !row.telegram_chat_id) {
        return;
      }
      if (status === 'approved' && !row.application_approved) return;
      if (status === 'rejected' && !row.application_rejected) return;

      await publishAutomationEvent({
        tenantId,
        tenantSlug: row.tenant_slug,
        eventType: status === 'approved' ? 'APPLICATION_APPROVED' : 'APPLICATION_REJECTED',
        volunteerName: row.volunteer_name,
        eventName: row.event_name,
        status,
        eventDate: row.event_date,
        telegramChatId: row.telegram_chat_id,
        occurredAt: new Date().toISOString(),
      });
    } catch {
      // Non-blocking automation hook
    }
  }
}
