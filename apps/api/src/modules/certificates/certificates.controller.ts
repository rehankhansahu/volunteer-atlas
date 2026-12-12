import type { Request, Response } from 'express';
import { z } from 'zod';
import { unauthorized } from '../../utils/errors.js';
import { paginationQuerySchema } from '../../utils/pagination.js';
import { paramString } from '../../utils/request.js';
import { CertificatesService } from './certificates.service.js';

const listCertificatesQuerySchema = paginationQuerySchema.extend({
  eventId: z.string().uuid().optional(),
});

export class CertificatesController {
  constructor(private readonly service = new CertificatesService()) {}

  list = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const q = listCertificatesQuerySchema.parse(req.query);
    const result = await this.service.listCertificates({
      tenantId: req.tenant.id,
      volunteerId: req.user.role === 'VOLUNTEER' ? req.user.sub : undefined,
      eventId: q.eventId,
      page: q.page,
      limit: q.limit,
    });
    res.status(200).json({ data: result.items, meta: result.meta });
  };

  generate = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const result = await this.service.generateForEvent({
      tenantId: req.tenant.id,
      tenantSlug: req.tenant.slug,
      eventId: paramString(req.params.eventId, 'eventId'),
    });
    res.status(201).json({ data: result });
  };

  download = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const { filename, buffer } = await this.service.downloadCertificatePdf(
      paramString(req.params.id),
      req.tenant.id
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(buffer);
  };

  verifyPublic = async (req: Request, res: Response): Promise<void> => {
    const result = await this.service.verifyCertificateCode(paramString(req.params.code, 'code'));
    res.status(200).json({ data: result });
  };
}
