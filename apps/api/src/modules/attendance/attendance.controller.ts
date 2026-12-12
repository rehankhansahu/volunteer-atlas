import type { Request, Response } from 'express';
import { z } from 'zod';
import { ATTENDANCE_STATUSES } from '../../domain/constants.js';
import { unauthorized } from '../../utils/errors.js';
import { paramString } from '../../utils/request.js';
import { AttendanceService } from './attendance.service.js';

const listAttendanceQuerySchema = z.object({
  eventId: z.string().uuid().optional(),
});

const saveAttendanceSchema = z.object({
  records: z
    .array(
      z.object({
        volunteerId: z.string().uuid(),
        status: z.enum(ATTENDANCE_STATUSES),
      })
    )
    .min(1),
});

const qrCheckInSchema = z.object({
  token: z.string().trim().min(10),
});

export class AttendanceController {
  constructor(private readonly service = new AttendanceService()) {}

  list = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const q = listAttendanceQuerySchema.parse(req.query);
    const records = await this.service.listAttendance({
      tenantId: req.tenant.id,
      volunteerId: req.user.role === 'VOLUNTEER' ? req.user.sub : undefined,
      eventId: q.eventId,
    });
    res.status(200).json({ data: records });
  };

  getEventForm = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const data = await this.service.getEventAttendanceForm(
      paramString(req.params.eventId, 'eventId'),
      req.tenant.id
    );
    res.status(200).json({ data });
  };

  save = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const body = saveAttendanceSchema.parse(req.body);
    const saved = await this.service.saveEventAttendance({
      tenantId: req.tenant.id,
      eventId: paramString(req.params.eventId, 'eventId'),
      markedBy: req.user.sub,
      records: body.records,
    });
    res.status(200).json({ data: saved });
  };

  getEventQr = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const qr = await this.service.getEventCheckInQr({
      tenantId: req.tenant.id,
      eventId: paramString(req.params.eventId, 'eventId'),
    });
    res.status(200).json({ data: qr });
  };

  checkInWithQr = async (req: Request, res: Response): Promise<void> => {
    if (!req.user || !req.tenant) throw unauthorized();
    const body = qrCheckInSchema.parse(req.body);
    const result = await this.service.checkInWithQrToken({
      tenantId: req.tenant.id,
      volunteerId: req.user.sub,
      token: body.token,
      requestId: req.requestId,
    });
    res.status(200).json({ data: result });
  };
}
