import { invalidateTenantEventsCache } from '../../cache/cache-keys.js';
import type { ApplicationStatus } from '../../domain/constants.js';
import { emitApplicationUpdated } from '../../sockets/socket.emitter.js';
import { conflict, notFound } from '../../utils/errors.js';
import { buildPaginatedResult, type PaginatedResult } from '../../utils/pagination.js';
import { EventsRepository } from '../events/events.repository.js';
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
    await invalidateTenantEventsCache(input.tenantId, input.eventId);
    emitApplicationUpdated({
      tenantId: created.tenant_id,
      applicationId: created.id,
      eventId: created.event_id,
      volunteerId: created.volunteer_id,
      status: created.status,
      updatedAt: new Date(created.updated_at).toISOString(),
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
    return updated;
  }
}
