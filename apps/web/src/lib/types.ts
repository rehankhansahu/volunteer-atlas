export type Role = 'SUPER_ADMIN' | 'TENANT_ADMIN' | 'VOLUNTEER';

export interface TenantItem {
  id: string;
  name: string;
  slug: string;
  tagline: string | null;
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
  venue: string;
  description: string;
  required_volunteers: number;
  approved_count?: number;
  applications_count?: number;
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
