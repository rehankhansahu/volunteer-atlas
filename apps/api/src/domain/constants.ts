export const VOLUNTEER_ROLES = [
  'Registration Desk',
  'Technical Support',
  'Stage Management',
  'Hospitality',
  'Photography',
  'Crowd Management',
] as const;

export type VolunteerRoleName = (typeof VOLUNTEER_ROLES)[number];

export const APPLICATION_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const ATTENDANCE_STATUSES = ['present', 'absent'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];
