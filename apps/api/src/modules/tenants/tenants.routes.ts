import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { httpCache } from '../../middleware/http-cache.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { asyncHandler } from '../../utils/request.js';
import { TenantsController } from './tenants.controller.js';

export function createTenantsRouter(): Router {
  const router = Router();
  const controller = new TenantsController();

  router.get(
    '/',
    httpCache({ maxAgeSeconds: 120, staleWhileRevalidateSeconds: 300, isPublic: true }),
    asyncHandler(controller.list)
  );
  router.get(
    '/manage',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(controller.listManaged)
  );
  router.get(
    '/:id/export.txt',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(controller.exportTxt)
  );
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
  router.patch(
    '/:id',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(controller.update)
  );
  router.delete(
    '/:id',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(controller.remove)
  );

  return router;
}
