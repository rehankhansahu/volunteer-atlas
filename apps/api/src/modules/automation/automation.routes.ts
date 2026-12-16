import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { loadEnv } from '../../config/env.js';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { badRequest, unauthorized } from '../../utils/errors.js';
import { asyncHandler } from '../../utils/request.js';
import { AutomationService } from './automation.service.js';

const updateSettingsSchema = z.object({
  webhookUrl: z.string().trim().max(1000).nullable(),
  enabled: z.boolean(),
  applicationApproved: z.boolean(),
  applicationRejected: z.boolean(),
  eventReminder: z.boolean(),
});

function verifyServiceToken(headerValue: string | undefined): boolean {
  const env = loadEnv();
  const expected = env.AUTOMATION_SERVICE_TOKEN?.trim();
  if (!expected || !headerValue) {
    return false;
  }
  const a = Buffer.from(expected);
  const b = Buffer.from(headerValue.trim());
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createAutomationRouter(): Router {
  const router = Router();
  const service = new AutomationService();

  router.get(
    '/settings',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant) {
        throw unauthorized('Tenant context required');
      }
      const data = await service.getSettingsAndDeliveries(req.tenant.id);
      res.status(200).json({ data });
    })
  );

  router.put(
    '/settings',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant) {
        throw unauthorized('Tenant context required');
      }
      const parsed = updateSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        throw badRequest('Invalid automation settings payload');
      }
      const data = await service.updateSettings(req.tenant.id, parsed.data);
      res.status(200).json({ data });
    })
  );

  router.post(
    '/settings/regenerate-secret',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant) {
        throw unauthorized('Tenant context required');
      }
      const data = await service.regenerateSecret(req.tenant.id);
      res.status(200).json({ data });
    })
  );

  router.post(
    '/settings/test',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant || !req.user) {
        throw unauthorized('Tenant context required');
      }
      const result = await service.sendTestWebhook(
        req.tenant.id,
        req.tenant.slug,
        req.user.email || 'Admin Test'
      );
      res.status(200).json({ data: result });
    })
  );

  router.get(
    '/reminders',
    asyncHandler(async (req: Request, res: Response) => {
      const tokenHeader = req.header('x-automation-token');
      if (!verifyServiceToken(tokenHeader)) {
        throw unauthorized('Valid x-automation-token header is required');
      }
      const tenantSlug =
        typeof req.query.tenantSlug === 'string' && req.query.tenantSlug.trim().length > 0
          ? req.query.tenantSlug.trim()
          : undefined;
      const data = await service.listReminders(tenantSlug);
      res.status(200).json({ data });
    })
  );

  return router;
}
