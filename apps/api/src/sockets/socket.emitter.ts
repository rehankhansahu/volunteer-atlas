import {
  getSocketServer,
  tenantAdminsRoom,
  tenantEventRoom,
  tenantUserRoom,
} from './socket.server.js';

export interface ApplicationUpdatedEvent {
  tenantId: string;
  applicationId: string;
  eventId: string;
  volunteerId: string;
  status: 'pending' | 'approved' | 'rejected';
  updatedAt: string;
}

export interface AttendanceUpdatedEvent {
  tenantId: string;
  eventId: string;
  volunteerId: string;
  attendanceStatus: 'present' | 'absent';
  updatedAt: string;
}

export interface RoleAssignedEvent {
  tenantId: string;
  eventId: string;
  volunteerId: string;
  roleName: string;
  updatedAt: string;
}

export interface CertificateReadyEvent {
  tenantId: string;
  certificateId: string;
  eventId: string;
  volunteerId: string;
  certificateCode: string;
  updatedAt: string;
}

export function emitApplicationUpdated(payload: ApplicationUpdatedEvent): void {
  const io = getSocketServer();
  if (!io) return;

  io.to([
    tenantAdminsRoom(payload.tenantId),
    tenantUserRoom(payload.tenantId, payload.volunteerId),
    tenantEventRoom(payload.tenantId, payload.eventId),
  ]).emit('application:updated', payload);
}

export function emitAttendanceUpdated(payload: AttendanceUpdatedEvent): void {
  const io = getSocketServer();
  if (!io) return;

  io.to([
    tenantAdminsRoom(payload.tenantId),
    tenantUserRoom(payload.tenantId, payload.volunteerId),
    tenantEventRoom(payload.tenantId, payload.eventId),
  ]).emit('attendance:updated', payload);
}

export function emitRoleAssigned(payload: RoleAssignedEvent): void {
  const io = getSocketServer();
  if (!io) return;

  io.to([
    tenantUserRoom(payload.tenantId, payload.volunteerId),
    tenantEventRoom(payload.tenantId, payload.eventId),
  ]).emit('role:assigned', payload);
}

export function emitCertificateReady(payload: CertificateReadyEvent): void {
  const io = getSocketServer();
  if (!io) return;

  io.to([
    tenantAdminsRoom(payload.tenantId),
    tenantUserRoom(payload.tenantId, payload.volunteerId),
  ]).emit('certificate:ready', payload);
}

export function emitPlatformReadOnly(payload: {
  readOnly: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}): void {
  const io = getSocketServer();
  if (!io) return;

  io.emit('platform:read-only', payload);
}

export function emitOrgRegistrationUpdated(payload: {
  tenantId: string;
  requestId?: string;
  orgName: string;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'PURGED';
  pendingCount?: number;
}): void {
  const io = getSocketServer();
  if (!io) return;

  io.to('platform:superadmins').emit('org-registration:updated', payload);
  io.to(tenantAdminsRoom(payload.tenantId)).emit('org-registration:status', payload);
}

export interface ProgressUpdatedEvent {
  tenantId: string;
  eventId: string;
  volunteerId: string;
  status: 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';
  progressPercent: number;
  hoursContributed: number | null;
  updatedAt: string;
}

export function emitProgressUpdated(payload: ProgressUpdatedEvent): void {
  const io = getSocketServer();
  if (!io) return;

  io.to([
    tenantAdminsRoom(payload.tenantId),
    tenantUserRoom(payload.tenantId, payload.volunteerId),
    tenantEventRoom(payload.tenantId, payload.eventId),
  ]).emit('progress:updated', payload);
}

export interface NotificationNewEvent {
  id: string;
  tenantId: string;
  userId: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  readAt: string | null;
  createdAt: string;
}

export function emitNotificationNew(payload: NotificationNewEvent): void {
  const io = getSocketServer();
  if (!io) return;

  // Strictly isolated to the target user's tenant-scoped room
  io.to(tenantUserRoom(payload.tenantId, payload.userId)).emit('notification:new', payload);
}
