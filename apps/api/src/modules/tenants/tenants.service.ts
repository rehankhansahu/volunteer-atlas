import {
  buildAdminDashboardKey,
  buildPublicTenantsKey,
  CACHE_TTL,
  invalidatePublicTenantsCache,
} from '../../cache/cache-keys.js';
import { getRedisClient } from '../../cache/redis.js';
import { withTransaction } from '../../config/database.js';
import type { Role, TenantRecord } from '../../domain/types.js';
import { publishAuditEvent } from '../../kafka/kafka.producer.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import {
  acquireSuperAdminDeleteLock,
  checkSuperAdminDeleteRateLimit,
  releaseSuperAdminDeleteLock,
} from '../../utils/superadmin-delete-guard.js';
import { TenantsRepository, type TenantStatsRecord } from './tenants.repository.js';

import { cacheAside, type CacheAsideResult } from '../../cache/cache-aside.js';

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

  async deleteTenantBySuperAdmin(
    id: string,
    input: { confirmSlug: string; archiveDownloaded: boolean },
    actor: { userId: string; tenantId: string; requestId?: string }
  ): Promise<{
    deleted: true;
    tenantId: string;
    slug: string;
    counts: { users: number; events: number; certificates: number };
  }> {
    if (!input.archiveDownloaded) {
      throw new AppError(
        400,
        'ARCHIVE_REQUIRED',
        'Please download the organization TXT export archive before deleting.'
      );
    }

    const target = await this.repo.findById(id);
    if (!target) {
      throw notFound('Organization not found');
    }
    if (target.slug === 'comsats-welfare') {
      throw forbidden(
        'Root platform organization (comsats-welfare) cannot be deleted.',
        'ROOT_TENANT_PROTECTED'
      );
    }
    if (input.confirmSlug.trim().toLowerCase() !== target.slug.toLowerCase()) {
      throw new AppError(
        400,
        'CONFIRM_SLUG_MISMATCH',
        `Confirmation slug does not match "${target.slug}".`
      );
    }

    await checkSuperAdminDeleteRateLimit(actor.userId);
    const lockToken = await acquireSuperAdminDeleteLock();

    try {
      const result = await withTransaction(async (client) => {
        const statsRes = await client.query<{
          users_count: number;
          events_count: number;
          certs_count: number;
        }>(
          `SELECT
             (SELECT COUNT(*)::int FROM users WHERE tenant_id = $1) AS users_count,
             (SELECT COUNT(*)::int FROM events WHERE tenant_id = $1) AS events_count,
             (SELECT COUNT(*)::int FROM certificates WHERE tenant_id = $1) AS certs_count`,
          [target.id]
        );
        const s = statsRes.rows[0] ?? { users_count: 0, events_count: 0, certs_count: 0 };

        // Save PII-free archive summary row
        await client.query(
          `INSERT INTO organization_archive_summary
             (org_name, slug, status, events_count, volunteers_count, certificates_count)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            target.name,
            target.slug,
            target.status ?? (target.is_active ? 'ACTIVE' : 'SUSPENDED'),
            s.events_count,
            s.users_count,
            s.certs_count,
          ]
        );

        // Anonymize existing audit logs for this tenant and record TENANT_DELETED on root tenant
        await client.query(
          `UPDATE audit_logs
           SET actor_user_id = NULL, metadata = '{}'::jsonb
           WHERE tenant_id = $1`,
          [target.id]
        );

        const rootRes = await client.query<{ id: string }>(
          `SELECT id FROM tenants WHERE slug = 'comsats-welfare' LIMIT 1`
        );
        const rootTenantId = rootRes.rows[0]?.id ?? actor.tenantId;
        await client.query(
          `INSERT INTO audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, request_id, metadata)
           VALUES ($1, $2, 'TENANT_DELETED', 'tenant', NULL, $3, $4)`,
          [
            rootTenantId,
            actor.userId,
            actor.requestId ?? null,
            JSON.stringify({
              slug: target.slug,
              usersDeleted: s.users_count,
              eventsDeleted: s.events_count,
              certificatesDeleted: s.certs_count,
            }),
          ]
        );

        // Cascade delete tenant and all scoped data in a single statement
        await client.query(`DELETE FROM tenants WHERE id = $1`, [target.id]);

        return {
          users: s.users_count,
          events: s.events_count,
          certificates: s.certs_count,
        };
      });

      const redis = getRedisClient();
      if (redis) {
        void redis
          .del(
            buildPublicTenantsKey(),
            buildAdminDashboardKey(target.id),
            `tenant:${target.id}:events:ver`
          )
          .catch(() => undefined);
      }

      return { deleted: true, tenantId: target.id, slug: target.slug, counts: result };
    } finally {
      await releaseSuperAdminDeleteLock(lockToken);
    }
  }
}
