import type { Request, Response } from 'express';
import { z } from 'zod';
import { attachCacheHeaders } from '../../cache/cache-aside.js';
import { unauthorized } from '../../utils/errors.js';
import { paramString } from '../../utils/request.js';
import { TenantsService } from './tenants.service.js';

const createTenantSchema = z.object({
  name: z.string().trim().min(2).max(150),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug may only contain lowercase letters, numbers, and hyphens')
    .min(2)
    .max(100),
  tagline: z.string().trim().max(255).optional(),
});

export class TenantsController {
  constructor(private readonly service = new TenantsService()) {}

  list = async (_req: Request, res: Response): Promise<void> => {
    const cached = await this.service.listPublicTenants();
    attachCacheHeaders(res, cached);
    res.status(200).json({ data: cached.value });
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw unauthorized();
    const tenant = await this.service.getTenantForActor(paramString(req.params.id), {
      tenantId: req.user.tenantId,
      role: req.user.role,
    });
    res.status(200).json({ data: tenant });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const body = createTenantSchema.parse(req.body);
    const tenant = await this.service.createTenant(body);
    res.status(201).json({ data: tenant });
  };
}
