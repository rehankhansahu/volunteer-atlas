import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  invalidatePublicTenantsCache,
  invalidateTenantEventsCache,
} from '../../cache/cache-keys.js';
import { getRedisClient } from '../../cache/redis.js';
import { loadEnv } from '../../config/env.js';
import { publishAuditEvent, publishEmailEvent } from '../../kafka/kafka.producer.js';
import { emitOrgRegistrationUpdated } from '../../sockets/socket.emitter.js';
import { AppError, badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
import { OrgRegistrationsRepository } from './org-registrations.repository.js';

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
    const verifyUrl = `${env.FRONTEND_URL.replace(/\/$/, '')}/admin/register?verify=${encodeURIComponent(rawVerifyToken)}`;

    void publishEmailEvent({
      type: 'ORG_VERIFY_EMAIL',
      tenantId: created.tenantId,
      tenantName: input.orgName,
      recipientEmail: input.applicantEmail,
      recipientName: input.applicantName,
      verifyUrl,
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

    const pendingCount = await this.repo.countPendingReview();
    emitOrgRegistrationUpdated({
      tenantId: rejected.tenant_id,
      requestId: rejected.id,
      orgName: rejected.org_name,
      status: 'REJECTED',
      pendingCount,
    });

    void publishEmailEvent({
      type: 'ORG_REJECTED',
      tenantId: rejected.tenant_id,
      tenantName: rejected.org_name,
      recipientEmail: rejected.applicant_email,
      recipientName: rejected.applicant_name,
      reason: cleanReason,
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
