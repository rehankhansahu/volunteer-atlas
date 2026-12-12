import { cacheAside, type CacheAsideResult } from '../../cache/cache-aside.js';
import {
  buildPublicTenantsKey,
  CACHE_TTL,
  invalidatePublicTenantsCache,
} from '../../cache/cache-keys.js';
import type { Role, TenantRecord } from '../../domain/types.js';
import { publishAuditEvent } from '../../kafka/kafka.producer.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { TenantsRepository, type TenantStatsRecord } from './tenants.repository.js';

export interface PublicTenantItem {
  id: string;
  name: string;
  slug: string;
  tagline: string | null;
}

export class TenantsService {
  constructor(private readonly repo = new TenantsRepository()) {}

  async listPublicTenants(): Promise<CacheAsideResult<PublicTenantItem[]>> {
    return cacheAside({
      key: buildPublicTenantsKey(),
      ttlSeconds: CACHE_TTL.PUBLIC_TENANTS,
      fetcher: async () => {
        const tenants = await this.repo.listActive();
        return tenants.map((t) => ({
          id: t.id,
          name: t.name,
          slug: t.slug,
          tagline: t.tagline,
        }));
      },
    });
  }

  async listAllManagedTenants(): Promise<TenantStatsRecord[]> {
    return this.repo.listAllWithStats();
  }

  async getTenantForActor(
    requestedTenantId: string,
    actor: { tenantId: string; role: Role }
  ): Promise<TenantRecord> {
    if (actor.role !== 'SUPER_ADMIN' && requestedTenantId !== actor.tenantId) {
      throw forbidden(
        'Cross-tenant access denied: you can only view your own organization',
        'CROSS_TENANT_ACCESS_DENIED'
      );
    }
    const tenant = await this.repo.findById(requestedTenantId);
    if (!tenant) {
      throw notFound('Organization not found');
    }
    return tenant;
  }

  async createTenant(
    input: {
      name: string;
      slug: string;
      tagline?: string;
      admin?: { name: string; username: string; email: string; password: string };
    },
    actor?: { userId: string; tenantId: string; requestId?: string }
  ): Promise<TenantRecord> {
    const existing = await this.repo.findBySlug(input.slug);
    if (existing) {
      throw conflict(`Organization slug '${input.slug}' already exists`);
    }
    const { tenant, adminUserId } = await this.repo.create(input);
    await invalidatePublicTenantsCache();

    void publishAuditEvent({
      tenantId: tenant.id,
      actorUserId: actor?.userId ?? null,
      action: 'TENANT_CREATED',
      entityType: 'tenant',
      entityId: tenant.id,
      metadata: {
        slug: tenant.slug,
        name: tenant.name,
        seededAdminUserId: adminUserId,
      },
      requestId: actor?.requestId,
      timestamp: new Date().toISOString(),
    });

    return tenant;
  }

  async updateTenant(
    id: string,
    input: { name?: string; tagline?: string | null; isActive?: boolean },
    actor: { userId: string; tenantId: string; requestId?: string }
  ): Promise<TenantRecord> {
    const existing = await this.repo.findById(id);
    if (!existing) {
      throw notFound('Organization not found');
    }
    if (id === actor.tenantId && input.isActive === false) {
      throw badRequest('You cannot suspend your own active platform organization');
    }

    const updated = await this.repo.updateById(id, input);
    if (!updated) {
      throw notFound('Organization not found');
    }
    await invalidatePublicTenantsCache();

    void publishAuditEvent({
      tenantId: updated.id,
      actorUserId: actor.userId,
      action:
        input.isActive !== undefined && input.isActive !== existing.is_active
          ? updated.is_active
            ? 'TENANT_ACTIVATED'
            : 'TENANT_SUSPENDED'
          : 'TENANT_UPDATED',
      entityType: 'tenant',
      entityId: updated.id,
      metadata: {
        slug: updated.slug,
        isActive: updated.is_active,
      },
      requestId: actor.requestId,
      timestamp: new Date().toISOString(),
    });

    return updated;
  }
}
