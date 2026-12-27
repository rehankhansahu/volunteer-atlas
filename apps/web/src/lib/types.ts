export type Role = 'SUPER_ADMIN' | 'TENANT_ADMIN' | 'VOLUNTEER';

export interface TenantItem {
  id: string;
  name: string;
  slug: string;
  tagline: string | null;
  status?: string;
}

export interface AuthUser {
  id: string;
  tenantId: string;
  tenantSlug?: string;
  tenantName?: string;
  role: Role;
  name: string;
  username: string | null;
  email: string;
  phone: string | null;
  department: string | null;
  profileCompleted?: boolean;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface EventItem {
  id: string;
  tenant_id: string;
  event_name: string;
  event_date: string;
  start_at?: string | null;
  end_at?: string | null;
  status?: string;
  derived_status?: 'UPCOMING' | 'ONGOING' | 'COMPLETED';
  venue: string;
  description: string;
  required_volunteers: number;
  approved_count?: number;
  applications_count?: number;
  certificates_count?: number;
  my_application_status?: 'pending' | 'approved' | 'rejected' | null;
  created_at: string;
}

export interface ApplicationItem {
  id: string;
  volunteer_id: string;
  event_id: string;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
  volunteer_name?: string;
  volunteer_email?: string;
  volunteer_department?: string | null;
  event_name?: string;
  event_date?: string;
  venue?: string;
}

export interface RoleAssignmentItem {
  id: string;
  volunteer_id: string;
  event_id: string;
  role_name: string;
  event_name?: string;
  event_date?: string;
  venue?: string;
}

export interface AttendanceItem {
  id: string;
  volunteer_id: string;
  event_id: string;
  attendance_status: 'present' | 'absent';
  event_name?: string;
  event_date?: string;
  venue?: string;
}

export interface CertificateItem {
  id: string;
  volunteer_id: string;
  event_id: string;
  certificate_code: string;
  issue_date: string;
  pdf_status: 'pending' | 'generated' | 'failed';
  volunteer_name?: string;
  event_name?: string;
  event_date?: string;
  venue?: string;
  organization_name?: string;
}

export interface VolunteerListItem {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  department: string | null;
  created_at: string;
  applications_count: number;
  certificates_count: number;
}

export interface CertificateVerificationResult {
  valid: boolean;
  certificateCode: string;
  volunteerName: string;
  volunteerDepartment: string;
  organizationName: string;
  organizationSlug: string;
  eventName: string;
  eventDate: string;
  venue: string;
  issueDate: string;
  pdfStatus: 'pending' | 'generated' | 'failed';
  verificationUrl: string;
}

export interface EventCheckInQrPayload {
  eventId: string;
  eventName: string;
  eventDate: string;
  venue: string;
  token: string;
  checkinUrl: string;
  qrDataUrl: string;
  expiresInHours: number;
}

export interface ManagedTenantItem extends TenantItem {
  is_active: boolean;
  created_at: string;
  updated_at: string;
  users_count: number;
  events_count: number;
  applications_count: number;
  certificates_count: number;
}

export interface AuditLogItem {
  id: string;
  tenant_id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  metadata: Record<string, unknown>;
  request_id: string | null;
  created_at: string;
  actor_name: string | null;
  actor_email: string | null;
  actor_role: string | null;
}

export interface NotificationItem {
  id: string;
  tenant_id: string;
  user_id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export type ProgressStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export interface EventTaskItem {
  id: string;
  tenant_id: string;
  event_id: string;
  title: string;
  description: string | null;
  weight: number;
  sort_order: number;
  created_at: string;
}

export interface VolunteerTaskCompletionItem {
  task_id: string;
  title: string;
  description: string | null;
  weight: number;
  sort_order: number;
  completed: boolean;
  completed_at: string | null;
  completed_by: 'VOLUNTEER' | 'ADMIN' | null;
  verified_by_admin: boolean;
}

export interface VolunteerProgressEventItem {
  event_id: string;
  event_name: string;
  event_date: string;
  start_at: string | null;
  end_at: string | null;
  venue: string;
  progress_id: string | null;
  status: ProgressStatus;
  progress_percent: number;
  hours_contributed: string | number | null;
  admin_note: string | null;
  updated_at: string | null;
  tasks: VolunteerTaskCompletionItem[];
}

export interface AdminProgressEventSummary {
  id: string;
  event_name: string;
  event_date: string;
  start_at: string | null;
  end_at: string | null;
  venue: string;
  tasks_count: number;
  approved_volunteers_count: number;
  completed_count: number;
  in_progress_count: number;
  avg_progress_percent: number;
}

export interface AdminEventProgressVolunteerRow {
  volunteer_id: string;
  volunteer_name: string;
  volunteer_email: string;
  volunteer_department: string | null;
  attendance_status: 'present' | 'absent' | null;
  progress_id: string | null;
  status: ProgressStatus;
  progress_percent: number;
  hours_contributed: string | number | null;
  admin_note: string | null;
  updated_at: string | null;
  completions: Array<{
    task_id: string;
    completed_at: string;
    completed_by: 'VOLUNTEER' | 'ADMIN';
    verified_by_admin: boolean;
  }>;
}
