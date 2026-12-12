import type { Role, TenantRecord } from '../../domain/types.js';
import { conflict, forbidden, notFound } from '../../utils/errors.js';
import { TenantsRepository } from './tenants.repository.js';

export class TenantsService {
  constructor(private readonly repo = new TenantsRepository()) {}

  async listPublicTenants(): Promise<
    Array<{ id: string; name: string; slug: string; tagline: string | null }>
  > {
    const tenants = await this.repo.listActive();
    return tenants.map((t) => ({
      id: t.id,
      name: t.name,
      slug: t.slug,
      tagline: t.tagline,
    }));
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
    return this.repo.create(input);
  }
}
