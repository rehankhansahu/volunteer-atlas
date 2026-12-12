import type { Request, Response } from 'express';
import { z } from 'zod';
import { VOLUNTEER_ROLES } from '../../domain/constants.js';
import { unauthorized } from '../../utils/errors.js';
import { paramString } from '../../utils/request.js';
import { RolesService } from './roles.service.js';

const listRolesQuerySchema = z.object({
  eventId: z.string().uuid().optional(),
});

const assignRolesSchema = z.object({
  assignments: z
    .array(
      z.object({
        volunteerId: z.string().uuid(),
        roleName: z.enum(VOLUNTEER_ROLES),
      })
    )
    .min(1),
});

export class RolesController {
  constructor(private readonly service = new RolesService()) {}

  list = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const q = listRolesQuerySchema.parse(req.query);
    const roles = await this.service.listRoles({
      tenantId: req.tenant.id,
      volunteerId: req.user.role === 'VOLUNTEER' ? req.user.sub : undefined,
      eventId: q.eventId,
    });
    res.status(200).json({ data: roles });
  };

  getEventForm = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const data = await this.service.getEventRoleForm(
      paramString(req.params.eventId, 'eventId'),
      req.tenant.id
    );
    res.status(200).json({ data });
  };

  assign = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const body = assignRolesSchema.parse(req.body);
    const saved = await this.service.assignRolesForEvent({
      tenantId: req.tenant.id,
      eventId: paramString(req.params.eventId, 'eventId'),
      assignedBy: req.user.sub,
      assignments: body.assignments,
    });
    res.status(200).json({ data: saved });
  };
}
