export const KAFKA_TOPICS = {
  EMAILS: 'volunteer.emails',
  CERTIFICATES: 'volunteer.certificates',
  AUDIT: 'volunteer.audit',
} as const;

export interface EmailEventPayload {
  type:
    | 'WELCOME_VOLUNTEER'
    | 'APPLICATION_SUBMITTED'
    | 'APPLICATION_APPROVED'
    | 'APPLICATION_REJECTED'
    | 'CERTIFICATE_READY';
  tenantId: string;
  tenantName: string;
  recipientEmail: string;
  recipientName: string;
  eventName?: string;
  certificateCode?: string;
  timestamp: string;
}

export interface CertificateJobPayload {
  tenantId: string;
  certificateId: string;
  volunteerId: string;
  eventId: string;
  certificateCode: string;
  timestamp: string;
}

export interface AuditEventPayload {
  tenantId: string;
  actorUserId: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  metadata?: Record<string, unknown>;
  requestId?: string;
  timestamp: string;
}
