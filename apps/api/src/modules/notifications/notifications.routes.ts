import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { notFound, unauthorized } from '../../utils/errors.js';
import { asyncHandler, paramString } from '../../utils/request.js';
import { NotificationsService } from './notifications.service.js';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(10),
});

export function createNotificationsRouter(): Router {
  const router = Router();
  const service = new NotificationsService();

  router.get(
    '/',
    requireAuth,
    resolveTenant(),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) throw unauthorized();
      const q = listQuerySchema.parse(req.query);
      const data = await service.listForUser({
        tenantId: req.tenant.id,
        userId: req.user.sub,
        page: q.page,
        limit: q.limit,
      });
      res.status(200).json({ data: data.items, unreadCount: data.unreadCount, meta: data.meta });
    })
  );

  router.patch(
    '/:id/read',
    requireAuth,
    resolveTenant(),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) throw unauthorized();
      const updated = await service.markRead({
        id: paramString(req.params.id),
        tenantId: req.tenant.id,
        userId: req.user.sub,
      });
      if (!updated) {
        throw notFound('Notification not found');
      }
      res.status(200).json({ data: updated });
    })
  );

  router.post(
    '/read-all',
    requireAuth,
    resolveTenant(),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) throw unauthorized();
      const data = await service.markAllRead({
        tenantId: req.tenant.id,
        userId: req.user.sub,
      });
      res.status(200).json({ data });
    })
  );

  return router;
}
