import crypto from 'node:crypto';
import { query, withTransaction } from '../../config/database.js';

export interface CertificateRow {
  id: string;
  tenant_id: string;
  volunteer_id: string;
  event_id: string;
  certificate_code: string;
  issue_date: Date;
  pdf_status: 'pending' | 'generated' | 'failed';
  pdf_generated_at: Date | null;
  created_at: Date;
  updated_at: Date;
  volunteer_name?: string;
  volunteer_email?: string;
  volunteer_department?: string | null;
  event_name?: string;
  event_date?: Date;
  venue?: string;
  organization_name?: string;
}

export interface CertificatePublicVerificationRow {
  certificate_code: string;
  issue_date: Date;
  pdf_status: 'pending' | 'generated' | 'failed';
  volunteer_name: string;
  volunteer_department: string | null;
  event_name: string;
  event_date: Date;
  venue: string;
  organization_name: string;
  organization_slug: string;
}

export class CertificatesRepository {
  async findByIdAnyTenant(id: string): Promise<CertificateRow | null> {
    const res = await query<CertificateRow>(`SELECT * FROM certificates WHERE id = $1 LIMIT 1`, [
      id,
    ]);
    return res.rows[0] ?? null;
  }

  async findPublicByCode(
    certificateCode: string
  ): Promise<CertificatePublicVerificationRow | null> {
    const res = await query<CertificatePublicVerificationRow>(
      `SELECT
         c.certificate_code,
         c.issue_date,
         c.pdf_status,
         COALESCE(u.name, c.volunteer_name_snapshot, 'Deleted Volunteer') AS volunteer_name,
         CASE WHEN u.id IS NULL THEN NULL ELSE u.department END AS volunteer_department,
         COALESCE(e.event_name, c.event_name_snapshot, 'Deleted Event') AS event_name,
         COALESCE(e.event_date, c.issue_date) AS event_date,
         COALESCE(e.venue, 'N/A') AS venue,
         COALESCE(t.name, c.organization_name_snapshot, 'Volunteer Atlas') AS organization_name,
         COALESCE(t.slug, 'archived') AS organization_slug
       FROM certificates c
       LEFT JOIN users u ON u.id = c.volunteer_id AND u.tenant_id = c.tenant_id
       LEFT JOIN events e ON e.id = c.event_id AND e.tenant_id = c.tenant_id
       JOIN tenants t ON t.id = c.tenant_id
       WHERE UPPER(c.certificate_code) = UPPER($1) AND t.is_active = TRUE
       LIMIT 1`,
      [certificateCode.trim()]
    );
    return res.rows[0] ?? null;
  }

  async findDetailedByIdInTenant(id: string, tenantId: string): Promise<CertificateRow | null> {
    const res = await query<CertificateRow>(
      `SELECT
         c.*,
         COALESCE(u.name, c.volunteer_name_snapshot, 'Deleted Volunteer') AS volunteer_name,
         u.email AS volunteer_email,
         CASE WHEN u.id IS NULL THEN NULL ELSE u.department END AS volunteer_department,
         COALESCE(e.event_name, c.event_name_snapshot, 'Deleted Event') AS event_name,
         COALESCE(e.event_date, c.issue_date) AS event_date,
         COALESCE(e.venue, 'N/A') AS venue,
         COALESCE(t.name, c.organization_name_snapshot, 'Volunteer Atlas') AS organization_name
       FROM certificates c
       LEFT JOIN users u ON u.id = c.volunteer_id AND u.tenant_id = c.tenant_id
       LEFT JOIN events e ON e.id = c.event_id AND e.tenant_id = c.tenant_id
       JOIN tenants t ON t.id = c.tenant_id
       WHERE c.id = $1 AND c.tenant_id = $2
       LIMIT 1`,
      [id, tenantId]
    );
    return res.rows[0] ?? null;
  }

  async listInTenant(input: {
    tenantId: string;
    volunteerId?: string;
    eventId?: string;
    page: number;
    limit: number;
  }): Promise<{ rows: CertificateRow[]; total: number }> {
    const conditions: string[] = ['c.tenant_id = $1'];
    const params: unknown[] = [input.tenantId];

    if (input.volunteerId) {
      params.push(input.volunteerId);
      conditions.push(`c.volunteer_id = $${params.length}`);
    }
    if (input.eventId) {
      params.push(input.eventId);
      conditions.push(`c.event_id = $${params.length}`);
    }

    const whereSql = conditions.join(' AND ');
    const countRes = await query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM certificates c WHERE ${whereSql}`,
      params
    );
    const total = countRes.rows[0]?.total ?? 0;

    const offset = (input.page - 1) * input.limit;
    const listParams = [...params, input.limit, offset];
    const listRes = await query<CertificateRow>(
      `SELECT
         c.*,
         u.name AS volunteer_name,
         u.email AS volunteer_email,
         u.department AS volunteer_department,
         e.event_name,
         e.event_date,
         e.venue,
         t.name AS organization_name
       FROM certificates c
       JOIN users u ON u.id = c.volunteer_id AND u.tenant_id = c.tenant_id
       JOIN events e ON e.id = c.event_id AND e.tenant_id = c.tenant_id
       JOIN tenants t ON t.id = c.tenant_id
       WHERE ${whereSql}
       ORDER BY c.issue_date DESC, c.created_at DESC
       LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
      listParams
    );

    return { rows: listRes.rows, total };
  }

  async generateForPresentVolunteers(input: {
    tenantId: string;
    tenantSlug: string;
    eventId: string;
  }): Promise<CertificateRow[]> {
    return withTransaction(async (client) => {
      const presentRes = await client.query<{ volunteer_id: string }>(
        `SELECT volunteer_id FROM attendance
         WHERE tenant_id = $1 AND event_id = $2 AND attendance_status = 'present'`,
        [input.tenantId, input.eventId]
      );

      const generated: CertificateRow[] = [];
      const prefix = `VA-${input.tenantSlug.slice(0, 3).toUpperCase()}`;

      for (const row of presentRes.rows) {
        const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
        const certCode = `${prefix}-${suffix}`;
        const res = await client.query<CertificateRow>(
          `INSERT INTO certificates (tenant_id, volunteer_id, event_id, certificate_code, issue_date, pdf_status, pdf_generated_at)
           VALUES ($1, $2, $3, $4, CURRENT_DATE, 'generated', NOW())
           ON CONFLICT (tenant_id, volunteer_id, event_id) DO UPDATE
             SET pdf_status = 'generated',
                 pdf_generated_at = COALESCE(certificates.pdf_generated_at, NOW()),
                 updated_at = NOW()
           RETURNING *`,
          [input.tenantId, row.volunteer_id, input.eventId, certCode]
        );
        generated.push(res.rows[0]);
      }

      return generated;
    });
  }
}
