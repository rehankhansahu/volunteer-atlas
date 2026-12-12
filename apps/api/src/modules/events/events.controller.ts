import type { Request, Response } from 'express';
import { z } from 'zod';
import { attachCacheHeaders } from '../../cache/cache-aside.js';
import { unauthorized } from '../../utils/errors.js';
import { paginationQuerySchema } from '../../utils/pagination.js';
import { paramString } from '../../utils/request.js';
import { EventsService } from './events.service.js';

const listEventsQuerySchema = paginationQuerySchema.extend({
  upcomingOnly: z.coerce.boolean().optional(),
  sortBy: z.enum(['event_date', 'created_at', 'event_name']).default('created_at'),
});

const createEventSchema = z.object({
  eventName: z.string().trim().min(2).max(255),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'eventDate must be YYYY-MM-DD'),
  venue: z.string().trim().min(2).max(255),
  description: z.string().trim().min(10).max(5000),
  requiredVolunteers: z.coerce.number().int().min(1).max(10000),
});

const updateEventSchema = createEventSchema.partial();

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
    const cached = await this.service.listEvents({
      tenantId: req.tenant.id,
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
      ...body,
    });
    res.status(201).json({ data: event });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const body = updateEventSchema.parse(req.body);
    const event = await this.service.updateEvent(paramString(req.params.id), req.tenant.id, body);
    res.status(200).json({ data: event });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    await this.service.deleteEvent(paramString(req.params.id), req.tenant.id);
    res.status(200).json({ data: { message: 'Event deleted successfully' } });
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
