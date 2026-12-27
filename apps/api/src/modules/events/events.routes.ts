import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { httpCache } from '../../middleware/http-cache.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { asyncHandler } from '../../utils/request.js';
import { EventsController } from './events.controller.js';

export function createEventsRouter(): Router {
  const router = Router();
  const controller = new EventsController();

  router.get(
    '/public',
    resolveTenant({ required: true }),
    httpCache({ maxAgeSeconds: 60, staleWhileRevalidateSeconds: 120, isPublic: true }),
    asyncHandler(controller.listPublic)
  );

  router.post(
    '/generate-description',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.generateDescription)
  );

  router.get(
    '/',
    requireAuth,
    resolveTenant(),
    httpCache({ maxAgeSeconds: 30, isPublic: false }),
    asyncHandler(controller.list)
  );
  router.get(
    '/:id',
    requireAuth,
    resolveTenant(),
    httpCache({ maxAgeSeconds: 30, isPublic: false }),
    asyncHandler(controller.getById)
  );
  router.patch(
    '/:id/complete',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.markCompleted)
  );
  router.post(
    '/',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.create)
  );
  router.patch(
    '/:id',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.update)
  );
  router.delete(
    '/:id',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.remove)
  );
  router.get(
    '/:id/volunteers',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.volunteers)
  );

  return router;
}
