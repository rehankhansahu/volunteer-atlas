import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { asyncHandler } from '../../utils/request.js';
import { TenantsController } from './tenants.controller.js';

export function createTenantsRouter(): Router {
  const router = Router();
  const controller = new TenantsController();

  router.get('/', asyncHandler(controller.list));
  router.get(
    '/:id',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    asyncHandler(controller.getById)
  );
  router.post(
    '/',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(controller.create)
  );

  return router;
}
