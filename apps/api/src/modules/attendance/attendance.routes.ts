import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { asyncHandler } from '../../utils/request.js';
import { AttendanceController } from './attendance.controller.js';

export function createAttendanceRouter(): Router {
  const router = Router();
  const controller = new AttendanceController();

  router.get('/', requireAuth, resolveTenant(), asyncHandler(controller.list));
  router.post(
    '/check-in',
    requireAuth,
    resolveTenant(),
    requireRole('VOLUNTEER'),
    asyncHandler(controller.checkInWithQr)
  );
  router.get(
    '/events/:eventId/qr',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.getEventQr)
  );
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
    asyncHandler(controller.save)
  );

  return router;
}
