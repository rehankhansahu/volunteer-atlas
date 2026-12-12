import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { asyncHandler } from '../../utils/request.js';
import { RolesController } from './roles.controller.js';

export function createRolesRouter(): Router {
  const router = Router();
  const controller = new RolesController();

  router.get('/', requireAuth, resolveTenant(), asyncHandler(controller.list));
  router.get(
    '/events/:eventId',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.getEventForm)
  );
  router.put(
    '/events/:eventId',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.assign)
  );

  return router;
}
