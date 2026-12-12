import type { Request, Response } from 'express';
import { z } from 'zod';
import { APPLICATION_STATUSES } from '../../domain/constants.js';
import { unauthorized } from '../../utils/errors.js';
import { paginationQuerySchema } from '../../utils/pagination.js';
import { paramString } from '../../utils/request.js';
import { ApplicationsService } from './applications.service.js';

const listApplicationsQuerySchema = paginationQuerySchema.extend({
  status: z.enum(APPLICATION_STATUSES).optional(),
  eventId: z.string().uuid().optional(),
});

const applySchema = z.object({
  eventId: z.string().uuid(),
});

export class ApplicationsController {
  constructor(private readonly service = new ApplicationsService()) {}

  list = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const q = listApplicationsQuerySchema.parse(req.query);
    const result = await this.service.listApplications({
      tenantId: req.tenant.id,
      volunteerId: req.user.role === 'VOLUNTEER' ? req.user.sub : undefined,
      eventId: q.eventId,
      status: q.status,
      search: q.search,
      page: q.page,
      limit: q.limit,
      sortOrder: q.sortOrder,
    });
    res.status(200).json({ data: result.items, meta: result.meta });
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const app = await this.service.getByIdInTenant(paramString(req.params.id), req.tenant.id);
    res.status(200).json({ data: app });
  };

  apply = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const body = applySchema.parse(req.body);
    const created = await this.service.applyToEvent({
      tenantId: req.tenant.id,
      volunteerId: req.user.sub,
      eventId: body.eventId,
    });
    res.status(201).json({ data: created });
  };

  approve = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const updated = await this.service.reviewApplication({
      id: paramString(req.params.id),
      tenantId: req.tenant.id,
      status: 'approved',
      reviewedBy: req.user.sub,
    });
    res.status(200).json({ data: updated });
  };

  reject = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const updated = await this.service.reviewApplication({
      id: paramString(req.params.id),
      tenantId: req.tenant.id,
      status: 'rejected',
      reviewedBy: req.user.sub,
    });
    res.status(200).json({ data: updated });
  };
}
