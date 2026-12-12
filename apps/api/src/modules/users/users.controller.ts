import type { Request, Response } from 'express';
import { unauthorized } from '../../utils/errors.js';
import { paramString } from '../../utils/request.js';
import { UsersService } from './users.service.js';

export class UsersController {
  constructor(private readonly service = new UsersService()) {}

  getById = async (req: Request, res: Response): Promise<void> => {
    if (!req.tenant) throw unauthorized();
    const user = await this.service.getUserByIdInTenant(paramString(req.params.id), req.tenant.id);
    res.status(200).json({ data: user });
  };
}
