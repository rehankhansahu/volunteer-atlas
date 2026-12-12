import { toSafeUser, type SafeUser } from '../../domain/types.js';
import { notFound } from '../../utils/errors.js';
import { UsersRepository } from './users.repository.js';

export class UsersService {
  constructor(private readonly repo = new UsersRepository()) {}

  async getUserByIdInTenant(userId: string, tenantId: string): Promise<SafeUser> {
    const user = await this.repo.findByIdInTenant(userId, tenantId);
    if (!user) {
      throw notFound('User not found in this organization');
    }
    return toSafeUser(user);
  }
}
