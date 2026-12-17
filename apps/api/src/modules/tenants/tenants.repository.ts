import bcrypt from 'bcryptjs';
import { query, withTransaction } from '../../config/database.js';
import type { TenantRecord } from '../../domain/types.js';

export interface TenantStatsRecord extends TenantRecord {
  users_count: number;
  events_count: number;
  applications_count: number;
  certificates_count: number;
}

export class TenantsRepository {
  async listActive(): Promise<TenantRecord[]> {
    const res = await query<TenantRecord>(
      `SELECT id, name, slug, tagline, is_active, status, created_at, updated_at
       FROM tenants
       WHERE is_active = TRUE AND status = 'ACTIVE'
       ORDER BY name ASC`
    );
    return res.rows;
  }

  async listAllWithStats(): Promise<TenantStatsRecord[]> {
    const res = await query<TenantStatsRecord>(
      `SELECT
         t.id,
         t.name,
         t.slug,
         t.tagline,
         t.is_active,
         t.created_at,
         t.updated_at,
         COALESCE(u.cnt, 0)::int AS users_count,
         COALESCE(e.cnt, 0)::int AS events_count,
         COALESCE(a.cnt, 0)::int AS applications_count,
         COALESCE(c.cnt, 0)::int AS certificates_count
       FROM tenants t
       LEFT JOIN (SELECT tenant_id, COUNT(*) AS cnt FROM users GROUP BY tenant_id) u ON u.tenant_id = t.id
       LEFT JOIN (SELECT tenant_id, COUNT(*) AS cnt FROM events GROUP BY tenant_id) e ON e.tenant_id = t.id
       LEFT JOIN (SELECT tenant_id, COUNT(*) AS cnt FROM event_applications GROUP BY tenant_id) a ON a.tenant_id = t.id
       LEFT JOIN (SELECT tenant_id, COUNT(*) AS cnt FROM certificates GROUP BY tenant_id) c ON c.tenant_id = t.id
       ORDER BY t.created_at DESC, t.name ASC`
    );
    return res.rows;
  }

  async findById(id: string): Promise<TenantRecord | null> {
    const res = await query<TenantRecord>(
      'SELECT id, name, slug, tagline, is_active, status, created_at, updated_at FROM tenants WHERE id = $1 LIMIT 1',
      [id]
    );
    return res.rows[0] ?? null;
  }

  async findBySlug(slug: string): Promise<TenantRecord | null> {
    const res = await query<TenantRecord>(
      'SELECT id, name, slug, tagline, is_active, status, created_at, updated_at FROM tenants WHERE slug = $1 LIMIT 1',
      [slug]
    );
    return res.rows[0] ?? null;
  }

  async findPendingOrRejectedByApplicantEmail(email: string): Promise<TenantRecord | null> {
    const res = await query<TenantRecord>(
      `SELECT t.id, t.name, t.slug, t.tagline, t.is_active, t.status, t.created_at, t.updated_at
       FROM tenants t
       JOIN users u ON u.tenant_id = t.id
       WHERE u.role = 'TENANT_ADMIN'
         AND LOWER(u.email) = LOWER($1)
         AND t.status IN ('PENDING_EMAIL_VERIFICATION', 'PENDING_REVIEW', 'REJECTED')
       ORDER BY t.created_at DESC
       LIMIT 1`,
      [email.trim()]
    );
    return res.rows[0] ?? null;
  }

  async create(input: {
    name: string;
    slug: string;
    tagline?: string;
    admin?: { name: string; username: string; email: string; password: string };
  }): Promise<{ tenant: TenantRecord; adminUserId: string | null }> {
    return withTransaction(async (client) => {
      const tenantRes = await client.query<TenantRecord>(
        `INSERT INTO tenants (name, slug, tagline)
         VALUES ($1, $2, $3)
         RETURNING id, name, slug, tagline, is_active, created_at, updated_at`,
        [input.name, input.slug, input.tagline ?? null]
      );
      const tenant = tenantRes.rows[0];
      let adminUserId: string | null = null;

      if (input.admin) {
        const hash = await bcrypt.hash(input.admin.password, 12);
        const userRes = await client.query<{ id: string }>(
          `INSERT INTO users (tenant_id, role, name, username, email, department, password_hash)
           VALUES ($1, 'TENANT_ADMIN', $2, $3, $4, 'Administration', $5)
           RETURNING id`,
          [tenant.id, input.admin.name, input.admin.username, input.admin.email.toLowerCase(), hash]
        );
        adminUserId = userRes.rows[0]?.id ?? null;
      }

      return { tenant, adminUserId };
    });
  }

  async updateById(
    id: string,
    input: { name?: string; tagline?: string | null; isActive?: boolean }
  ): Promise<TenantRecord | null> {
    const updates: string[] = [];
    const params: unknown[] = [];

    if (input.name !== undefined) {
      params.push(input.name);
      updates.push(`name = $${params.length}`);
    }
    if (input.tagline !== undefined) {
      params.push(input.tagline);
      updates.push(`tagline = $${params.length}`);
    }
    if (input.isActive !== undefined) {
      params.push(input.isActive);
      updates.push(`is_active = $${params.length}`);
    }
    if (updates.length === 0) {
      return this.findById(id);
    }

    updates.push('updated_at = NOW()');
    params.push(id);
    const res = await query<TenantRecord>(
      `UPDATE tenants
       SET ${updates.join(', ')}
       WHERE id = $${params.length}
       RETURNING id, name, slug, tagline, is_active, created_at, updated_at`,
      params
    );
    return res.rows[0] ?? null;
  }
}
