import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { badRequest, unauthorized } from '../../utils/errors.js';
import { asyncHandler } from '../../utils/request.js';
import { getPlatformReadOnlyState, setPlatformReadOnlyState } from './platform.service.js';

const toggleReadOnlySchema = z.object({
  readOnly: z.boolean(),
});

export function createPlatformRouter(): Router {
  const router = Router();

  router.get(
    '/status',
    asyncHandler(async (_req: Request, res: Response) => {
      const state = await getPlatformReadOnlyState();
      res.status(200).json({ data: state });
    })
  );

  router.patch(
    '/read-only',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) {
        throw unauthorized('Authentication required');
      }
      const parsed = toggleReadOnlySchema.safeParse(req.body);
      if (!parsed.success) {
        throw badRequest('readOnly boolean is required');
      }

      const nextState = await setPlatformReadOnlyState(parsed.data.readOnly, {
        userId: req.user.sub,
        tenantId: req.tenant.id,
        actorLabel: req.user.role,
        requestId: req.requestId ?? null,
      });

      res.status(200).json({ data: nextState });
    })
  );

  return router;
}
