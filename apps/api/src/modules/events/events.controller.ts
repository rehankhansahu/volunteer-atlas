import type { Request, Response } from 'express';
import { z } from 'zod';
import { attachCacheHeaders } from '../../cache/cache-aside.js';
import { query } from '../../config/database.js';
import { unauthorized } from '../../utils/errors.js';
import { paginationQuerySchema } from '../../utils/pagination.js';
import { paramString } from '../../utils/request.js';
import { InvitationsService } from '../invitations/invitations.service.js';
import { EventsService } from './events.service.js';

const listEventsQuerySchema = paginationQuerySchema.extend({
  upcomingOnly: z.coerce.boolean().optional(),
  sortBy: z.enum(['event_date', 'created_at', 'event_name']).default('created_at'),
  tenantId: z.string().uuid().optional(),
});

const createEventSchema = z
  .object({
    eventName: z.string().trim().min(2).max(255),
    eventDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, 'eventDate must be YYYY-MM-DD')
      .optional(),
    startAt: z.string().trim().min(10).max(64).optional(),
    endAt: z.string().trim().min(10).max(64).optional(),
    venue: z.string().trim().min(2).max(255),
    description: z.string().trim().min(10).max(5000),
    requiredVolunteers: z.coerce.number().int().min(1).max(10000),
    invitePastVolunteers: z.boolean().optional(),
  })
  .refine((v) => Boolean((v.startAt && v.endAt) || v.eventDate), {
    message: 'Start/end date & time (or eventDate) is required',
  });

const updateEventSchema = z.object({
  eventName: z.string().trim().min(2).max(255).optional(),
  eventDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'eventDate must be YYYY-MM-DD')
    .optional(),
  startAt: z.string().trim().min(10).max(64).optional(),
  endAt: z.string().trim().min(10).max(64).optional(),
  venue: z.string().trim().min(2).max(255).optional(),
  description: z.string().trim().min(10).max(5000).optional(),
  requiredVolunteers: z.coerce.number().int().min(1).max(10000).optional(),
});

const generateDescriptionSchema = z.object({
  eventName: z.string().trim().min(2).max(255),
});

export class EventsController {
  constructor(private readonly service = new EventsService()) {}

  listPublic = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized('Tenant context required');
    const q = listEventsQuerySchema.parse(req.query);
    const cached = await this.service.listEvents({
      tenantId: req.tenant.id,
      page: q.page,
      limit: q.limit,
      search: q.search,
      upcomingOnly: q.upcomingOnly,
      sortBy: q.sortBy,
      sortOrder: q.sortOrder,
    });
    attachCacheHeaders(res, cached);
    res.status(200).json({ data: cached.value.items, meta: cached.value.meta });
  };

  list = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const q = listEventsQuerySchema.parse(req.query);
    const targetTenantId =
      req.user.role === 'SUPER_ADMIN' && q.tenantId ? q.tenantId : req.tenant.id;
    const cached = await this.service.listEvents({
      tenantId: targetTenantId,
      volunteerId: req.user.role === 'VOLUNTEER' ? req.user.sub : undefined,
      page: q.page,
      limit: q.limit,
      search: q.search,
      upcomingOnly: q.upcomingOnly,
      sortBy: q.sortBy,
      sortOrder: q.sortOrder,
    });
    attachCacheHeaders(res, cached);
    res.status(200).json({ data: cached.value.items, meta: cached.value.meta });
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const cached = await this.service.getEvent(
      paramString(req.params.id),
      req.tenant.id,
      req.user.role === 'VOLUNTEER' ? req.user.sub : undefined
    );
    attachCacheHeaders(res, cached);
    res.status(200).json({ data: cached.value });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const body = createEventSchema.parse(req.body);
    const event = await this.service.createEvent({
      tenantId: req.tenant.id,
      createdBy: req.user.sub,
      eventName: body.eventName,
      eventDate: body.eventDate,
      startAt: body.startAt,
      endAt: body.endAt,
      venue: body.venue,
      description: body.description,
      requiredVolunteers: body.requiredVolunteers,
    });

    let invitationSummary = null;
    if (body.invitePastVolunteers) {
      invitationSummary = await new InvitationsService()
        .sendForEvent({
          tenantId: req.tenant.id,
          tenantName: req.tenant.name,
          eventId: event.id,
          actorUserId: req.user.sub,
        })
        .catch(() => null);
    }

    res.status(201).json({ data: event, invitationSummary });
  };

  markCompleted = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const eventId = paramString(req.params.id);
    await query(
      `UPDATE events SET status = 'COMPLETED', updated_at = NOW() WHERE id = $1 AND tenant_id = $2`,
      [eventId, req.tenant.id]
    );
    const cached = await this.service.getEvent(eventId, req.tenant.id);
    res.status(200).json({ data: cached.value });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const body = updateEventSchema.parse(req.body);
    const event = await this.service.updateEvent(paramString(req.params.id), req.tenant.id, body);
    res.status(200).json({ data: event });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const confirmEventName =
      typeof req.body?.confirmEventName === 'string'
        ? req.body.confirmEventName
        : typeof req.query.confirmEventName === 'string'
          ? req.query.confirmEventName
          : undefined;
    const data = await this.service.deleteEvent(paramString(req.params.id), req.tenant.id, {
      userId: req.user.sub,
      role: req.user.role,
      confirmEventName,
    });
    res.status(200).json({ data: { message: 'Event deleted successfully', ...data } });
  };

  volunteers = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const data = await this.service.listEventVolunteers(paramString(req.params.id), req.tenant.id);
    res.status(200).json({ data });
  };

  generateDescription = async (req: Request, res: Response): Promise<void> => {
    const body = generateDescriptionSchema.parse(req.body);
    const description = await this.service.generateDescription(body.eventName);
    res.status(200).json({ data: { description } });
  };
}
