'use client';

import { useQuery } from '@tanstack/react-query';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import type { RoleAssignmentItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export default function VolunteerRolesPage() {
  const { user } = useAuth();

  const { data: roles = [], isLoading } = useQuery({
    queryKey: ['roles', 'mine'],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{ data: RoleAssignmentItem[] }>('/roles');
      return res.data;
    },
  });

  return (
    <VolunteerShell>
      <h5 className="mb-4 text-[19px] font-semibold text-[var(--text-primary)]">
        My Assigned Roles
      </h5>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-32 w-full" />
        </Card>
      ) : roles.length === 0 ? (
        <div className="rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-3.5 text-[14px] text-[var(--accent)]">
          No roles have been assigned to you yet. Roles are assigned after your application is
          approved.
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--table-border)] bg-[var(--table-head)] text-[13px] font-semibold text-[var(--text-sub)]">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Event Name</th>
                  <th className="px-4 py-3">Event Date</th>
                  <th className="px-4 py-3">Venue</th>
                  <th className="px-4 py-3">Assigned Role</th>
                </tr>
              </thead>
              <tbody>
                {roles.map((role, i) => (
                  <tr
                    key={role.id}
                    className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0 hover:bg-[var(--table-hover)]"
                  >
                    <td className="px-4 py-3 text-[var(--text-sub)]">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                      {role.event_name}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">
                      {role.event_date ? formatDate(role.event_date) : '-'}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">{role.venue}</td>
                    <td className="px-4 py-3">
                      <Badge variant="primary">{role.role_name}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </VolunteerShell>
  );
}
