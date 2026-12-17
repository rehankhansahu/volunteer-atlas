import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { createAuthRateLimiter } from '../../middleware/rate-limit.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { asyncHandler } from '../../utils/request.js';
import { AuthController } from './auth.controller.js';

export function createAuthRouter(): Router {
  const router = Router();
  const controller = new AuthController();
  const authLimiter = createAuthRateLimiter();

  router.post('/register', authLimiter, asyncHandler(controller.register));
  router.post('/login', authLimiter, asyncHandler(controller.login));
  router.post('/superadmin/login', asyncHandler(controller.superAdminLogin));
  router.post('/refresh', authLimiter, asyncHandler(controller.refresh));
  router.post('/logout', asyncHandler(controller.logout));
  router.get(
    '/me',
    requireAuth,
    resolveTenant({ allowIncompleteProfile: true }),
    asyncHandler(controller.me)
  );
  router.patch(
    '/complete-profile',
    requireAuth,
    resolveTenant({ allowIncompleteProfile: true }),
    requireRole('VOLUNTEER'),
    asyncHandler(controller.completeProfile)
  );

  router.get('/oauth/google', asyncHandler(controller.googleRedirect));
  router.get('/oauth/google/callback', asyncHandler(controller.googleCallback));
  router.post('/oauth/exchange', asyncHandler(controller.oauthExchange));

  return router;
}
