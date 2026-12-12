import { cacheAside, type CacheAsideResult } from '../../cache/cache-aside.js';
import { buildAdminDashboardKey, CACHE_TTL } from '../../cache/cache-keys.js';
import { toSafeUser, type SafeUser } from '../../domain/types.js';
import { notFound } from '../../utils/errors.js';
import { buildPaginatedResult, type PaginatedResult } from '../../utils/pagination.js';
import {
  UsersRepository,
  type AdminDashboardStats,
  type VolunteerDashboardStats,
  type VolunteerListRow,
} from './users.repository.js';

export class UsersService {
  constructor(private readonly repo = new UsersRepository()) {}

  async listVolunteers(input: {
    tenantId: string;
    page: number;
    limit: number;
    search?: string;
    department?: string;
    sortBy: 'name' | 'created_at' | 'department';
    sortOrder: 'asc' | 'desc';
  }): Promise<PaginatedResult<VolunteerListRow>> {
    const { rows, total } = await this.repo.listVolunteersInTenant(input);
    return buildPaginatedResult(rows, total, input.page, input.limit);
  }

  async getUserByIdInTenant(
    userId: string,
    tenantId: string
  ): Promise<{
    user: SafeUser;
    activities: Awaited<ReturnType<UsersRepository['getVolunteerActivity']>>;
  }> {
    const user = await this.repo.findByIdInTenant(userId, tenantId);
    if (!user) {
      throw notFound('User not found in this organization');
    }
    const activities = await this.repo.getVolunteerActivity(userId, tenantId);
    return { user: toSafeUser(user), activities };
  }

  async getAdminDashboard(tenantId: string): Promise<CacheAsideResult<AdminDashboardStats>> {
    return cacheAside({
      key: buildAdminDashboardKey(tenantId),
      ttlSeconds: CACHE_TTL.ADMIN_DASHBOARD,
      fetcher: () => this.repo.getAdminDashboardStats(tenantId),
    });
  }

  async getVolunteerDashboard(
    volunteerId: string,
    tenantId: string
  ): Promise<{ stats: VolunteerDashboardStats; volunteer: SafeUser }> {
    const user = await this.repo.findByIdInTenant(volunteerId, tenantId);
    if (!user) {
      throw notFound('Volunteer profile not found');
    }
    const stats = await this.repo.getVolunteerDashboardStats(volunteerId, tenantId);
    return { stats, volunteer: toSafeUser(user) };
  }
}
