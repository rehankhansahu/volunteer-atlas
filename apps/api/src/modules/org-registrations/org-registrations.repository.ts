import crypto from 'node:crypto';
import { query, withTransaction } from '../../config/database.js';
import type { TenantStatus } from '../../domain/types.js';

export interface OrgRegistrationRow {
  id: string;
  tenant_id: string;
  tenant_slug?: string;
  tenant_status?: TenantStatus;
  org_name: string;
  org_type: 'NGO' | 'Society' | 'Institute' | 'Other';
  city: string;
  country: string;
  official_email: string;
  phone: string;
  website: string | null;
  description: string;
  planned_event_types: string;
  first_planned_event: string;
  expected_volunteers: number;
  applicant_name: string;
  applicant_email: string;
  status: 'PENDING_EMAIL_VERIFICATION' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  email_verified_at: string | null;
  submitted_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  decision: 'APPROVED' | 'REJECTED' | null;
  decision_reason: string | null;
  notice_acknowledged_at: string | null;
  purge_after: string | null;
}

export class OrgRegistrationsRepository {
  async slugExists(slug: string): Promise<boolean> {
    const res = await query<{ id: string }>('SELECT id FROM tenants WHERE slug = $1 LIMIT 1', [
      slug,
    ]);
    return (res.rowCount ?? 0) > 0;
  }

  async existsByEmailOrName(officialEmail: string, applicantEmail: string, orgName: string) {
    const res = await query<{ id: string }>(
      `SELECT id FROM tenant_registration_requests
       WHERE LOWER(official_email) = LOWER($1)
          OR LOWER(applicant_email) = LOWER($2)
          OR LOWER(org_name) = LOWER($3)
       LIMIT 1`,
      [officialEmail, applicantEmail, orgName]
    );
    if ((res.rowCount ?? 0) > 0) return true;

    const tRes = await query<{ id: string }>(
      `SELECT id FROM tenants WHERE LOWER(name) = LOWER($1) LIMIT 1`,
      [orgName]
    );
    return (tRes.rowCount ?? 0) > 0;
  }

  async isVolunteerEmail(email: string): Promise<boolean> {
    const res = await query<{ id: string }>(
      `SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND role = 'VOLUNTEER' LIMIT 1`,
      [email]
    );
    return (res.rowCount ?? 0) > 0;
  }

  async findPendingEmailVerificationByEmailAndName(
    applicantEmail: string,
    orgName: string
  ): Promise<{ id: string; tenant_id: string; slug: string; status: string } | null> {
    const res = await query<{ id: string; tenant_id: string; slug: string; status: string }>(
      `SELECT r.id, r.tenant_id, t.slug, r.status
       FROM tenant_registration_requests r
       JOIN tenants t ON t.id = r.tenant_id
       WHERE LOWER(r.applicant_email) = LOWER($1)
         AND LOWER(r.org_name) = LOWER($2)
         AND r.status = 'PENDING_EMAIL_VERIFICATION'
       LIMIT 1`,
      [applicantEmail, orgName]
    );
    return res.rows[0] ?? null;
  }

  async createRegistration(input: {
    orgName: string;
    slug: string;
    orgType: 'NGO' | 'Society' | 'Institute' | 'Other';
    city: string;
    country: string;
    officialEmail: string;
    phone: string;
    website: string | null;
    description: string;
    plannedEventTypes: string;
    firstPlannedEvent: string;
    expectedVolunteers: number;
    applicantName: string;
    applicantEmail: string;
    passwordHash: string;
    verificationTokenHash: string;
    verificationExpiresAt: Date;
  }): Promise<{ requestId: string; tenantId: string; userId: string }> {
    return withTransaction(async (client) => {
      const tenantRes = await client.query<{ id: string }>(
        `INSERT INTO tenants (name, slug, tagline, is_active, status)
         VALUES ($1, $2, $3, FALSE, 'PENDING_EMAIL_VERIFICATION')
         RETURNING id`,
        [input.orgName, input.slug, input.description.slice(0, 240)]
      );
      const tenantId = tenantRes.rows[0].id;

      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (tenant_id, role, name, username, email, phone, department, password_hash, is_active)
         VALUES ($1, 'TENANT_ADMIN', $2, $3, $4, $5, 'Administration', $6, FALSE)
         RETURNING id`,
        [
          tenantId,
          input.applicantName,
          input.applicantEmail.toLowerCase(),
          input.applicantEmail.toLowerCase(),
          input.phone,
          input.passwordHash,
        ]
      );
      const userId = userRes.rows[0].id;

      const reqRes = await client.query<{ id: string }>(
        `INSERT INTO tenant_registration_requests (
           tenant_id, org_name, org_type, city, country, official_email, phone, website,
           description, planned_event_types, first_planned_event, expected_volunteers,
           applicant_name, applicant_email, status, verification_token_hash, verification_expires_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'PENDING_EMAIL_VERIFICATION', $15, $16)
         RETURNING id`,
        [
          tenantId,
          input.orgName,
          input.orgType,
          input.city,
          input.country,
          input.officialEmail.toLowerCase(),
          input.phone,
          input.website,
          input.description,
          input.plannedEventTypes,
          input.firstPlannedEvent,
          input.expectedVolunteers,
          input.applicantName,
          input.applicantEmail.toLowerCase(),
          input.verificationTokenHash,
          input.verificationExpiresAt.toISOString(),
        ]
      );

      return { requestId: reqRes.rows[0].id, tenantId, userId };
    });
  }

  async createGooglePendingReviewRegistration(input: {
    orgName: string;
    slug: string;
    orgType: 'NGO' | 'Society' | 'Institute' | 'Other';
    city: string;
    country: string;
    officialEmail: string;
    phone: string;
    website: string | null;
    description: string;
    plannedEventTypes: string;
    firstPlannedEvent: string;
    expectedVolunteers: number;
    applicantName: string;
    applicantEmail: string;
    googleSub: string;
  }): Promise<{ requestId: string; tenantId: string; userId: string }> {
    return withTransaction(async (client) => {
      const tenantRes = await client.query<{ id: string }>(
        `INSERT INTO tenants (name, slug, tagline, is_active, status)
         VALUES ($1, $2, $3, FALSE, 'PENDING_REVIEW')
         RETURNING id`,
        [input.orgName, input.slug, input.description.slice(0, 240)]
      );
      const tenantId = tenantRes.rows[0].id;

      const userRes = await client.query<{ id: string }>(
        `INSERT INTO users (tenant_id, role, name, username, email, phone, department, password_hash, is_active, profile_completed)
         VALUES ($1, 'TENANT_ADMIN', $2, $3, $4, $5, 'Administration', NULL, FALSE, TRUE)
         RETURNING id`,
        [
          tenantId,
          input.applicantName,
          input.applicantEmail.toLowerCase(),
          input.applicantEmail.toLowerCase(),
          input.phone,
        ]
      );
      const userId = userRes.rows[0].id;

      await client.query(
        `INSERT INTO oauth_accounts (tenant_id, user_id, provider, provider_user_id)
         VALUES ($1, $2, 'google', $3)
         ON CONFLICT (tenant_id, provider, provider_user_id) DO NOTHING`,
        [tenantId, userId, input.googleSub]
      );

      const reqRes = await client.query<{ id: string }>(
        `INSERT INTO tenant_registration_requests (
           tenant_id, org_name, org_type, city, country, official_email, phone, website,
           description, planned_event_types, first_planned_event, expected_volunteers,
           applicant_name, applicant_email, status, email_verified_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, 'PENDING_REVIEW', NOW())
         RETURNING id`,
        [
          tenantId,
          input.orgName,
          input.orgType,
          input.city,
          input.country,
          input.officialEmail.toLowerCase(),
          input.phone,
          input.website,
          input.description,
          input.plannedEventTypes,
          input.firstPlannedEvent,
          input.expectedVolunteers,
          input.applicantName,
          input.applicantEmail.toLowerCase(),
        ]
      );

      return { requestId: reqRes.rows[0].id, tenantId, userId };
    });
  }

  async verifyEmailByTokenHash(tokenHash: string): Promise<OrgRegistrationRow | null> {
    return withTransaction(async (client) => {
      const reqRes = await client.query<OrgRegistrationRow>(
        `UPDATE tenant_registration_requests
         SET status = 'PENDING_REVIEW',
             email_verified_at = NOW(),
             verification_token_hash = NULL
         WHERE verification_token_hash = $1
           AND status = 'PENDING_EMAIL_VERIFICATION'
           AND verification_expires_at > NOW()
         RETURNING *`,
        [tokenHash]
      );
      const row = reqRes.rows[0];
      if (!row) return null;

      await client.query(
        `UPDATE tenants SET status = 'PENDING_REVIEW', updated_at = NOW() WHERE id = $1`,
        [row.tenant_id]
      );

      return row;
    });
  }

  async countPendingReview(): Promise<number> {
    const res = await query<{ cnt: number }>(
      `SELECT COUNT(*)::int AS cnt FROM tenant_registration_requests WHERE status = 'PENDING_REVIEW'`
    );
    return res.rows[0]?.cnt ?? 0;
  }

  async listForSuperAdmin(
    status?: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED'
  ): Promise<OrgRegistrationRow[]> {
    const params: unknown[] = [];
    let filterSql = `r.status IN ('PENDING_REVIEW', 'APPROVED', 'REJECTED')`;
    if (status) {
      params.push(status);
      filterSql = `r.status = $1`;
    }
    const res = await query<OrgRegistrationRow>(
      `SELECT r.*, t.slug AS tenant_slug, t.status AS tenant_status
       FROM tenant_registration_requests r
       JOIN tenants t ON t.id = r.tenant_id
       WHERE ${filterSql}
       ORDER BY r.submitted_at DESC`,
      params
    );
    return res.rows;
  }

  async getByTenantId(tenantId: string): Promise<OrgRegistrationRow | null> {
    const res = await query<OrgRegistrationRow>(
      `SELECT r.*, t.slug AS tenant_slug, t.status AS tenant_status
       FROM tenant_registration_requests r
       JOIN tenants t ON t.id = r.tenant_id
       WHERE r.tenant_id = $1
       LIMIT 1`,
      [tenantId]
    );
    return res.rows[0] ?? null;
  }

  async getById(id: string): Promise<OrgRegistrationRow | null> {
    const res = await query<OrgRegistrationRow>(
      `SELECT r.*, t.slug AS tenant_slug, t.status AS tenant_status
       FROM tenant_registration_requests r
       JOIN tenants t ON t.id = r.tenant_id
       WHERE r.id = $1
       LIMIT 1`,
      [id]
    );
    return res.rows[0] ?? null;
  }

  async approveRequest(requestId: string, reviewerId: string): Promise<OrgRegistrationRow | null> {
    return withTransaction(async (client) => {
      const reqRes = await client.query<OrgRegistrationRow>(
        `UPDATE tenant_registration_requests
         SET status = 'APPROVED',
             decision = 'APPROVED',
             reviewed_by = $2,
             reviewed_at = NOW(),
             purge_after = NULL
         WHERE id = $1 AND status = 'PENDING_REVIEW'
         RETURNING *`,
        [requestId, reviewerId]
      );
      const row = reqRes.rows[0];
      if (!row) return null;

      await client.query(
        `UPDATE tenants SET status = 'ACTIVE', is_active = TRUE, updated_at = NOW() WHERE id = $1`,
        [row.tenant_id]
      );
      await client.query(
        `UPDATE users SET is_active = TRUE, updated_at = NOW() WHERE tenant_id = $1 AND role = 'TENANT_ADMIN'`,
        [row.tenant_id]
      );

      return row;
    });
  }

  async rejectRequest(
    requestId: string,
    reviewerId: string,
    reason: string
  ): Promise<OrgRegistrationRow | null> {
    return withTransaction(async (client) => {
      const reqRes = await client.query<OrgRegistrationRow>(
        `UPDATE tenant_registration_requests
         SET status = 'REJECTED',
             decision = 'REJECTED',
             decision_reason = $3,
             reviewed_by = $2,
             reviewed_at = NOW(),
             purge_after = NOW() + INTERVAL '7 days'
         WHERE id = $1 AND status = 'PENDING_REVIEW'
         RETURNING *`,
        [requestId, reviewerId, reason]
      );
      const row = reqRes.rows[0];
      if (!row) return null;

      await client.query(
        `UPDATE tenants SET status = 'REJECTED', is_active = FALSE, updated_at = NOW() WHERE id = $1`,
        [row.tenant_id]
      );

      return row;
    });
  }

  async findExpiredPurgeTenantIds(): Promise<string[]> {
    const res = await query<{ tenant_id: string }>(
      `SELECT tenant_id
       FROM tenant_registration_requests
       WHERE status = 'REJECTED'
         AND purge_after IS NOT NULL
         AND purge_after <= NOW()`
    );
    return res.rows.map((r) => r.tenant_id);
  }

  async purgeTenantTransaction(tenantId: string): Promise<void> {
    const tenantHash = crypto.createHash('sha256').update(tenantId).digest('hex').slice(0, 16);
    await withTransaction(async (client) => {
      // Save lightweight PII-free summary before hard-deleting the tenant
      const infoRes = await client.query<{
        name: string;
        slug: string;
        status: string;
        events_count: number;
        volunteers_count: number;
        certificates_count: number;
      }>(
        `SELECT
           t.name,
           t.slug,
           t.status,
           (SELECT COUNT(*)::int FROM events WHERE tenant_id = t.id) AS events_count,
           (SELECT COUNT(*)::int FROM users WHERE tenant_id = t.id AND role = 'VOLUNTEER') AS volunteers_count,
           (SELECT COUNT(*)::int FROM certificates WHERE tenant_id = t.id) AS certificates_count
         FROM tenants t
         WHERE t.id = $1
         LIMIT 1`,
        [tenantId]
      );
      const info = infoRes.rows[0];
      if (info) {
        await client.query(
          `INSERT INTO organization_archive_summary
             (org_name, slug, status, events_count, volunteers_count, certificates_count)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            info.name,
            info.slug,
            info.status,
            info.events_count,
            info.volunteers_count,
            info.certificates_count,
          ]
        );
      }

      // Strip PII from existing audit logs for this tenant before deleting tenant
      await client.query(
        `UPDATE audit_logs
         SET actor_user_id = NULL,
             metadata = jsonb_set(
               COALESCE(metadata, '{}'::jsonb) - 'email' - 'name' - 'ip' - 'applicantEmail' - 'applicantName' - 'officialEmail',
               '{piiPurged}',
               'true'::jsonb
             )
         WHERE tenant_id = $1`,
        [tenantId]
      );

      await client.query(
        `INSERT INTO audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, metadata)
         VALUES (NULL, NULL, 'REGISTRATION_REJECTED_PURGED', 'tenant', NULL, $1)`,
        [JSON.stringify({ anonymizedTenantHash: tenantHash })]
      );

      await client.query(`DELETE FROM tenants WHERE id = $1`, [tenantId]);
    });
  }

  async listArchiveSummaries(): Promise<
    Array<{
      id: string;
      org_name: string;
      slug: string;
      status: string;
      purged_at: string;
      events_count: number;
      volunteers_count: number;
      certificates_count: number;
    }>
  > {
    const res = await query<{
      id: string;
      org_name: string;
      slug: string;
      status: string;
      purged_at: string;
      events_count: number;
      volunteers_count: number;
      certificates_count: number;
    }>(
      `SELECT id, org_name, slug, status, purged_at, events_count, volunteers_count, certificates_count
       FROM organization_archive_summary
       ORDER BY purged_at DESC
       LIMIT 200`
    );
    return res.rows;
  }
}
