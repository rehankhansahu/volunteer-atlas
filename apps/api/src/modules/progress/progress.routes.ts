import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.middleware.js';
import { requireRole } from '../../middleware/rbac.middleware.js';
import { resolveTenant } from '../../middleware/tenant.middleware.js';
import { unauthorized } from '../../utils/errors.js';
import { asyncHandler, paramString } from '../../utils/request.js';
import { ProgressService } from './progress.service.js';

const taskCreateSchema = z.object({
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().max(1000).optional().nullable(),
  weight: z.coerce.number().int().min(1).max(100).default(1),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});

const taskUpdateSchema = taskCreateSchema.partial();

const toggleTaskSchema = z.object({
  completed: z.boolean(),
});

const adminUpdateSchema = z.object({
  status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']).optional(),
  hoursContributed: z.coerce.number().min(0).max(1000).nullable().optional(),
  adminNote: z.string().trim().max(1000).nullable().optional(),
  verifyTaskIds: z.array(z.string().uuid()).optional(),
  unverifyTaskIds: z.array(z.string().uuid()).optional(),
});

export function createProgressRouter(): Router {
  const router = Router();
  const service = new ProgressService();

  // Volunteer: own progress across approved events
  router.get(
    '/me',
    requireAuth,
    resolveTenant(),
    requireRole('VOLUNTEER'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) throw unauthorized();
      const data = await service.getVolunteerProgress(req.user.sub, req.tenant.id);
      res.status(200).json({ data });
    })
  );

  // Volunteer: tick/untick own task
  router.post(
    '/events/:eventId/tasks/:taskId/toggle',
    requireAuth,
    resolveTenant(),
    requireRole('VOLUNTEER'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) throw unauthorized();
      const body = toggleTaskSchema.parse(req.body);
      const data = await service.volunteerToggleTask({
        tenantId: req.tenant.id,
        eventId: paramString(req.params.eventId),
        taskId: paramString(req.params.taskId),
        volunteerId: req.user.sub,
        completed: body.completed,
      });
      res.status(200).json({ data });
    })
  );

  // Admin: list events overview for progress tracking
  router.get(
    '/events',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant) throw unauthorized();
      const data = await service.listAdminEventsOverview(req.tenant.id);
      res.status(200).json({ data });
    })
  );

  // Admin: event progress detail (tasks + volunteers + read-only attendance badge)
  router.get(
    '/events/:eventId',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.tenant) throw unauthorized();
      const data = await service.getAdminEventProgress(
        paramString(req.params.eventId),
        req.tenant.id
      );
      res.status(200).json({ data });
    })
  );

  // Admin: tasks CRUD
  router.post(
    '/events/:eventId/tasks',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) throw unauthorized();
      const body = taskCreateSchema.parse(req.body);
      const data = await service.createEventTask({
        tenantId: req.tenant.id,
        eventId: paramString(req.params.eventId),
        title: body.title,
        description: body.description,
        weight: body.weight,
        sortOrder: body.sortOrder,
        actorUserId: req.user.sub,
      });
      res.status(201).json({ data });
    })
  );

  router.patch(
    '/events/:eventId/tasks/:taskId',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) throw unauthorized();
      const body = taskUpdateSchema.parse(req.body);
      const data = await service.updateEventTask({
        tenantId: req.tenant.id,
        eventId: paramString(req.params.eventId),
        taskId: paramString(req.params.taskId),
        title: body.title,
        description: body.description,
        weight: body.weight,
        sortOrder: body.sortOrder,
        actorUserId: req.user.sub,
      });
      res.status(200).json({ data });
    })
  );

  router.delete(
    '/events/:eventId/tasks/:taskId',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) throw unauthorized();
      await service.deleteEventTask({
        tenantId: req.tenant.id,
        eventId: paramString(req.params.eventId),
        taskId: paramString(req.params.taskId),
        actorUserId: req.user.sub,
      });
      res.status(200).json({ data: { deleted: true } });
    })
  );

  // Admin: update individual volunteer progress / verify tasks
  router.patch(
    '/events/:eventId/volunteers/:volunteerId',
    requireAuth,
    resolveTenant(),
    requireRole('TENANT_ADMIN', 'SUPER_ADMIN'),
    asyncHandler(async (req: Request, res: Response) => {
      if (!req.user || !req.tenant) throw unauthorized();
      const body = adminUpdateSchema.parse(req.body);
      const data = await service.adminUpdateProgress({
        tenantId: req.tenant.id,
        eventId: paramString(req.params.eventId),
        volunteerId: paramString(req.params.volunteerId),
        actorUserId: req.user.sub,
        status: body.status,
        hoursContributed: body.hoursContributed,
        adminNote: body.adminNote,
        verifyTaskIds: body.verifyTaskIds,
        unverifyTaskIds: body.unverifyTaskIds,
      });
      res.status(200).json({ data });
    })
  );

  return router;
}
