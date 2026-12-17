export const KAFKA_TOPICS = {
  EMAILS: 'volunteer.emails',
  CERTIFICATES: 'volunteer.certificates',
  AUDIT: 'volunteer.audit',
  AUTOMATION: 'volunteer.automation',
} as const;

export interface EmailEventPayload {
  type:
    | 'WELCOME_VOLUNTEER'
    | 'APPLICATION_SUBMITTED'
    | 'APPLICATION_APPROVED'
    | 'APPLICATION_REJECTED'
    | 'CERTIFICATE_READY'
    | 'ORG_VERIFY_EMAIL'
    | 'ORG_NEW_REQUEST_SUPERADMIN'
    | 'ORG_APPROVED'
    | 'ORG_REJECTED'
    | 'EVENT_INVITATION';
  tenantId: string;
  tenantName: string;
  recipientEmail: string;
  recipientName: string;
  eventName?: string;
  certificateCode?: string;
  verifyUrl?: string;
  loginUrl?: string;
  reason?: string;
  applicantName?: string;
  applicantEmail?: string;
  count?: number;
  lastEvent?: string;
  eventDate?: string;
  venue?: string;
  inviteUrl?: string;
  unsubscribeUrl?: string;
  invitationId?: string;
  eventId?: string;
  volunteerId?: string;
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

export interface AutomationEventPayload {
  tenantId: string;
  tenantSlug: string;
  eventType: 'APPLICATION_APPROVED' | 'APPLICATION_REJECTED' | 'EVENT_REMINDER';
  volunteerName: string;
  eventName: string;
  status: 'approved' | 'rejected' | 'reminder';
  eventDate: string;
  telegramChatId: string;
  occurredAt: string;
}
