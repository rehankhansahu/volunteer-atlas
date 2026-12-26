import crypto from 'node:crypto';
import type { Response } from 'express';
import { getRedisClient } from '../../cache/redis.js';
import { query } from '../../config/database.js';
import { AppError, badRequest, notFound } from '../../utils/errors.js';

export const EXPORT_SECTIONS = [
  'org',
  'admins',
  'volunteers',
  'events',
  'certificates',
  'summary',
] as const;

export const OPTIONAL_EXPORT_SECTIONS = ['progress'] as const;

export type ExportSection =
  (typeof EXPORT_SECTIONS)[number] | (typeof OPTIONAL_EXPORT_SECTIONS)[number];

const BATCH_SIZE = 500;
const EXPORT_LOCK_KEY = 'lock:tenant_export:active';
const EXPORT_LOCK_TTL_SECONDS = 300;
const EXPORT_RATE_LIMIT_MAX = 10;
const EXPORT_RATE_LIMIT_WINDOW_SECONDS = 3600;
export const DEFAULT_EXPORT_MAX_BYTES = 50 * 1024 * 1024;

let memLockToken: string | null = null;
let memLockExpiresAt = 0;
const memRateMap = new Map<string, { count: number; expiresAt: number }>();

export function sanitizeExportValue(input: unknown): string {
  if (input === null || input === undefined) return 'N/A';
  const raw =
    input instanceof Date
      ? input.toISOString()
      : typeof input === 'object'
        ? JSON.stringify(input)
        : String(input);

  // Replace control chars and newlines so a single field can never break TXT layout
  let cleaned = raw
    .replace(/\r\n|\r|\n/g, ' \\n ')
    .replace(/\t/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, '');

  // Neutralize potential spreadsheet/formula injection prefixes (=, @, -)
  if (/^[=@-]/.test(cleaned)) {
    cleaned = `'${cleaned}`;
  }
  return cleaned;
}

export function sanitizePhoneValue(input: unknown): string {
  if (input === null || input === undefined) return 'N/A';
  const cleaned = String(input)
    .replace(/\r\n|\r|\n/g, ' ')
    .replace(/\t/g, ' ')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim();
  if (!cleaned) return 'N/A';
  // Allow clean phone numbers starting with '+' without formula-prefix apostrophe
  if (/^\+[0-9()\-\s]{4,30}$/.test(cleaned)) {
    return cleaned;
  }
  return sanitizeExportValue(cleaned);
}

export function parseExportSections(raw?: string): ExportSection[] {
  if (!raw || raw.trim() === '') {
    return [...EXPORT_SECTIONS];
  }
  const allowed = new Set<string>([...EXPORT_SECTIONS, ...OPTIONAL_EXPORT_SECTIONS]);
  const parsed = raw
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => s.length > 0);
  if (parsed.length === 0) {
    return [...EXPORT_SECTIONS];
  }
  const invalid = parsed.filter((s) => !allowed.has(s));
  if (invalid.length > 0) {
    throw badRequest(
      `Invalid export sections: ${invalid.join(', ')}. Allowed: ${[...EXPORT_SECTIONS, ...OPTIONAL_EXPORT_SECTIONS].join(', ')}`
    );
  }
  return Array.from(new Set(parsed)) as ExportSection[];
}

async function acquireExportLock(): Promise<string> {
  const token = crypto.randomBytes(16).toString('hex');
  const redis = getRedisClient();
  if (redis) {
    try {
      const ok = await redis.set(EXPORT_LOCK_KEY, token, 'EX', EXPORT_LOCK_TTL_SECONDS, 'NX');
      if (ok !== 'OK') {
        throw new AppError(
          409,
          'EXPORT_IN_PROGRESS',
          'Another organization export is already running. Please wait and try again.'
        );
      }
      return token;
    } catch (err) {
      if (err instanceof AppError) throw err;
    }
  }

  const now = Date.now();
  if (memLockToken && memLockExpiresAt > now) {
    throw new AppError(
      409,
      'EXPORT_IN_PROGRESS',
      'Another organization export is already running. Please wait and try again.'
    );
  }
  memLockToken = token;
  memLockExpiresAt = now + EXPORT_LOCK_TTL_SECONDS * 1000;
  return token;
}

async function releaseExportLock(token: string): Promise<void> {
  const redis = getRedisClient();
  if (redis) {
    try {
      const current = await redis.get(EXPORT_LOCK_KEY);
      if (current === token) {
        await redis.del(EXPORT_LOCK_KEY);
      }
      return;
    } catch {
      // fall through
    }
  }
  if (memLockToken === token) {
    memLockToken = null;
    memLockExpiresAt = 0;
  }
}

async function checkExportRateLimit(actorUserId: string, maxPerHour = EXPORT_RATE_LIMIT_MAX) {
  const redis = getRedisClient();
  const key = `ratelimit:tenant_export:superadmin:${actorUserId}`;
  if (redis) {
    try {
      const count = await redis.incr(key);
      if (count === 1) await redis.expire(key, EXPORT_RATE_LIMIT_WINDOW_SECONDS);
      if (count > maxPerHour) {
        throw new AppError(
          429,
          'EXPORT_RATE_LIMITED',
          `Export limit exceeded (${maxPerHour} exports per hour). Please try again later.`
        );
      }
      return;
    } catch (err) {
      if (err instanceof AppError) throw err;
    }
  }

  const now = Date.now();
  const existing = memRateMap.get(actorUserId);
  if (!existing || existing.expiresAt <= now) {
    memRateMap.set(actorUserId, {
      count: 1,
      expiresAt: now + EXPORT_RATE_LIMIT_WINDOW_SECONDS * 1000,
    });
    return;
  }
  existing.count += 1;
  if (existing.count > maxPerHour) {
    throw new AppError(
      429,
      'EXPORT_RATE_LIMITED',
      `Export limit exceeded (${maxPerHour} exports per hour). Please try again later.`
    );
  }
}

export function resetExportStateForTests(): void {
  memLockToken = null;
  memLockExpiresAt = 0;
  memRateMap.clear();
}

export async function acquireExportLockForTest(): Promise<string> {
  return acquireExportLock();
}

export async function releaseExportLockForTest(token: string): Promise<void> {
  return releaseExportLock(token);
}

interface ExportOptions {
  tenantId: string;
  sections: ExportSection[];
  actor: {
    userId: string;
    role: string;
    requestId?: string | null;
  };
  maxBytes?: number;
  rateLimitMax?: number;
}

export class TenantsExportService {
  async streamTenantExport(
    res: Response,
    opts: ExportOptions
  ): Promise<{
    bytesWritten: number;
    truncated: boolean;
  }> {
    const maxBytes = opts.maxBytes ?? DEFAULT_EXPORT_MAX_BYTES;
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        opts.tenantId
      );
    const tenantRes = await query<{
      id: string;
      name: string;
      slug: string;
      tagline: string | null;
      status: string;
      is_active: boolean;
      created_at: Date;
      updated_at: Date;
    }>(
      isUuid
        ? `SELECT id, name, slug, tagline, status, is_active, created_at, updated_at FROM tenants WHERE id = $1 LIMIT 1`
        : `SELECT id, name, slug, tagline, status, is_active, created_at, updated_at FROM tenants WHERE slug = $1 LIMIT 1`,
      [opts.tenantId]
    );
    const tenant = tenantRes.rows[0];
    if (!tenant) {
      throw notFound('Organization not found');
    }

    await checkExportRateLimit(opts.actor.userId, opts.rateLimitMax);
    const lockToken = await acquireExportLock();

    let bytesWritten = 0;
    let truncated = false;
    const dateStamp = new Date().toISOString().slice(0, 10);
    const safeSlug = tenant.slug.replace(/[^a-z0-9-]/gi, '-').toLowerCase();
    const filename = `volunteer-atlas-${safeSlug}-${dateStamp}.txt`;

    const writeChunk = (text: string): boolean => {
      if (truncated) return false;
      const bufLen = Buffer.byteLength(text, 'utf8');
      if (bytesWritten + bufLen > maxBytes) {
        truncated = true;
        const stopMsg =
          `\n\n[EXPORT STOPPED: Size limit (${Math.round(maxBytes / (1024 * 1024)) || maxBytes + 'B'} MB) reached. ` +
          `Please download section-by-section using ?sections=events,volunteers,certificates,summary.]\n`;
        res.write(stopMsg);
        bytesWritten += Buffer.byteLength(stopMsg, 'utf8');
        return false;
      }
      res.write(text);
      bytesWritten += bufLen;
      return true;
    };

    try {
      res.status(200);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');

      const sectionSet = new Set<ExportSection>(opts.sections);

      writeChunk(
        [
          '====================================================================',
          'VOLUNTEER ATLAS — ORGANIZATION DATA EXPORT',
          '====================================================================',
          `Platform:       Volunteer Atlas`,
          `Organization:   ${sanitizeExportValue(tenant.name)}`,
          `Slug:           ${sanitizeExportValue(tenant.slug)}`,
          `Status:         ${sanitizeExportValue(tenant.status)}`,
          `Exported At:    ${new Date().toISOString()}`,
          `Exporter Role:  ${sanitizeExportValue(opts.actor.role)}`,
          `Sections:       ${opts.sections.join(', ')}`,
          '====================================================================\n\n',
        ].join('\n')
      );

      // 1. Organization Info & Registration Request
      if (sectionSet.has('org') && !truncated) {
        writeChunk('--- 1. ORGANIZATION & REGISTRATION REQUEST ---\n');
        writeChunk(`Name:           ${sanitizeExportValue(tenant.name)}\n`);
        writeChunk(`Slug:           ${sanitizeExportValue(tenant.slug)}\n`);
        writeChunk(`Tagline:        ${sanitizeExportValue(tenant.tagline)}\n`);
        writeChunk(`Status:         ${sanitizeExportValue(tenant.status)}\n`);
        writeChunk(`Active:         ${tenant.is_active ? 'Yes' : 'No'}\n`);
        writeChunk(`Created At:     ${sanitizeExportValue(tenant.created_at)}\n`);

        const regRes = await query<{
          org_type: string;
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
          status: string;
          decision: string | null;
          decision_reason: string | null;
          submitted_at: Date;
          email_verified_at: Date | null;
          reviewed_at: Date | null;
        }>(
          `SELECT org_type, city, country, official_email, phone, website, description,
                  planned_event_types, first_planned_event, expected_volunteers,
                  applicant_name, applicant_email, status, decision, decision_reason,
                  submitted_at, email_verified_at, reviewed_at
           FROM tenant_registration_requests
           WHERE tenant_id = $1
           LIMIT 1`,
          [tenant.id]
        );
        const reg = regRes.rows[0];
        if (reg) {
          writeChunk(`Registration Status:   ${sanitizeExportValue(reg.status)}\n`);
          writeChunk(`Org Type:              ${sanitizeExportValue(reg.org_type)}\n`);
          writeChunk(
            `Location:              ${sanitizeExportValue(reg.city)}, ${sanitizeExportValue(reg.country)}\n`
          );
          writeChunk(`Official Email:        ${sanitizeExportValue(reg.official_email)}\n`);
          writeChunk(`Phone:                 ${sanitizePhoneValue(reg.phone)}\n`);
          writeChunk(`Website:               ${sanitizeExportValue(reg.website)}\n`);
          writeChunk(`Description:           ${sanitizeExportValue(reg.description)}\n`);
          writeChunk(`Planned Event Types:   ${sanitizeExportValue(reg.planned_event_types)}\n`);
          writeChunk(`First Planned Event:   ${sanitizeExportValue(reg.first_planned_event)}\n`);
          writeChunk(`Expected Volunteers:   ${reg.expected_volunteers}\n`);
          writeChunk(
            `Applicant:             ${sanitizeExportValue(reg.applicant_name)} <${sanitizeExportValue(reg.applicant_email)}>\n`
          );
          writeChunk(`Submitted At:          ${sanitizeExportValue(reg.submitted_at)}\n`);
          writeChunk(`Email Verified At:     ${sanitizeExportValue(reg.email_verified_at)}\n`);
          writeChunk(`Decision:              ${sanitizeExportValue(reg.decision)}\n`);
          writeChunk(`Decision Reason:       ${sanitizeExportValue(reg.decision_reason)}\n`);
          writeChunk(`Reviewed At:           ${sanitizeExportValue(reg.reviewed_at)}\n`);
        } else {
          writeChunk(`Registration Request:  None (created directly by SuperAdmin)\n`);
        }
        writeChunk(`Record Count: ${reg ? 2 : 1}\n\n`);
      }

      // 2. Admins (keyset pagination)
      if (sectionSet.has('admins') && !truncated) {
        writeChunk('--- 2. ADMINS ---\n');
        let lastId = '00000000-0000-0000-0000-000000000000';
        let count = 0;
        while (!truncated) {
          const batch = await query<{
            id: string;
            name: string;
            email: string;
            role: string;
            is_active: boolean;
            created_at: Date;
          }>(
            `SELECT id, name, email, role, is_active, created_at
             FROM users
             WHERE tenant_id = $1
               AND role IN ('TENANT_ADMIN', 'SUPER_ADMIN')
               AND id > $2::uuid
             ORDER BY id ASC
             LIMIT $3`,
            [tenant.id, lastId, BATCH_SIZE]
          );
          if (batch.rows.length === 0) break;
          for (const row of batch.rows) {
            count += 1;
            const ok = writeChunk(
              `${count}. ${sanitizeExportValue(row.name)} | ${sanitizeExportValue(row.email)} | Role: ${sanitizeExportValue(row.role)} | Status: ${row.is_active ? 'Active' : 'Inactive'} | Created: ${sanitizeExportValue(row.created_at)}\n`
            );
            if (!ok) break;
            lastId = row.id;
          }
          if (batch.rows.length < BATCH_SIZE) break;
        }
        writeChunk(`Record Count: ${count}\n\n`);
      }

      // 3. Volunteers (keyset pagination)
      if (sectionSet.has('volunteers') && !truncated) {
        writeChunk('--- 3. VOLUNTEERS ---\n');
        let lastId = '00000000-0000-0000-0000-000000000000';
        let count = 0;
        while (!truncated) {
          const batch = await query<{
            id: string;
            name: string;
            email: string;
            phone: string | null;
            department: string | null;
            created_at: Date;
            telegram_linked: boolean;
            invitations_opt_out: boolean;
          }>(
            `SELECT id, name, email, phone, department, created_at,
                    (telegram_chat_id IS NOT NULL) AS telegram_linked,
                    invitations_opt_out
             FROM users
             WHERE tenant_id = $1
               AND role = 'VOLUNTEER'
               AND id > $2::uuid
             ORDER BY id ASC
             LIMIT $3`,
            [tenant.id, lastId, BATCH_SIZE]
          );
          if (batch.rows.length === 0) break;
          for (const row of batch.rows) {
            count += 1;
            const ok = writeChunk(
              `${count}. ${sanitizeExportValue(row.name)} | ${sanitizeExportValue(row.email)} | Phone: ${sanitizePhoneValue(row.phone)} | Dept: ${sanitizeExportValue(row.department)} | Joined: ${sanitizeExportValue(row.created_at)} | Telegram: ${row.telegram_linked ? 'Yes' : 'No'} | Invites Opt-Out: ${row.invitations_opt_out ? 'Yes' : 'No'}\n`
            );
            if (!ok) break;
            lastId = row.id;
          }
          if (batch.rows.length < BATCH_SIZE) break;
        }
        writeChunk(`Record Count: ${count}\n\n`);
      }

      // 4. Events + nested applications, roles, attendance, certificates, invitations (keyset)
      if (sectionSet.has('events') && !truncated) {
        writeChunk('--- 4. EVENTS ---\n');
        let lastEventId = '00000000-0000-0000-0000-000000000000';
        let eventCount = 0;
        while (!truncated) {
          const evBatch = await query<{
            id: string;
            event_name: string;
            event_date: Date;
            start_at: Date | null;
            end_at: Date | null;
            venue: string;
            status: string;
            required_volunteers: number;
          }>(
            `SELECT id, event_name, event_date, start_at, end_at, venue, status, required_volunteers
             FROM events
             WHERE tenant_id = $1 AND id > $2::uuid
             ORDER BY id ASC
             LIMIT $3`,
            [tenant.id, lastEventId, BATCH_SIZE]
          );
          if (evBatch.rows.length === 0) break;

          for (const ev of evBatch.rows) {
            if (truncated) break;
            eventCount += 1;
            const windowInfo =
              ev.start_at && ev.end_at
                ? ` | Start: ${sanitizeExportValue(ev.start_at)} | End: ${sanitizeExportValue(ev.end_at)}`
                : '';
            writeChunk(
              `\n[Event ${eventCount}] ${sanitizeExportValue(ev.event_name)} | Date: ${sanitizeExportValue(ev.event_date)}${windowInfo} | Venue: ${sanitizeExportValue(ev.venue)} | Status: ${sanitizeExportValue(ev.status)} | Required: ${ev.required_volunteers}\n`
            );

            // Applications
            let lastAppId = '00000000-0000-0000-0000-000000000000';
            let appCount = 0;
            while (!truncated) {
              const rows = await query<{
                id: string;
                status: string;
                created_at: Date;
                volunteer_name: string;
              }>(
                `SELECT ea.id, ea.status, ea.created_at, u.name AS volunteer_name
                 FROM event_applications ea
                 JOIN users u ON u.id = ea.volunteer_id
                 WHERE ea.tenant_id = $1 AND ea.event_id = $2 AND ea.id > $3::uuid
                 ORDER BY ea.id ASC
                 LIMIT $4`,
                [tenant.id, ev.id, lastAppId, BATCH_SIZE]
              );
              if (rows.rows.length === 0) break;
              if (appCount === 0) writeChunk('  Applications:\n');
              for (const r of rows.rows) {
                appCount += 1;
                if (
                  !writeChunk(
                    `    - ${sanitizeExportValue(r.volunteer_name)} | ${sanitizeExportValue(r.status)} | ${sanitizeExportValue(r.created_at)}\n`
                  )
                )
                  break;
                lastAppId = r.id;
              }
              if (rows.rows.length < BATCH_SIZE) break;
            }
            if (appCount === 0 && !truncated) writeChunk('  Applications: 0\n');

            // Roles assigned
            let lastRoleId = '00000000-0000-0000-0000-000000000000';
            let roleCount = 0;
            while (!truncated) {
              const rows = await query<{
                id: string;
                role_name: string;
                volunteer_name: string;
              }>(
                `SELECT ra.id, ra.role_name, u.name AS volunteer_name
                 FROM role_assignments ra
                 JOIN users u ON u.id = ra.volunteer_id
                 WHERE ra.tenant_id = $1 AND ra.event_id = $2 AND ra.id > $3::uuid
                 ORDER BY ra.id ASC
                 LIMIT $4`,
                [tenant.id, ev.id, lastRoleId, BATCH_SIZE]
              );
              if (rows.rows.length === 0) break;
              if (roleCount === 0) writeChunk('  Roles Assigned:\n');
              for (const r of rows.rows) {
                roleCount += 1;
                if (
                  !writeChunk(
                    `    - ${sanitizeExportValue(r.volunteer_name)} | ${sanitizeExportValue(r.role_name)}\n`
                  )
                )
                  break;
                lastRoleId = r.id;
              }
              if (rows.rows.length < BATCH_SIZE) break;
            }
            if (roleCount === 0 && !truncated) writeChunk('  Roles Assigned: 0\n');

            // Attendance
            let lastAttId = '00000000-0000-0000-0000-000000000000';
            let attCount = 0;
            while (!truncated) {
              const rows = await query<{
                id: string;
                attendance_status: string;
                volunteer_name: string;
              }>(
                `SELECT a.id, a.attendance_status, u.name AS volunteer_name
                 FROM attendance a
                 JOIN users u ON u.id = a.volunteer_id
                 WHERE a.tenant_id = $1 AND a.event_id = $2 AND a.id > $3::uuid
                 ORDER BY a.id ASC
                 LIMIT $4`,
                [tenant.id, ev.id, lastAttId, BATCH_SIZE]
              );
              if (rows.rows.length === 0) break;
              if (attCount === 0) writeChunk('  Attendance:\n');
              for (const r of rows.rows) {
                attCount += 1;
                if (
                  !writeChunk(
                    `    - ${sanitizeExportValue(r.volunteer_name)} | ${sanitizeExportValue(r.attendance_status)}\n`
                  )
                )
                  break;
                lastAttId = r.id;
              }
              if (rows.rows.length < BATCH_SIZE) break;
            }
            if (attCount === 0 && !truncated) writeChunk('  Attendance: 0\n');

            // Event Certificates
            let lastEvCertId = '00000000-0000-0000-0000-000000000000';
            let evCertCount = 0;
            while (!truncated) {
              const rows = await query<{
                id: string;
                certificate_code: string;
                issue_date: Date;
              }>(
                `SELECT id, certificate_code, issue_date
                 FROM certificates
                 WHERE tenant_id = $1 AND event_id = $2 AND id > $3::uuid
                 ORDER BY id ASC
                 LIMIT $4`,
                [tenant.id, ev.id, lastEvCertId, BATCH_SIZE]
              );
              if (rows.rows.length === 0) break;
              if (evCertCount === 0) writeChunk('  Certificates:\n');
              for (const r of rows.rows) {
                evCertCount += 1;
                if (
                  !writeChunk(
                    `    - ${sanitizeExportValue(r.certificate_code)} | Issued: ${sanitizeExportValue(r.issue_date)}\n`
                  )
                )
                  break;
                lastEvCertId = r.id;
              }
              if (rows.rows.length < BATCH_SIZE) break;
            }
            if (evCertCount === 0 && !truncated) writeChunk('  Certificates: 0\n');

            // Invitations
            let lastInvId = '00000000-0000-0000-0000-000000000000';
            let invCount = 0;
            while (!truncated) {
              const rows = await query<{
                id: string;
                status: string;
                volunteer_name: string;
              }>(
                `SELECT ei.id, ei.status, u.name AS volunteer_name
                 FROM event_invitations ei
                 JOIN users u ON u.id = ei.volunteer_id
                 WHERE ei.tenant_id = $1 AND ei.event_id = $2 AND ei.id > $3::uuid
                 ORDER BY ei.id ASC
                 LIMIT $4`,
                [tenant.id, ev.id, lastInvId, BATCH_SIZE]
              );
              if (rows.rows.length === 0) break;
              if (invCount === 0) writeChunk('  Invitations:\n');
              for (const r of rows.rows) {
                invCount += 1;
                if (
                  !writeChunk(
                    `    - ${sanitizeExportValue(r.volunteer_name)} | ${sanitizeExportValue(r.status)}\n`
                  )
                )
                  break;
                lastInvId = r.id;
              }
              if (rows.rows.length < BATCH_SIZE) break;
            }
            if (invCount === 0 && !truncated) writeChunk('  Invitations: 0\n');

            lastEventId = ev.id;
          }
          if (evBatch.rows.length < BATCH_SIZE) break;
        }
        writeChunk(`Record Count: ${eventCount}\n\n`);
      }

      // 5. Certificates full list (keyset pagination)
      if (sectionSet.has('certificates') && !truncated) {
        writeChunk('--- 5. CERTIFICATES ---\n');
        let lastId = '00000000-0000-0000-0000-000000000000';
        let count = 0;
        while (!truncated) {
          const batch = await query<{
            id: string;
            certificate_code: string;
            issue_date: Date;
            volunteer_name: string;
            event_name: string;
          }>(
            `SELECT c.id, c.certificate_code, c.issue_date, u.name AS volunteer_name, e.event_name
             FROM certificates c
             JOIN users u ON u.id = c.volunteer_id
             JOIN events e ON e.id = c.event_id
             WHERE c.tenant_id = $1 AND c.id > $2::uuid
             ORDER BY c.id ASC
             LIMIT $3`,
            [tenant.id, lastId, BATCH_SIZE]
          );
          if (batch.rows.length === 0) break;
          for (const row of batch.rows) {
            count += 1;
            if (
              !writeChunk(
                `${count}. ${sanitizeExportValue(row.certificate_code)} | ${sanitizeExportValue(row.volunteer_name)} | ${sanitizeExportValue(row.event_name)} | Issued: ${sanitizeExportValue(row.issue_date)}\n`
              )
            )
              break;
            lastId = row.id;
          }
          if (batch.rows.length < BATCH_SIZE) break;
        }
        writeChunk(`Record Count: ${count}\n\n`);
      }

      // 6. Summary table
      if (sectionSet.has('summary') && !truncated) {
        writeChunk('--- 6. SUMMARY ---\n');
        const statsRes = await query<{
          events_count: number;
          volunteers_count: number;
          applications_count: number;
          approved_count: number;
          rejected_count: number;
          attendance_total: number;
          attendance_present: number;
          progress_total: number;
          progress_completed: number;
          certificates_count: number;
        }>(
          `SELECT
             (SELECT COUNT(*)::int FROM events WHERE tenant_id = $1) AS events_count,
             (SELECT COUNT(*)::int FROM users WHERE tenant_id = $1 AND role = 'VOLUNTEER') AS volunteers_count,
             (SELECT COUNT(*)::int FROM event_applications WHERE tenant_id = $1) AS applications_count,
             (SELECT COUNT(*)::int FROM event_applications WHERE tenant_id = $1 AND status = 'approved') AS approved_count,
             (SELECT COUNT(*)::int FROM event_applications WHERE tenant_id = $1 AND status = 'rejected') AS rejected_count,
             (SELECT COUNT(*)::int FROM attendance WHERE tenant_id = $1) AS attendance_total,
             (SELECT COUNT(*)::int FROM attendance WHERE tenant_id = $1 AND attendance_status = 'present') AS attendance_present,
             (SELECT COUNT(*)::int FROM volunteer_event_progress WHERE tenant_id = $1) AS progress_total,
             (SELECT COUNT(*)::int FROM volunteer_event_progress WHERE tenant_id = $1 AND status = 'COMPLETED') AS progress_completed,
             (SELECT COUNT(*)::int FROM certificates WHERE tenant_id = $1) AS certificates_count`,
          [tenant.id]
        );
        const s = statsRes.rows[0];
        const rate =
          s.attendance_total > 0
            ? `${Math.round((s.attendance_present / s.attendance_total) * 100)}%`
            : '0%';
        const progressRate =
          s.progress_total > 0
            ? `${Math.round((s.progress_completed / s.progress_total) * 100)}%`
            : '0%';
        writeChunk(`Total Events:             ${s.events_count}\n`);
        writeChunk(`Total Volunteers:         ${s.volunteers_count}\n`);
        writeChunk(`Total Applications:       ${s.applications_count}\n`);
        writeChunk(`Approved Apps:            ${s.approved_count}\n`);
        writeChunk(`Rejected Apps:            ${s.rejected_count}\n`);
        writeChunk(
          `Attendance Rate:          ${rate} (${s.attendance_present}/${s.attendance_total})\n`
        );
        writeChunk(
          `Progress Completion Rate: ${progressRate} (${s.progress_completed}/${s.progress_total})\n`
        );
        writeChunk(`Total Certificates:       ${s.certificates_count}\n`);
        writeChunk(`Record Count: 8\n\n`);
      }

      // 7. Optional Progress Tracking section (requested via ?sections=...,progress)
      if (sectionSet.has('progress') && !truncated) {
        writeChunk('--- 7. PROGRESS TRACKING ---\n');
        let lastId = '00000000-0000-0000-0000-000000000000';
        let count = 0;
        while (!truncated) {
          const batch = await query<{
            id: string;
            volunteer_name: string;
            event_name: string;
            status: string;
            progress_percent: number;
            hours_contributed: string | number | null;
            admin_note: string | null;
            updated_at: Date;
          }>(
            `SELECT vep.id, u.name AS volunteer_name, e.event_name,
                    vep.status, vep.progress_percent, vep.hours_contributed,
                    vep.admin_note, vep.updated_at
             FROM volunteer_event_progress vep
             JOIN users u ON u.id = vep.volunteer_id
             JOIN events e ON e.id = vep.event_id
             WHERE vep.tenant_id = $1 AND vep.id > $2::uuid
             ORDER BY vep.id ASC
             LIMIT $3`,
            [tenant.id, lastId, BATCH_SIZE]
          );
          if (batch.rows.length === 0) break;
          for (const row of batch.rows) {
            count += 1;
            const hoursText =
              row.hours_contributed !== null && row.hours_contributed !== undefined
                ? `${row.hours_contributed}h`
                : 'N/A';
            if (
              !writeChunk(
                `${count}. ${sanitizeExportValue(row.volunteer_name)} | Event: ${sanitizeExportValue(row.event_name)} | Status: ${sanitizeExportValue(row.status)} | Progress: ${row.progress_percent}% | Hours: ${sanitizeExportValue(hoursText)} | Note: ${sanitizeExportValue(row.admin_note)} | Updated: ${sanitizeExportValue(row.updated_at)}\n`
              )
            )
              break;
            lastId = row.id;
          }
          if (batch.rows.length < BATCH_SIZE) break;
        }
        writeChunk(`Record Count: ${count}\n\n`);
      }

      if (!truncated) {
        writeChunk('====================================================================\n');
        writeChunk('END OF EXPORT\n');
        writeChunk('====================================================================\n');
      }

      // Audit log (never includes exported data) before ending response so callers see it immediately
      await query(
        `INSERT INTO audit_logs (tenant_id, actor_user_id, action, entity_type, entity_id, request_id, metadata)
         VALUES ($1, $2, 'TENANT_EXPORTED_TXT', 'tenant', $1, $3, $4)`,
        [
          tenant.id,
          opts.actor.userId,
          opts.actor.requestId ?? null,
          JSON.stringify({
            bytesWritten,
            sections: opts.sections,
            truncated,
          }),
        ]
      ).catch(() => undefined);

      await releaseExportLock(lockToken);
      res.end();

      return { bytesWritten, truncated };
    } finally {
      await releaseExportLock(lockToken);
    }
  }
}
