'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AdminShell } from '@/components/layouts/admin-shell';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';

interface EventVolunteersResponse {
  event: { id: string; event_name: string };
  volunteers: Array<{
    application_id: string;
    volunteer_id: string;
    volunteer_name: string;
    volunteer_email: string;
    volunteer_department: string | null;
    application_status: 'pending' | 'approved' | 'rejected';
  }>;
}

export default function AdminEventVolunteersPage() {
  const { id } = useParams<{ id: string }>();

  const { data, isLoading } = useQuery({
    queryKey: ['events', id, 'volunteers'],
    queryFn: async () => {
      const res = await apiFetch<{ data: EventVolunteersResponse }>(`/events/${id}/volunteers`);
      return res.data;
    },
  });

  return (
    <AdminShell title="Event Volunteers">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h5 className="m-0 text-[19px] font-semibold text-[var(--text-primary)]">
            Registered Volunteers
          </h5>
          <small className="text-[var(--text-muted)]">{data?.event.event_name}</small>
        </div>
        <Link
          href="/admin/events"
          className="inline-flex items-center rounded-[7px] border border-[var(--border)] px-3 py-1.5 text-[12.5px] text-[var(--text-sub)] no-underline"
        >
          <i className="bi bi-arrow-left mr-1.5" />
          Back
        </Link>
      </div>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-32 w-full" />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--table-border)] bg-[var(--table-head)] text-[13px] font-semibold text-[var(--text-sub)]">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Volunteer Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {!data || data.volunteers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-6 text-center text-[13.5px] text-[var(--text-muted)]"
                    >
                      No volunteers have applied for this event yet.
                    </td>
                  </tr>
                ) : (
                  data.volunteers.map((v, idx) => (
                    <tr
                      key={v.application_id}
                      className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0"
                    >
                      <td className="px-4 py-3 text-[var(--text-sub)]">{idx + 1}</td>
                      <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                        {v.volunteer_name}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-sub)]">{v.volunteer_email}</td>
                      <td className="px-4 py-3 text-[var(--text-sub)]">
                        {v.volunteer_department ?? '-'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            v.application_status === 'approved'
                              ? 'success'
                              : v.application_status === 'rejected'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {v.application_status}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AdminShell>
  );
}
