import { invalidateTenantDashboardCache } from '../../cache/cache-keys.js';
import { publishAuditEvent, publishCertificateJob } from '../../kafka/kafka.producer.js';
import { generateCertificatePdfBuffer } from '../../utils/certificate-pdf.js';
import { notFound } from '../../utils/errors.js';
import { buildPaginatedResult, type PaginatedResult } from '../../utils/pagination.js';
import { EventsRepository } from '../events/events.repository.js';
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
}
