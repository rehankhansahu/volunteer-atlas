import { query } from '../../config/database.js';
import type { TenantRecord } from '../../domain/types.js';

export class TenantsRepository {
  async listActive(): Promise<TenantRecord[]> {
    const res = await query<TenantRecord>(
      'SELECT id, name, slug, tagline, is_active, created_at, updated_at FROM tenants WHERE is_active = TRUE ORDER BY name ASC'
    );
    return res.rows;
  }

  async findById(id: string): Promise<TenantRecord | null> {
    const res = await query<TenantRecord>(
      'SELECT id, name, slug, tagline, is_active, created_at, updated_at FROM tenants WHERE id = $1 LIMIT 1',
      [id]
    );
    return res.rows[0] ?? null;
  }

  async findBySlug(slug: string): Promise<TenantRecord | null> {
    const res = await query<TenantRecord>(
      'SELECT id, name, slug, tagline, is_active, created_at, updated_at FROM tenants WHERE slug = $1 LIMIT 1',
      [slug]
    );
    return res.rows[0] ?? null;
  }

  async create(input: { name: string; slug: string; tagline?: string }): Promise<TenantRecord> {
    const res = await query<TenantRecord>(
      `INSERT INTO tenants (name, slug, tagline)
       VALUES ($1, $2, $3)
       RETURNING id, name, slug, tagline, is_active, created_at, updated_at`,
      [input.name, input.slug, input.tagline ?? null]
    );
    return res.rows[0];
  }
}
