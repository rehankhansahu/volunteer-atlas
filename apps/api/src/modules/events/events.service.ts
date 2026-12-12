import { cacheAside, type CacheAsideResult } from '../../cache/cache-aside.js';
import {
  buildEventDetailKey,
  buildEventsListKey,
  CACHE_TTL,
  getTenantEventsVersion,
  invalidateTenantEventsCache,
} from '../../cache/cache-keys.js';
import { loadEnv } from '../../config/env.js';
import { publishAuditEvent } from '../../kafka/kafka.producer.js';
import { AppError, badRequest, notFound } from '../../utils/errors.js';
import { buildPaginatedResult, type PaginatedResult } from '../../utils/pagination.js';
import { EventsRepository, type EventRow, type EventVolunteerRow } from './events.repository.js';

export class EventsService {
  constructor(private readonly repo = new EventsRepository()) {}

  async listEvents(input: {
    tenantId: string;
    volunteerId?: string;
    page: number;
    limit: number;
    search?: string;
    upcomingOnly?: boolean;
    sortBy: 'event_date' | 'created_at' | 'event_name';
    sortOrder: 'asc' | 'desc';
  }): Promise<CacheAsideResult<PaginatedResult<EventRow>>> {
    const version = await getTenantEventsVersion(input.tenantId);
    const key = buildEventsListKey(input.tenantId, version, input.volunteerId, {
      page: input.page,
      limit: input.limit,
      search: input.search,
      upcomingOnly: input.upcomingOnly,
      sortBy: input.sortBy,
      sortOrder: input.sortOrder,
    });

    return cacheAside({
      key,
      ttlSeconds: CACHE_TTL.EVENTS_LIST,
      fetcher: async () => {
        const { rows, total } = await this.repo.listInTenant(input);
        return buildPaginatedResult(rows, total, input.page, input.limit);
      },
    });
  }

  async getEvent(
    eventId: string,
    tenantId: string,
    volunteerId?: string
  ): Promise<CacheAsideResult<EventRow>> {
    const key = buildEventDetailKey(tenantId, eventId, volunteerId);
    return cacheAside({
      key,
      ttlSeconds: CACHE_TTL.EVENT_DETAIL,
      fetcher: async () => {
        const event = await this.repo.findByIdInTenant(eventId, tenantId, volunteerId);
        if (!event) {
          throw notFound('Event not found in this organization');
        }
        return event;
      },
    });
  }

  async createEvent(input: {
    tenantId: string;
    createdBy: string;
    eventName: string;
    eventDate: string;
    venue: string;
    description: string;
    requiredVolunteers: number;
  }): Promise<EventRow> {
    const today = new Date().toISOString().slice(0, 10);
    if (input.eventDate < today) {
      throw badRequest('Event date must be today or in the future');
    }
    const created = await this.repo.create(input);
    await invalidateTenantEventsCache(input.tenantId, created.id);
    void publishAuditEvent({
      tenantId: input.tenantId,
      actorUserId: input.createdBy,
      action: 'EVENT_CREATED',
      entityType: 'event',
      entityId: created.id,
      metadata: { eventName: created.event_name },
      timestamp: new Date().toISOString(),
    });
    return created;
  }

  async updateEvent(
    eventId: string,
    tenantId: string,
    input: Partial<{
      eventName: string;
      eventDate: string;
      venue: string;
      description: string;
      requiredVolunteers: number;
    }>
  ): Promise<EventRow> {
    const updated = await this.repo.updateInTenant(eventId, tenantId, input);
    if (!updated) {
      throw notFound('Event not found in this organization');
    }
    await invalidateTenantEventsCache(tenantId, eventId);
    return updated;
  }

  async deleteEvent(eventId: string, tenantId: string): Promise<void> {
    const deleted = await this.repo.deleteInTenant(eventId, tenantId);
    if (!deleted) {
      throw notFound('Event not found in this organization');
    }
    await invalidateTenantEventsCache(tenantId, eventId);
  }

  async listEventVolunteers(
    eventId: string,
    tenantId: string
  ): Promise<{ event: EventRow; volunteers: EventVolunteerRow[] }> {
    const eventResult = await this.getEvent(eventId, tenantId);
    const volunteers = await this.repo.listEventVolunteers(eventId, tenantId);
    return { event: eventResult.value, volunteers };
  }

  async generateDescription(eventName: string): Promise<string> {
    const env = loadEnv();
    if (!env.GEMINI_API_KEY) {
      throw new AppError(500, 'GEMINI_NOT_CONFIGURED', 'Gemini API key is not configured');
    }

    const prompt =
      `Create an engaging, professional, and clear volunteer event description for an event titled: '${eventName}'. ` +
      `Include sections like 'About the Event', 'What Volunteers Will Do', and 'Benefits of Joining'. ` +
      `Keep the tone inspiring. Do not use any markdown formatting like asterisks (**) or hashes (#), write in clean plain text with standard spacing.`;

    const url = `https://generativelanguage.googleapis.com/v1/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
    });

    const json = (await response.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };

    if (!response.ok) {
      throw new AppError(
        502,
        'GEMINI_UPSTREAM_ERROR',
        json.error?.message ?? 'Failed to generate event description via Gemini'
      );
    }

    const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      throw new AppError(502, 'GEMINI_EMPTY_RESPONSE', 'Gemini returned an empty description');
    }
    return text;
  }
}
