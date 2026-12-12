'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AdminShell } from '@/components/layouts/admin-shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/utils';

interface RoleFormResponse {
  event: { id: string; event_name: string; event_date: string };
  volunteers: Array<{
    volunteer_id: string;
    volunteer_name: string;
    volunteer_department: string | null;
    role_name: string | null;
  }>;
  availableRoles: string[];
}

export default function AdminAssignRolesPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [roleMap, setRoleMap] = useState<Record<string, string>>({});

  const { data, isLoading } = useQuery({
    queryKey: ['roles', 'form', eventId],
    queryFn: async () => {
      const res = await apiFetch<{ data: RoleFormResponse }>(`/roles/events/${eventId}`);
      return res.data;
    },
  });

  useEffect(() => {
    if (data?.volunteers) {
      const initial: Record<string, string> = {};
      for (const v of data.volunteers) {
        initial[v.volunteer_id] = v.role_name ?? data.availableRoles[0] ?? 'Registration Desk';
      }
      setRoleMap(initial);
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const assignments = Object.entries(roleMap).map(([volunteerId, roleName]) => ({
        volunteerId,
        roleName,
      }));
      return apiFetch(`/roles/events/${eventId}`, {
        method: 'PUT',
        body: JSON.stringify({ assignments }),
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['roles'] });
      router.push('/admin/roles');
    },
  });

  return (
    <AdminShell title="Assign Roles">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h5 className="m-0 text-[19px] font-semibold text-[var(--text-primary)]">Assign Roles</h5>
          {data?.event && (
            <small className="text-[var(--text-muted)]">
              {data.event.event_name} &mdash; {formatDate(data.event.event_date)}
            </small>
          )}
        </div>
        <Link
          href="/admin/roles"
          className="inline-flex items-center rounded-[7px] border border-[var(--border)] px-3 py-1.5 text-[12.5px] text-[var(--text-sub)] no-underline"
        >
          <i className="bi bi-arrow-left mr-1.5" />
          Back
        </Link>
      </div>

      {isLoading ? (
        <Skeleton className="h-44 w-full" />
      ) : !data || data.volunteers.length === 0 ? (
        <div className="rounded-[8px] border border-[#eab308]/25 bg-[#eab308]/10 px-4 py-3.5 text-[14px] text-[#eab308]">
          No approved volunteers for this event yet. Approve applications first.
        </div>
      ) : (
        <Card>
          <CardBody>
            <div className="mb-4 overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--table-border)] bg-[var(--table-head)] text-[13px] font-semibold text-[var(--text-sub)]">
                    <th className="px-4 py-3">Volunteer</th>
                    <th className="px-4 py-3">Department</th>
                    <th className="px-4 py-3">Assign Role *</th>
                  </tr>
                </thead>
                <tbody>
                  {data.volunteers.map((v) => (
                    <tr
                      key={v.volunteer_id}
                      className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0"
                    >
                      <td className="px-4 py-3 font-medium">{v.volunteer_name}</td>
                      <td className="px-4 py-3 text-[var(--text-sub)]">
                        {v.volunteer_department ?? '-'}
                      </td>
                      <td className="px-4 py-3">
                        <Select
                          value={roleMap[v.volunteer_id] ?? ''}
                          onChange={(e) =>
                            setRoleMap((prev) => ({ ...prev, [v.volunteer_id]: e.target.value }))
                          }
                          className="max-w-[260px] py-1.5 text-[13px]"
                        >
                          {data.availableRoles.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </Select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              <i className="bi bi-check-circle" />
              {saveMutation.isPending ? 'Saving...' : 'Save Roles'}
            </Button>
          </CardBody>
        </Card>
      )}
    </AdminShell>
  );
}
