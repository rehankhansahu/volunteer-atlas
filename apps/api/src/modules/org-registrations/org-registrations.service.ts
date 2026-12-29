import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  invalidatePublicTenantsCache,
  invalidateTenantEventsCache,
} from '../../cache/cache-keys.js';
import { getRedisClient } from '../../cache/redis.js';
import { query } from '../../config/database.js';
import { loadEnv } from '../../config/env.js';
import { publishAuditEvent, publishEmailEvent } from '../../kafka/kafka.producer.js';
import { emitOrgRegistrationUpdated } from '../../sockets/socket.emitter.js';
import {
  AppError,
  badRequest,
  conflict,
  forbidden,
  notFound,
  unauthorized,
} from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
import { OrgRegistrationsRepository } from './org-registrations.repository.js';

export interface GoogleOrgDraft {
  orgName: string;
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
  applicantName?: string;
}

const googleOrgDraftFallback = new Map<string, { draft: GoogleOrgDraft; expiresAt: number }>();

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'org';
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export class OrgRegistrationsService {
  constructor(private readonly repo = new OrgRegistrationsRepository()) {}

  private async checkRegistrationRateLimit(ip: string, email: string): Promise<void> {
    const env = loadEnv();
    if (env.NODE_ENV === 'test') return;
    const redis = getRedisClient();
    if (!redis) return;

    try {
      const ipKey = `ratelimit:org_reg:ip:${ip}`;
      const emailKey = `ratelimit:org_reg:email:${email.toLowerCase()}`;
      const [ipCount, emailCount] = await Promise.all([redis.incr(ipKey), redis.incr(emailKey)]);
      if (ipCount === 1) await redis.expire(ipKey, 900);
      if (emailCount === 1) await redis.expire(emailKey, 900);

      if (ipCount > 8 || emailCount > 5) {
        throw new AppError(
          429,
          'RATE_LIMIT_EXCEEDED',
          'Too many registration attempts. Please wait 15 minutes and try again.'
        );
      }
    } catch (err) {
      if (err instanceof AppError) throw err;
    }
  }

  private async generateUniqueSlug(orgName: string): Promise<string> {
    const base = slugify(orgName);
    if (!(await this.repo.slugExists(base))) {
      return base;
    }
    for (let i = 0; i < 5; i += 1) {
      const candidate = `${base}-${crypto.randomBytes(2).toString('hex')}`;
      if (!(await this.repo.slugExists(candidate))) {
        return candidate;
      }
    }
    return `${base}-${Date.now().toString(36)}`;
  }

  async registerOrganization(
    input: {
      orgName: string;
      orgType: 'NGO' | 'Society' | 'Institute' | 'Other';
      city: string;
      country: string;
      officialEmail: string;
      phone: string;
      website?: string | null;
      description: string;
      plannedEventTypes: string;
      firstPlannedEvent: string;
      expectedVolunteers: number;
      applicantName: string;
      applicantEmail: string;
      password: string;
      honeypot?: string;
    },
    ip: string
  ) {
    if (input.honeypot && input.honeypot.trim().length > 0) {
      throw badRequest('Invalid registration submission');
    }

    await this.purgeExpiredRejectedRegistrations();
    await this.checkRegistrationRateLimit(ip, input.applicantEmail);

    if (await this.repo.isVolunteerEmail(input.applicantEmail)) {
      throw conflict(
        'This email is already registered as a volunteer account. Use a different email for organization admin registration.'
      );
    }

    const pendingSame = await this.repo.findPendingEmailVerificationByEmailAndName(
      input.applicantEmail,
      input.orgName
    );
    if (pendingSame) {
      return {
        requestId: pendingSame.id,
        tenantId: pendingSame.tenant_id,
        slug: pendingSame.slug,
        status: 'PENDING_EMAIL_VERIFICATION',
        alreadySubmitted: true,
        message: 'Your registration was already submitted. Please check your verification email.',
      };
    }

    const duplicate = await this.repo.existsByEmailOrName(
      input.officialEmail,
      input.applicantEmail,
      input.orgName
    );
    if (duplicate) {
      throw conflict(
        'An organization or registration request with this name or email already exists.'
      );
    }

    const slug = await this.generateUniqueSlug(input.orgName);
    const passwordHash = await bcrypt.hash(input.password, 12);
    const rawVerifyToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashToken(rawVerifyToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const created = await this.repo.createRegistration({
      orgName: input.orgName,
      slug,
      orgType: input.orgType,
      city: input.city,
      country: input.country,
      officialEmail: input.officialEmail,
      phone: input.phone,
      website: input.website?.trim() || null,
      description: input.description,
      plannedEventTypes: input.plannedEventTypes,
      firstPlannedEvent: input.firstPlannedEvent,
      expectedVolunteers: input.expectedVolunteers,
      applicantName: input.applicantName,
      applicantEmail: input.applicantEmail,
      passwordHash,
      verificationTokenHash: tokenHash,
      verificationExpiresAt: expiresAt,
    });

    const env = loadEnv();
    const baseFrontend = env.FRONTEND_URL.replace(/\/$/, '');
    const verifyUrl = `${baseFrontend}/admin/verify-email?token=${encodeURIComponent(rawVerifyToken)}`;

    void publishEmailEvent({
      type: 'ORG_VERIFY_EMAIL',
      tenantId: created.tenantId,
      tenantName: input.orgName,
      recipientEmail: input.applicantEmail,
      recipientName: input.applicantName,
      verifyUrl,
      loginUrl: `${baseFrontend}/admin/login`,
      timestamp: new Date().toISOString(),
    });

    void publishAuditEvent({
      tenantId: created.tenantId,
      actorUserId: created.userId,
      action: 'ORG_REGISTRATION_SUBMITTED',
      entityType: 'tenant_registration_request',
      entityId: created.requestId,
      metadata: { orgType: input.orgType },
      timestamp: new Date().toISOString(),
    });

    return {
      requestId: created.requestId,
      tenantId: created.tenantId,
      slug,
      status: 'PENDING_EMAIL_VERIFICATION',
    };
  }

  async createGoogleRegistrationDraft(
    input: {
      orgName: string;
      orgType: 'NGO' | 'Society' | 'Institute' | 'Other';
      city: string;
      country: string;
      officialEmail: string;
      phone: string;
      website?: string | null;
      description: string;
      plannedEventTypes: string;
      firstPlannedEvent: string;
      expectedVolunteers: number;
      applicantName?: string;
      honeypot?: string;
    },
    ip: string
  ): Promise<{ draftId: string }> {
    if (input.honeypot && input.honeypot.trim().length > 0) {
      throw badRequest('Invalid registration submission');
    }

    await this.purgeExpiredRejectedRegistrations();
    await this.checkRegistrationRateLimit(ip, input.officialEmail);

    if (await this.repo.isVolunteerEmail(input.officialEmail)) {
      throw conflict(
        'This email is already registered as a volunteer account. Use a different email.'
      );
    }

    const duplicate = await this.repo.existsByEmailOrName(
      input.officialEmail,
      input.officialEmail,
      input.orgName
    );
    if (duplicate) {
      throw conflict(
        'An organization or registration request with this name or email already exists.'
      );
    }

    const draft: GoogleOrgDraft = {
      orgName: input.orgName,
      orgType: input.orgType,
      city: input.city,
      country: input.country,
      officialEmail: input.officialEmail,
      phone: input.phone,
      website: input.website?.trim() || null,
      description: input.description,
      plannedEventTypes: input.plannedEventTypes,
      firstPlannedEvent: input.firstPlannedEvent,
      expectedVolunteers: input.expectedVolunteers,
      applicantName: input.applicantName?.trim() || undefined,
    };

    const draftId = crypto.randomBytes(24).toString('base64url');
    const redis = getRedisClient();
    if (redis) {
      try {
        await redis.set(`org_google_draft:${draftId}`, JSON.stringify(draft), 'EX', 600);
        return { draftId };
      } catch {
        // fallback below
      }
    }
    googleOrgDraftFallback.set(draftId, { draft, expiresAt: Date.now() + 10 * 60 * 1000 });
    return { draftId };
  }

  async completeGoogleOrgRegistration(input: {
    draftId: string;
    googleSub: string;
    googleEmail: string;
    googleName: string | null;
    emailVerified: boolean;
  }) {
    if (!input.emailVerified) {
      throw unauthorized('Google account email must be verified', 'EMAIL_NOT_VERIFIED');
    }

    let draft: GoogleOrgDraft | null = null;
    const redis = getRedisClient();
    if (redis) {
      try {
        const key = `org_google_draft:${input.draftId}`;
        const raw = await redis.get(key);
        if (raw) {
          await redis.del(key);
          draft = JSON.parse(raw) as GoogleOrgDraft;
        }
      } catch {
        // fallback below
      }
    }
    if (!draft) {
      const mem = googleOrgDraftFallback.get(input.draftId);
      googleOrgDraftFallback.delete(input.draftId);
      if (mem && mem.expiresAt > Date.now()) {
        draft = mem.draft;
      }
    }
    if (!draft) {
      throw badRequest(
        'Organization registration session expired. Please fill the form and try again.'
      );
    }

    await this.purgeExpiredRejectedRegistrations();

    if (await this.repo.isVolunteerEmail(input.googleEmail)) {
      throw conflict(
        'This email is already registered as a volunteer account. Please sign in with a different Google account.'
      );
    }

    const duplicate = await this.repo.existsByEmailOrName(
      draft.officialEmail,
      input.googleEmail,
      draft.orgName
    );
    if (duplicate) {
      throw conflict(
        'An organization or registration request with this name or email already exists.'
      );
    }

    const slug = await this.generateUniqueSlug(draft.orgName);
    const applicantName =
      draft.applicantName || input.googleName?.trim() || input.googleEmail.split('@')[0];

    const created = await this.repo.createGooglePendingReviewRegistration({
      orgName: draft.orgName,
      slug,
      orgType: draft.orgType,
      city: draft.city,
      country: draft.country,
      officialEmail: draft.officialEmail,
      phone: draft.phone,
      website: draft.website,
      description: draft.description,
      plannedEventTypes: draft.plannedEventTypes,
      firstPlannedEvent: draft.firstPlannedEvent,
      expectedVolunteers: draft.expectedVolunteers,
      applicantName,
      applicantEmail: input.googleEmail,
      googleSub: input.googleSub,
    });

    const pendingCount = await this.repo.countPendingReview();
    emitOrgRegistrationUpdated({
      tenantId: created.tenantId,
      requestId: created.requestId,
      orgName: draft.orgName,
      status: 'PENDING_REVIEW',
      pendingCount,
    });

    const env = loadEnv();
    if (env.SUPERADMIN_NOTIFY_EMAIL) {
      void publishEmailEvent({
        type: 'ORG_NEW_REQUEST_SUPERADMIN',
        tenantId: created.tenantId,
        tenantName: draft.orgName,
        recipientEmail: env.SUPERADMIN_NOTIFY_EMAIL,
        recipientName: 'Platform SuperAdmin',
        applicantName,
        applicantEmail: input.googleEmail,
        timestamp: new Date().toISOString(),
      });
    }

    void publishAuditEvent({
      tenantId: created.tenantId,
      actorUserId: created.userId,
      action: 'ORG_REGISTRATION_GOOGLE_SUBMITTED',
      entityType: 'tenant_registration_request',
      entityId: created.requestId,
      metadata: { orgType: draft.orgType },
      timestamp: new Date().toISOString(),
    });

    return {
      requestId: created.requestId,
      tenantId: created.tenantId,
      orgName: draft.orgName,
      slug,
      status: 'PENDING_REVIEW' as const,
    };
  }

  async verifyEmail(rawToken: string) {
    if (!rawToken || rawToken.trim().length < 16) {
      throw badRequest('Invalid verification token');
    }

    const updated = await this.repo.verifyEmailByTokenHash(hashToken(rawToken.trim()));
    if (!updated) {
      throw badRequest('Verification link is invalid or has expired');
    }

    const pendingCount = await this.repo.countPendingReview();
    emitOrgRegistrationUpdated({
      tenantId: updated.tenant_id,
      requestId: updated.id,
      orgName: updated.org_name,
      status: 'PENDING_REVIEW',
      pendingCount,
    });

    const env = loadEnv();
    if (env.SUPERADMIN_NOTIFY_EMAIL) {
      void publishEmailEvent({
        type: 'ORG_NEW_REQUEST_SUPERADMIN',
        tenantId: updated.tenant_id,
        tenantName: updated.org_name,
        recipientEmail: env.SUPERADMIN_NOTIFY_EMAIL,
        recipientName: 'Platform SuperAdmin',
        applicantName: updated.applicant_name,
        applicantEmail: updated.applicant_email,
        timestamp: new Date().toISOString(),
      });
    }

    void publishAuditEvent({
      tenantId: updated.tenant_id,
      actorUserId: null,
      action: 'ORG_REGISTRATION_EMAIL_VERIFIED',
      entityType: 'tenant_registration_request',
      entityId: updated.id,
      metadata: {},
      timestamp: new Date().toISOString(),
    });

    return {
      requestId: updated.id,
      orgName: updated.org_name,
      status: updated.status,
    };
  }

  async listForSuperAdmin(status?: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED') {
    await this.purgeExpiredRejectedRegistrations();
    const [requests, pendingCount] = await Promise.all([
      this.repo.listForSuperAdmin(status),
      this.repo.countPendingReview(),
    ]);
    return { requests, pendingCount };
  }

  async getMyStatus(tenantId: string) {
    const req = await this.repo.getByTenantId(tenantId);
    if (!req) {
      throw notFound('No registration request found for this organization');
    }
    return req;
  }

  async approveRequest(requestId: string, reviewerId: string) {
    const approved = await this.repo.approveRequest(requestId, reviewerId);
    if (!approved) {
      throw notFound('Pending registration request not found');
    }

    await invalidatePublicTenantsCache();
    const pendingCount = await this.repo.countPendingReview();
    const env = loadEnv();

    emitOrgRegistrationUpdated({
      tenantId: approved.tenant_id,
      requestId: approved.id,
      orgName: approved.org_name,
      status: 'APPROVED',
      pendingCount,
    });

    void publishEmailEvent({
      type: 'ORG_APPROVED',
      tenantId: approved.tenant_id,
      tenantName: approved.org_name,
      recipientEmail: approved.applicant_email,
      recipientName: approved.applicant_name,
      loginUrl: `${env.FRONTEND_URL.replace(/\/$/, '')}/admin/login`,
      timestamp: new Date().toISOString(),
    });

    void publishAuditEvent({
      tenantId: approved.tenant_id,
      actorUserId: reviewerId,
      action: 'ORG_REGISTRATION_APPROVED',
      entityType: 'tenant_registration_request',
      entityId: approved.id,
      metadata: { orgName: approved.org_name },
      timestamp: new Date().toISOString(),
    });

    return approved;
  }

  async rejectRequest(requestId: string, reviewerId: string, reason: string) {
    const cleanReason = reason.trim();
    if (cleanReason.length < 5) {
      throw badRequest('A clear rejection reason (at least 5 characters) is required');
    }

    const rejected = await this.repo.rejectRequest(requestId, reviewerId, cleanReason);
    if (!rejected) {
      throw notFound('Pending registration request not found');
    }

    await invalidatePublicTenantsCache().catch(() => undefined);
    const pendingCount = await this.repo.countPendingReview();
    emitOrgRegistrationUpdated({
      tenantId: rejected.tenant_id,
      requestId: rejected.id,
      orgName: rejected.org_name,
      status: 'REJECTED',
      pendingCount,
    });

    const env = loadEnv();
    void publishEmailEvent({
      type: 'ORG_REJECTED',
      tenantId: rejected.tenant_id,
      tenantName: rejected.org_name,
      recipientEmail: rejected.applicant_email,
      recipientName: rejected.applicant_name,
      reason: cleanReason,
      loginUrl: `${env.FRONTEND_URL.replace(/\/$/, '')}/admin/login`,
      timestamp: new Date().toISOString(),
    });

    void publishAuditEvent({
      tenantId: rejected.tenant_id,
      actorUserId: reviewerId,
      action: 'ORG_REGISTRATION_REJECTED',
      entityType: 'tenant_registration_request',
      entityId: rejected.id,
      metadata: { orgName: rejected.org_name, reason: cleanReason },
      timestamp: new Date().toISOString(),
    });

    return rejected;
  }

  async acknowledgeAndPurge(tenantId: string) {
    const req = await this.repo.getByTenantId(tenantId);
    if (!req) {
      throw notFound('Registration request not found');
    }
    if (req.status !== 'REJECTED') {
      throw forbidden('Only rejected registrations can be acknowledged and purged');
    }

    await this.purgeTenantAndCache(tenantId);
    return { purged: true };
  }

  async listArchiveSummaries() {
    return this.repo.listArchiveSummaries();
  }

  async deleteArchiveSummary(
    id: string,
    actorUserId: string
  ): Promise<{ deleted: true; id: string }> {
    const res = await query<{ id: string; slug: string }>(
      `DELETE FROM organization_archive_summary WHERE id = $1 RETURNING id, slug`,
      [id]
    );
    if (!res.rows[0]) {
      throw notFound('Archive summary not found');
    }
    const rootRes = await query<{ id: string }>(
      `SELECT id FROM tenants WHERE slug = 'comsats-welfare' LIMIT 1`
    );
    if (rootRes.rows[0]) {
      void publishAuditEvent({
        tenantId: rootRes.rows[0].id,
        actorUserId,
        action: 'ARCHIVE_SUMMARY_DELETED',
        entityType: 'organization_archive_summary',
        entityId: null,
        metadata: { slug: res.rows[0].slug },
        timestamp: new Date().toISOString(),
      });
    }
    return { deleted: true, id: res.rows[0].id };
  }

  async purgeRejectedBySuperAdmin(requestId: string, archiveDownloaded: boolean) {
    if (!archiveDownloaded) {
      throw badRequest(
        'Please download the organization archive (.txt) before purging this rejected request.'
      );
    }
    const req = await this.repo.getById(requestId);
    if (!req) {
      throw notFound('Registration request not found');
    }
    if (req.status !== 'REJECTED') {
      throw forbidden('Only rejected registrations can be purged');
    }

    await this.purgeTenantAndCache(req.tenant_id);
    return { purged: true, orgName: req.org_name };
  }

  async purgeTenantAndCache(tenantId: string): Promise<void> {
    await this.repo.purgeTenantTransaction(tenantId);
    await invalidateTenantEventsCache(tenantId).catch(() => undefined);
    await invalidatePublicTenantsCache().catch(() => undefined);
  }

  async purgeExpiredRejectedRegistrations(): Promise<number> {
    try {
      const expiredIds = await this.repo.findExpiredPurgeTenantIds();
      for (const tenantId of expiredIds) {
        await this.purgeTenantAndCache(tenantId);
      }
      if (expiredIds.length > 0) {
        logger.info(
          { event: 'LAZY_PURGE_COMPLETED', count: expiredIds.length },
          'Purged expired rejected organization registrations'
        );
      }
      return expiredIds.length;
    } catch (err) {
      logger.warn(
        { event: 'LAZY_PURGE_ERROR', error: err instanceof Error ? err.message : String(err) },
        'Lazy purge check failed'
      );
      return 0;
    }
  }
}
