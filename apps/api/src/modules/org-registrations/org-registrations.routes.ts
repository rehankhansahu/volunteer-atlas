import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { badRequest, unauthorized } from '../../utils/errors.js';
import { asyncHandler, paramString } from '../../utils/request.js';
import { OrgRegistrationsService } from './org-registrations.service.js';

const registerOrgSchema = z.object({
  orgName: z.string().trim().min(2).max(150),
  orgType: z.enum(['NGO', 'Society', 'Institute', 'Other']),
  city: z.string().trim().min(2).max(100),
  country: z.string().trim().min(2).max(100),
  officialEmail: z.string().trim().email().max(255),
  phone: z.string().trim().min(5).max(30),
  website: z.string().trim().url().max(500).optional().or(z.literal('')),
  description: z.string().trim().min(10).max(2000),
  plannedEventTypes: z.string().trim().min(3).max(255),
  firstPlannedEvent: z.string().trim().min(3).max(255),
  expectedVolunteers: z.coerce.number().int().min(1).max(100000),
  applicantName: z.string().trim().min(2).max(150),
  applicantEmail: z.string().trim().email().max(255),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128)
    .regex(/[A-Za-z]/, 'Password must include a letter')
    .regex(/[0-9]/, 'Password must include a number'),
  honeypot: z.string().optional(),
});

const googleDraftSchema = registerOrgSchema
  .omit({ password: true, applicantEmail: true, applicantName: true })
  .extend({
    applicantName: z.string().trim().max(150).optional(),
  });

const rejectSchema = z.object({
  reason: z.string().trim().min(5, 'Rejection reason is required (min 5 characters)').max(1000),
});

export function createOrgRegistrationsRouter(): Router {
  const router = Router();
  const service = new OrgRegistrationsService();

  router.post(
    '/',
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = registerOrgSchema.safeParse(req.body);
      if (!parsed.success) {
        throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid registration payload');
      }
      const data = await service.registerOrganization(parsed.data, req.ip ?? 'unknown');
      const statusCode = 'alreadySubmitted' in data && data.alreadySubmitted ? 200 : 201;
      res.status(statusCode).json({ data });
    })
  );

  router.post(
    '/google-draft',
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = googleDraftSchema.safeParse(req.body);
      if (!parsed.success) {
        throw badRequest(parsed.error.issues[0]?.message ?? 'Invalid organization details');
      }
      const data = await service.createGoogleRegistrationDraft(parsed.data, req.ip ?? 'unknown');
      res.status(201).json({ data });
    })
  );

  router.get(
    '/verify-email',
    asyncHandler(async (req: Request, res: Response) => {
      const token = typeof req.query.token === 'string' ? req.query.token : '';
      const data = await service.verifyEmail(token);
      res.status(200).json({ data });
    })
  );

  router.get(
    '/my-status',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) {
        throw unauthorized('Authentication required');
      }
      const data = await service.getMyStatus(req.user.tenantId);
      res.status(200).json({ data });
    })
  );

  router.post(
    '/acknowledge',
    requireAuth,
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) {
        throw unauthorized('Authentication required');
      }
      const data = await service.acknowledgeAndPurge(req.user.tenantId);
      res.status(200).json({ data });
    })
  );

  router.get(
    '/archive-history',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(async (_req: Request, res: Response) => {
      const data = await service.listArchiveSummaries();
      res.status(200).json({ data });
    })
  );

  router.delete(
    '/archive-history/:id',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw unauthorized('Authentication required');
      const data = await service.deleteArchiveSummary(paramString(req.params.id), req.user.sub);
      res.status(200).json({ data });
    })
  );

  router.post(
    '/:id/purge-rejected',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      const archiveDownloaded = req.body?.archiveDownloaded === true;
      const data = await service.purgeRejectedBySuperAdmin(
        paramString(req.params.id),
        archiveDownloaded
      );
      res.status(200).json({ data });
    })
  );

  router.get(
    '/',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      const rawStatus = typeof req.query.status === 'string' ? req.query.status : undefined;
      const status =
        rawStatus === 'PENDING_REVIEW' || rawStatus === 'APPROVED' || rawStatus === 'REJECTED'
          ? rawStatus
          : undefined;
      const data = await service.listForSuperAdmin(status);
      res.status(200).json({ data });
    })
  );

  router.post(
    '/:id/approve',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw unauthorized('Authentication required');
      const data = await service.approveRequest(paramString(req.params.id), req.user.sub);
      res.status(200).json({ data });
    })
  );

  router.post(
    '/:id/reject',
    requireAuth,
    resolveTenant({ allowSuperAdminHeaderOverride: true }),
    requireRole('SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user) throw unauthorized('Authentication required');
      const parsed = rejectSchema.safeParse(req.body);
      if (!parsed.success) {
        throw badRequest(parsed.error.issues[0]?.message ?? 'Rejection reason is required');
      }
      const data = await service.rejectRequest(
        paramString(req.params.id),
        req.user.sub,
        parsed.data.reason
      );
      res.status(200).json({ data });
    })
  );

  return router;
}
