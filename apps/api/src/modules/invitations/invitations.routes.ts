import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { badRequest, unauthorized } from '../../utils/errors.js';
import { asyncHandler, paramString } from '../../utils/request.js';
import { InvitationsService } from './invitations.service.js';

const verifyTokenSchema = z.object({
  token: z.string().trim().min(10),
  eventId: z.string().uuid(),
});

const preferencesSchema = z.object({
  invitationsOptOut: z.boolean(),
});

export function createInvitationsRouter(): Router {
  const router = Router();
  const service = new InvitationsService();

  router.get(
    '/preview',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant) throw unauthorized('Tenant context required');
      const eventId =
        typeof req.query.eventId === 'string' && req.query.eventId.trim().length > 0
          ? req.query.eventId.trim()
          : undefined;
      const data = await service.previewEligible(req.tenant.id, eventId);
      res.status(200).json({ data });
    })
  );

  router.get(
    '/events/:eventId',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant) throw unauthorized('Tenant context required');
      const data = await service.listForEvent(req.tenant.id, paramString(req.params.eventId));
      res.status(200).json({ data });
    })
  );

  router.post(
    '/events/:eventId/send',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant || !req.user) throw unauthorized('Authentication required');
      const data = await service.sendForEvent({
        tenantId: req.tenant.id,
        tenantName: req.tenant.name,
        eventId: paramString(req.params.eventId),
        actorUserId: req.user.sub,
      });
      res.status(200).json({ data });
    })
  );

  router.post(
    '/verify-token',
    requireAuth,
    resolveTenant(),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant || !req.user) throw unauthorized('Authentication required');
      const parsed = verifyTokenSchema.safeParse(req.body);
      if (!parsed.success) {
        throw badRequest('Invalid invitation token payload');
      }
      const data = await service.verifyInviteForVolunteer({
        token: parsed.data.token,
        volunteerId: req.user.sub,
        tenantId: req.tenant.id,
        eventId: parsed.data.eventId,
      });
      res.status(200).json({ data });
    })
  );

  router.get(
    '/unsubscribe',
    asyncHandler(async (req: Request, res: Response) => {
      const token = typeof req.query.token === 'string' ? req.query.token : '';
      await service.unsubscribeByToken(token);
      res
        .status(200)
        .type('html')
        .send(
          `<!doctype html><html><body style="font-family:system-ui,sans-serif;max-width:480px;margin:60px auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;">
            <h2 style="margin-top:0;">Unsubscribed</h2>
            <p>You have been unsubscribed from Volunteer Atlas event invitation emails.</p>
          </body></html>`
        );
    })
  );

  router.post(
    '/unsubscribe',
    asyncHandler(async (req: Request, res: Response) => {
      const token =
        typeof req.body?.token === 'string'
          ? req.body.token
          : typeof req.query.token === 'string'
            ? req.query.token
            : '';
      const data = await service.unsubscribeByToken(token);
      res.status(200).json({ data });
    })
  );

  router.get(
    '/preferences',
    requireAuth,
    resolveTenant(),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant || !req.user) throw unauthorized('Authentication required');
      const data = await service.getPreferences(req.tenant.id, req.user.sub);
      res.status(200).json({ data });
    })
  );

  router.patch(
    '/preferences',
    requireAuth,
    resolveTenant(),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant || !req.user) throw unauthorized('Authentication required');
      const parsed = preferencesSchema.safeParse(req.body);
      if (!parsed.success) {
        throw badRequest('invitationsOptOut boolean is required');
      }
      const data = await service.updatePreferences(
        req.tenant.id,
        req.user.sub,
        parsed.data.invitationsOptOut
      );
      res.status(200).json({ data });
    })
  );

  return router;
}
