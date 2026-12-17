export type Role = 'SUPER_ADMIN' | 'TENANT_ADMIN' | 'VOLUNTEER';
export type TenantStatus =
  'PENDING_EMAIL_VERIFICATION' | 'PENDING_REVIEW' | 'ACTIVE' | 'REJECTED' | 'SUSPENDED';

export interface TenantRecord {
  id: string;
  name: string;
  slug: string;
  tagline: string | null;
  is_active: boolean;
  status?: TenantStatus;
  created_at: Date;
  updated_at: Date;
}

export interface UserRecord {
  id: string;
  tenant_id: string;
  role: Role;
  name: string;
  username: string | null;
  email: string;
  phone: string | null;
  department: string | null;
  password_hash: string | null;
  is_active: boolean;
  invitations_opt_out?: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface SafeUser {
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
  isActive: boolean;
  createdAt: Date;
}

export interface JwtAccessPayload {
  sub: string;
  tenantId: string;
  tenantSlug: string;
  role: Role;
  email: string;
  name: string;
}

export interface TenantContext {
  id: string;
  slug: string;
  name: string;
}

export function toSafeUser(user: UserRecord, tenant?: { slug: string; name: string }): SafeUser {
  return {
    id: user.id,
    tenantId: user.tenant_id,
    tenantSlug: tenant?.slug,
    tenantName: tenant?.name,
    role: user.role,
    name: user.name,
    username: user.username,
    email: user.email,
    phone: user.phone,
    department: user.department,
    isActive: user.is_active,
    createdAt: user.created_at,
  };
}
