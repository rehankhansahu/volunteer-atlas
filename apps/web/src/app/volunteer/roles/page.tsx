'use client';

import { useQuery } from '@tanstack/react-query';
import { EmptyState } from '@/components/clean-pro';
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
      <h5 className="mb-4 text-[20px] font-bold text-[var(--tx)]">My Assigned Roles</h5>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-32 w-full" />
        </Card>
      ) : roles.length === 0 ? (
        <EmptyState
          icon="bi-tag"
          title="No roles assigned yet"
          description="Roles are assigned by your organization admin after your application is approved."
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--bd)] bg-[var(--bg)] text-[12.5px] font-semibold text-[var(--mu)]">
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
                    className="border-b border-[var(--bd)] text-[13.5px] last:border-b-0 hover:bg-[var(--ac-soft)]"
                  >
                    <td className="px-4 py-3 text-[var(--mu)]">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--tx)]">{role.event_name}</td>
                    <td className="px-4 py-3 text-[var(--mu)]">
                      {role.event_date ? formatDate(role.event_date) : '-'}
                    </td>
                    <td className="px-4 py-3 text-[var(--mu)]">{role.venue}</td>
                    <td className="px-4 py-3">
                      <Badge variant="subtle">{role.role_name}</Badge>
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
