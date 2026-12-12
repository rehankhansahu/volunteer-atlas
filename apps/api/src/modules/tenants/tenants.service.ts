import { cacheAside, type CacheAsideResult } from '../../cache/cache-aside.js';
import {
  buildPublicTenantsKey,
  CACHE_TTL,
  invalidatePublicTenantsCache,
} from '../../cache/cache-keys.js';
import type { Role, TenantRecord } from '../../domain/types.js';
import { conflict, forbidden, notFound } from '../../utils/errors.js';
import { TenantsRepository } from './tenants.repository.js';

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

  async createTenant(input: {
    name: string;
    slug: string;
    tagline?: string;
  }): Promise<TenantRecord> {
    const existing = await this.repo.findBySlug(input.slug);
    if (existing) {
      throw conflict(`Organization slug '${input.slug}' already exists`);
    }
    const created = await this.repo.create(input);
    await invalidatePublicTenantsCache();
    return created;
  }
}
