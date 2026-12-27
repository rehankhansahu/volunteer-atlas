import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { httpCache } from '../../middleware/http-cache.middleware.js';
import { requireOwnershipOrAdmin, requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { asyncHandler, paramString } from '../../utils/request.js';
import { UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';

export function createUsersRouter(): Router {
  const router = Router();
  const controller = new UsersController();
  const usersRepo = new UsersRepository();

  router.get(
    '/',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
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
    '/:id',
    requireAuth,
    resolveTenant(),
    requireOwnershipOrAdmin(async (req) => {
      const target = await usersRepo.findByIdAnyTenant(paramString(req.params.id));
      if (!target) return null;
      return { tenantId: target.tenant_id, ownerUserId: target.id };
    }),
    asyncHandler(controller.getById)
  );

  router.delete(
    '/:id',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(controller.deleteById)
  );

  return router;
}

export function createDashboardRouter(): Router {
  const router = Router();
  const controller = new UsersController();

  router.get(
    '/admin',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    httpCache({ maxAgeSeconds: 20, isPublic: false }),
    asyncHandler(controller.adminDashboard)
  );

  router.get(
    '/volunteer',
    requireAuth,
    resolveTenant(),
    asyncHandler(controller.volunteerDashboard)
  );

  return router;
}
