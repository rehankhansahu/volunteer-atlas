import { Router } from 'express';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { httpCache } from '../../middleware/http-cache.middleware.js';
import { requireOwnershipOrAdmin, requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { asyncHandler, paramString } from '../../utils/request.js';
import { CertificatesController } from './certificates.controller.js';
import { CertificatesRepository } from './certificates.repository.js';

export function createCertificatesRouter(): Router {
  const router = Router();
  const controller = new CertificatesController();
  const repo = new CertificatesRepository();

  router.get(
    '/verify/:code',
    httpCache({ maxAgeSeconds: 60, staleWhileRevalidateSeconds: 180, isPublic: true }),
    asyncHandler(controller.verifyPublic)
  );

  router.get('/', requireAuth, resolveTenant(), asyncHandler(controller.list));

  router.post(
    '/events/:eventId/generate',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(controller.generate)
  );

  router.get(
    '/:id/download',
    requireAuth,
    resolveTenant(),
    requireOwnershipOrAdmin(async (req) => {
      const cert = await repo.findByIdAnyTenant(paramString(req.params.id));
      if (!cert) return null;
      return { tenantId: cert.tenant_id, ownerUserId: cert.volunteer_id };
    }),
    asyncHandler(controller.download)
  );

  return router;
}
