import { cacheAside, type CacheAsideResult } from '../../cache/cache-aside.js';
import {
  buildEventDetailKey,
  buildEventsListKey,
  CACHE_TTL,
  getTenantEventsVersion,
  invalidateTenantEventsCache,
} from '../../cache/cache-keys.js';
import { loadEnv } from '../../config/env.js';
import { query } from '../../config/database.js';
import { publishAuditEvent } from '../../kafka/kafka.producer.js';
import { AppError, badRequest, notFound } from '../../utils/errors.js';
import {
  deriveEventStatus,
  deriveEventWindowFromDate,
  formatEventTimeRangePkt,
  parsePktOrIsoToUtc,
  toPktDateKey,
  validateEventWindow,
} from '../../utils/event-time.js';
import { buildPaginatedResult, type PaginatedResult } from '../../utils/pagination.js';
import { createNotification } from '../notifications/notifications.service.js';
import { EventsRepository, type EventRow, type EventVolunteerRow } from './events.repository.js';

function attachDerivedStatus(row: EventRow): EventRow {
  return {
    ...row,
    derived_status: deriveEventStatus(row.start_at, row.end_at, row.status),
  };
}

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
        return buildPaginatedResult(rows.map(attachDerivedStatus), total, input.page, input.limit);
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
        return attachDerivedStatus(event);
      },
    });
  }

  async createEvent(input: {
    tenantId: string;
    createdBy: string;
    eventName: string;
    eventDate?: string;
    startAt?: string;
    endAt?: string;
    venue: string;
    description: string;
    requiredVolunteers: number;
  }): Promise<EventRow> {
    let startAtDate: Date;
    let endAtDate: Date;
    let eventDateStr: string;

    if (input.startAt && input.endAt) {
      const parsedStart = parsePktOrIsoToUtc(input.startAt);
      const parsedEnd = parsePktOrIsoToUtc(input.endAt);
      if (!parsedStart || !parsedEnd) {
        throw badRequest('Invalid start or end date/time');
      }
      const errMsg = validateEventWindow(parsedStart, parsedEnd, { requireFutureStart: true });
      if (errMsg) throw badRequest(errMsg);
      startAtDate = parsedStart;
      endAtDate = parsedEnd;
      eventDateStr = toPktDateKey(parsedStart);
    } else if (input.eventDate) {
      const today = new Date().toISOString().slice(0, 10);
      if (input.eventDate < today) {
        throw badRequest('Event date must be today or in the future');
      }
      const derived = deriveEventWindowFromDate(input.eventDate);
      startAtDate = derived.startAt;
      endAtDate = derived.endAt;
      eventDateStr = input.eventDate;
    } else {
      throw badRequest('Either startAt/endAt or eventDate is required');
    }

    const created = await this.repo.create({
      tenantId: input.tenantId,
      createdBy: input.createdBy,
      eventName: input.eventName,
      eventDate: eventDateStr,
      startAt: startAtDate,
      endAt: endAtDate,
      venue: input.venue,
      description: input.description,
      requiredVolunteers: input.requiredVolunteers,
    });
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
    return attachDerivedStatus(created);
  }

  async updateEvent(
    eventId: string,
    tenantId: string,
    input: Partial<{
      eventName: string;
      eventDate: string;
      startAt: string;
      endAt: string;
      venue: string;
      description: string;
      requiredVolunteers: number;
    }>
  ): Promise<EventRow> {
    const existing = await this.repo.findByIdInTenant(eventId, tenantId);
    if (!existing) {
      throw notFound('Event not found in this organization');
    }

    const updatePayload: Partial<{
      eventName: string;
      eventDate: string;
      startAt: Date | null;
      endAt: Date | null;
      venue: string;
      description: string;
      requiredVolunteers: number;
    }> = {
      eventName: input.eventName,
      venue: input.venue,
      description: input.description,
      requiredVolunteers: input.requiredVolunteers,
      eventDate: input.eventDate,
    };

    if (input.startAt !== undefined || input.endAt !== undefined) {
      const nextStart = input.startAt
        ? parsePktOrIsoToUtc(input.startAt)
        : existing.start_at
          ? new Date(existing.start_at)
          : null;
      const nextEnd = input.endAt
        ? parsePktOrIsoToUtc(input.endAt)
        : existing.end_at
          ? new Date(existing.end_at)
          : null;
      if (!nextStart || !nextEnd) {
        throw badRequest('Valid startAt and endAt are required');
      }
      const errMsg = validateEventWindow(nextStart, nextEnd);
      if (errMsg) throw badRequest(errMsg);
      updatePayload.startAt = nextStart;
      updatePayload.endAt = nextEnd;
      updatePayload.eventDate = toPktDateKey(nextStart);
    }

    const updated = await this.repo.updateInTenant(eventId, tenantId, updatePayload);
    if (!updated) {
      throw notFound('Event not found in this organization');
    }
    await invalidateTenantEventsCache(tenantId, eventId);

    const timeChanged =
      (updatePayload.startAt &&
        new Date(updatePayload.startAt).getTime() !==
          (existing.start_at ? new Date(existing.start_at).getTime() : 0)) ||
      (updatePayload.endAt &&
        new Date(updatePayload.endAt).getTime() !==
          (existing.end_at ? new Date(existing.end_at).getTime() : 0));
    const venueChanged = input.venue !== undefined && input.venue !== existing.venue;

    if (timeChanged || venueChanged) {
      const volRes = await query<{ volunteer_id: string }>(
        `SELECT DISTINCT volunteer_id FROM event_applications
         WHERE tenant_id = $1 AND event_id = $2 AND status IN ('pending', 'approved')`,
        [tenantId, eventId]
      );
      const schedule = formatEventTimeRangePkt(updated.start_at, updated.end_at);
      for (const row of volRes.rows) {
        void createNotification({
          tenantId,
          userId: row.volunteer_id,
          type: 'EVENT_UPDATED',
          title: 'Event Schedule Updated',
          body: `"${updated.event_name}" updated: ${schedule} at ${updated.venue}.`,
          link: `/volunteer/events/${updated.id}`,
        });
      }
    }

    return attachDerivedStatus(updated);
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
