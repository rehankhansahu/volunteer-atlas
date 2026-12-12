import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { asyncHandler } from '../../utils/request.js';
import { AuthController } from './auth.controller.js';

export function createAuthRouter(): Router {
  const router = Router();
  const controller = new AuthController();

  router.post('/register', asyncHandler(controller.register));
  router.post('/login', asyncHandler(controller.login));
  router.post('/refresh', asyncHandler(controller.refresh));
  router.post('/logout', asyncHandler(controller.logout));
  router.get('/me', requireAuth, resolveTenant(), asyncHandler(controller.me));

  router.get('/oauth/google', asyncHandler(controller.googleRedirect));
  router.get('/oauth/google/callback', asyncHandler(controller.googleCallback));
  router.post('/oauth/exchange', asyncHandler(controller.oauthExchange));

  return router;
}
