import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireOwnershipOrAdmin, requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { asyncHandler, paramString } from '../../utils/request.js';
import { ApplicationsController } from './applications.controller.js';
import { ApplicationsRepository } from './applications.repository.js';

export function createApplicationsRouter(): Router {
  const router = Router();
  const controller = new ApplicationsController();
  const repo = new ApplicationsRepository();

  router.get('/', requireAuth, resolveTenant(), asyncHandler(controller.list));
  router.post('/', requireAuth, resolveTenant(), asyncHandler(controller.apply));

  router.get(
    '/:id',
    requireAuth,
    resolveTenant(),
    requireOwnershipOrAdmin(async (req) => {
      const app = await repo.findByIdAnyTenant(paramString(req.params.id));
      if (!app) return null;
      return { tenantId: app.tenant_id, ownerUserId: app.volunteer_id };
    }),
    asyncHandler(controller.getById)
  );

  router.patch(
    '/:id/approve',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.approve)
  );

  router.patch(
    '/:id/reject',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.reject)
  );

  return router;
}
