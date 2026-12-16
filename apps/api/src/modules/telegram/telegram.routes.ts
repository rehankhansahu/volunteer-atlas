import { Router, type Request, type Response } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { unauthorized } from '../../utils/errors.js';
import { asyncHandler } from '../../utils/request.js';
import { TelegramService, type TelegramWebhookUpdate } from './telegram.service.js';

export function createTelegramRouter(): Router {
  const router = Router();
  const service = new TelegramService();

  router.get(
    '/status',
    requireAuth,
    resolveTenant(),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) {
        throw unauthorized('Authentication required');
      }
      const status = await service.getStatus(req.user.sub, req.tenant.id);
      res.status(200).json({ data: status });
    })
  );

  router.post(
    '/connect',
    requireAuth,
    resolveTenant(),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) {
        throw unauthorized('Authentication required');
      }
      const data = await service.createConnectLink(req.user.sub, req.tenant.id);
      res.status(201).json({ data });
    })
  );

  router.delete(
    '/disconnect',
    requireAuth,
    resolveTenant(),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) {
        throw unauthorized('Authentication required');
      }
      const data = await service.disconnect(req.user.sub, req.tenant.id);
      res.status(200).json({ data });
    })
  );

  router.post(
    '/register-webhook',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      const baseUrl = `${req.protocol}://${req.get('host')}`;
      const webhookUrl = `${baseUrl}/api/v1/telegram/webhook`;
      const data = await service.registerWebhook(webhookUrl);
      res.status(200).json({ data });
    })
  );

  router.post(
    '/webhook',
    asyncHandler(async (req: Request, res: Response) => {
      const secretHeader = req.header('x-telegram-bot-api-secret-token');
      const result = await service.handleWebhook(
        secretHeader,
        (req.body ?? {}) as TelegramWebhookUpdate,
        req.requestId
      );
      res.status(200).json(result);
    })
  );

  return router;
}
