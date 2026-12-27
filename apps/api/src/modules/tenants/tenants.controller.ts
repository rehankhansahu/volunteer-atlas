import type { Request, Response } from 'express';
import { z } from 'zod';
import { attachCacheHeaders } from '../../cache/cache-aside.js';
import { unauthorized } from '../../utils/errors.js';
import { paramString } from '../../utils/request.js';
import { parseExportSections, TenantsExportService } from './tenants-export.service.js';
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
  admin: z
    .object({
      name: z.string().trim().min(2).max(150),
      username: z
        .string()
        .trim()
        .min(3)
        .max(100)
        .regex(/^[a-zA-Z0-9_.-]+$/),
      email: z.string().trim().email(),
      password: z.string().min(8).max(100),
    })
    .optional(),
});

const updateTenantSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  tagline: z.string().trim().max(255).nullable().optional(),
  isActive: z.boolean().optional(),
});

const deleteTenantSchema = z.object({
  confirmSlug: z.string().trim().min(1, 'Please type the organization slug to confirm'),
  archiveDownloaded: z.boolean().default(false),
});

export class TenantsController {
  constructor(
    private readonly service = new TenantsService(),
    private readonly exportService = new TenantsExportService()
  ) {}

  exportTxt = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw unauthorized();
    const rawSections = typeof req.query.sections === 'string' ? req.query.sections : undefined;
    const sections = parseExportSections(rawSections);
    await this.exportService.streamTenantExport(res, {
      tenantId: paramString(req.params.id),
      sections,
      actor: {
        userId: req.user.sub,
        role: req.user.role,
        requestId: req.requestId ?? null,
      },
    });
  };

  list = async (_req: Request, res: Response): Promise<void> => {
    const cached = await this.service.listPublicTenants();
    attachCacheHeaders(res, cached);
    res.status(200).json({ data: cached.value });
  };

  listManaged = async (_req: Request, res: Response): Promise<void> => {
    const tenants = await this.service.listAllManagedTenants();
    res.status(200).json({ data: tenants });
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
    if (!req.user) throw unauthorized();
    const body = createTenantSchema.parse(req.body);
    const tenant = await this.service.createTenant(body, {
      userId: req.user.sub,
      tenantId: req.user.tenantId,
      requestId: req.requestId,
    });
    res.status(201).json({ data: tenant });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw unauthorized();
    const body = updateTenantSchema.parse(req.body);
    const tenant = await this.service.updateTenant(paramString(req.params.id), body, {
      userId: req.user.sub,
      tenantId: req.user.tenantId,
      requestId: req.requestId,
    });
    res.status(200).json({ data: tenant });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) throw unauthorized();
    const body = deleteTenantSchema.parse(req.body ?? {});
    const data = await this.service.deleteTenantBySuperAdmin(paramString(req.params.id), body, {
      userId: req.user.sub,
      tenantId: req.user.tenantId,
      requestId: req.requestId,
    });
    res.status(200).json({ data });
  };
}
