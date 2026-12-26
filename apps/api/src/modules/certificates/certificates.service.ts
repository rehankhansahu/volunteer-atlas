import { invalidateTenantDashboardCache } from '../../cache/cache-keys.js';
import { loadEnv } from '../../config/env.js';
import { publishAuditEvent, publishCertificateJob } from '../../kafka/kafka.producer.js';
import { generateCertificatePdfBuffer } from '../../utils/certificate-pdf.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { buildPaginatedResult, type PaginatedResult } from '../../utils/pagination.js';
import { EventsRepository } from '../events/events.repository.js';
import { createNotification } from '../notifications/notifications.service.js';
import { CertificatesRepository, type CertificateRow } from './certificates.repository.js';

export class CertificatesService {
  constructor(
    private readonly repo = new CertificatesRepository(),
    private readonly eventsRepo = new EventsRepository()
  ) {}

  async listCertificates(input: {
    tenantId: string;
    volunteerId?: string;
    eventId?: string;
    page: number;
    limit: number;
  }): Promise<PaginatedResult<CertificateRow>> {
    const { rows, total } = await this.repo.listInTenant(input);
    return buildPaginatedResult(rows, total, input.page, input.limit);
  }

  async generateForEvent(input: {
    tenantId: string;
    tenantSlug: string;
    eventId: string;
  }): Promise<{ count: number; certificates: CertificateRow[] }> {
    const event = await this.eventsRepo.findByIdInTenant(input.eventId, input.tenantId);
    if (!event) {
      throw notFound('Event not found in this organization');
    }
    const certificates = await this.repo.generateForPresentVolunteers(input);
    await invalidateTenantDashboardCache(input.tenantId);

    const nowIso = new Date().toISOString();
    for (const cert of certificates) {
      void publishCertificateJob({
        tenantId: cert.tenant_id,
        certificateId: cert.id,
        volunteerId: cert.volunteer_id,
        eventId: cert.event_id,
        certificateCode: cert.certificate_code,
        timestamp: nowIso,
      });
      void createNotification({
        tenantId: cert.tenant_id,
        userId: cert.volunteer_id,
        type: 'CERTIFICATE_READY',
        title: 'Certificate Ready',
        body: `Your certificate (${cert.certificate_code}) for "${event.event_name}" is ready to download.`,
        link: '/volunteer/certificates',
      });
    }
    void publishAuditEvent({
      tenantId: input.tenantId,
      actorUserId: null,
      action: 'CERTIFICATES_GENERATED',
      entityType: 'event',
      entityId: input.eventId,
      metadata: { count: certificates.length },
      timestamp: nowIso,
    });

    return { count: certificates.length, certificates };
  }

  async downloadCertificatePdf(
    certificateId: string,
    tenantId: string
  ): Promise<{ filename: string; buffer: Buffer }> {
    const cert = await this.repo.findDetailedByIdInTenant(certificateId, tenantId);
    if (!cert || !cert.volunteer_name || !cert.event_name || !cert.event_date || !cert.venue) {
      throw notFound('Certificate not found in this organization');
    }

    const buffer = await generateCertificatePdfBuffer({
      certificateCode: cert.certificate_code,
      organizationName: cert.organization_name ?? 'Volunteer Atlas',
      volunteerName: cert.volunteer_name,
      volunteerDepartment: cert.volunteer_department ?? 'General',
      eventName: cert.event_name,
      eventDate: cert.event_date,
      venue: cert.venue,
      issueDate: cert.issue_date,
    });

    const rawName = `certificate_${cert.volunteer_name}_${cert.event_name}.pdf`;
    const filename = rawName.replace(/[^A-Za-z0-9_.-]/g, '_');

    return { filename, buffer };
  }

  async verifyCertificateCode(code: string): Promise<{
    valid: boolean;
    certificateCode: string;
    volunteerName: string;
    volunteerDepartment: string;
    organizationName: string;
    organizationSlug: string;
    eventName: string;
    eventDate: Date;
    venue: string;
    issueDate: Date;
    pdfStatus: 'pending' | 'generated' | 'failed';
    verificationUrl: string;
  }> {
    const normalized = code.trim().toUpperCase();
    if (!/^VA-[A-Z0-9-]{3,36}$/.test(normalized)) {
      throw badRequest('Invalid certificate code format');
    }

    const row = await this.repo.findPublicByCode(normalized);
    if (!row) {
      throw notFound('No valid certificate matches this code');
    }

    const baseFrontend = loadEnv().FRONTEND_URL.replace(/\/+$/, '');
    return {
      valid: true,
      certificateCode: row.certificate_code,
      volunteerName: row.volunteer_name,
      volunteerDepartment: row.volunteer_department ?? 'General',
      organizationName: row.organization_name,
      organizationSlug: row.organization_slug,
      eventName: row.event_name,
      eventDate: row.event_date,
      venue: row.venue,
      issueDate: row.issue_date,
      pdfStatus: row.pdf_status,
      verificationUrl: `${baseFrontend}/verify/${encodeURIComponent(row.certificate_code)}`,
    };
  }
}
