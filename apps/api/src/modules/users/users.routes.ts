import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireOwnershipOrAdmin } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { asyncHandler, paramString } from '../../utils/request.js';
import { UsersController } from './users.controller.js';
import { UsersRepository } from './users.repository.js';

export function createUsersRouter(): Router {
  const router = Router();
  const controller = new UsersController();
  const usersRepo = new UsersRepository();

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

  return router;
}
