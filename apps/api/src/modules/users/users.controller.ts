import type { Request, Response } from 'express';
import { z } from 'zod';
import { unauthorized } from '../../utils/errors.js';
import { paginationQuerySchema } from '../../utils/pagination.js';
import { paramString } from '../../utils/request.js';
import { UsersService } from './users.service.js';

const listUsersQuerySchema = paginationQuerySchema.extend({
  department: z.string().trim().max(150).optional(),
  sortBy: z.enum(['name', 'created_at', 'department']).default('created_at'),
});

export class UsersController {
  constructor(private readonly service = new UsersService()) {}

  list = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const q = listUsersQuerySchema.parse(req.query);
    const result = await this.service.listVolunteers({
      tenantId: req.tenant.id,
      page: q.page,
      limit: q.limit,
      search: q.search,
      department: q.department,
      sortBy: q.sortBy,
      sortOrder: q.sortOrder,
    });
    res.status(200).json({ data: result.items, meta: result.meta });
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const profile = await this.service.getUserByIdInTenant(
      paramString(req.params.id),
      req.tenant.id
    );
    res.status(200).json({ data: profile });
  };

  adminDashboard = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const stats = await this.service.getAdminDashboard(req.tenant.id);
    res.status(200).json({ data: stats });
  };

  volunteerDashboard = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const data = await this.service.getVolunteerDashboard(req.user.sub, req.tenant.id);
    res.status(200).json({ data });
  };
}
