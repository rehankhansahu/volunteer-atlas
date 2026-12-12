import type { Request, Response } from 'express';
import { z } from 'zod';
import { unauthorized } from '../../utils/errors.js';
import { paginationQuerySchema } from '../../utils/pagination.js';
import { AuditService } from './audit.service.js';

const auditFilterSchema = z.object({
  action: z.string().trim().max(100).optional(),
  entityType: z.string().trim().max(60).optional(),
  search: z.string().trim().max(120).optional(),
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const listAuditQuerySchema = paginationQuerySchema.merge(auditFilterSchema);

export class AuditController {
  constructor(private readonly service = new AuditService()) {}

  list = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const q = listAuditQuerySchema.parse(req.query);
    const result = await this.service.listAuditLogs({
      tenantId: req.tenant.id,
      action: q.action || undefined,
      entityType: q.entityType || undefined,
      search: q.search || undefined,
      from: q.from,
      to: q.to,
      page: q.page,
      limit: q.limit,
    });
    res.status(200).json({
      data: result.items,
      meta: result.meta,
      availableActions: result.availableActions,
    });
  };

  exportCsv = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const q = auditFilterSchema.parse(req.query);
    const csv = await this.service.exportCsv({
      tenantId: req.tenant.id,
      action: q.action || undefined,
      entityType: q.entityType || undefined,
      search: q.search || undefined,
      from: q.from,
      to: q.to,
    });
    const safeSlug = req.tenant.slug.replace(/[^a-z0-9_-]/gi, '_');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${safeSlug}.csv"`);
    res.status(200).send(csv);
  };
}
