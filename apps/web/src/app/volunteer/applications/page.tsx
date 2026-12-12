'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import type { ApplicationItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export default function VolunteerApplicationsPage() {
  const { user } = useAuth();

  const { data: apps = [], isLoading } = useQuery({
    queryKey: ['applications', 'mine'],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{ data: ApplicationItem[] }>('/applications?limit=50');
      return res.data;
    },
  });

  return (
    <VolunteerShell>
      <h5 className="mb-4 text-[19px] font-semibold text-[var(--text-primary)]">My Applications</h5>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-32 w-full" />
        </Card>
      ) : apps.length === 0 ? (
        <div className="rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-3.5 text-[14px] text-[var(--accent)]">
          You have not applied to any events yet.{' '}
          <Link href="/volunteer/events" className="ml-1 font-semibold text-[var(--accent)]">
            Browse events &rarr;
          </Link>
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
                  <th className="px-4 py-3">Applied On</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((app, i) => (
                  <tr
                    key={app.id}
                    className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0 hover:bg-[var(--table-hover)]"
                  >
                    <td className="px-4 py-3 text-[var(--text-sub)]">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                      {app.event_name}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">
                      {app.event_date ? formatDate(app.event_date) : '-'}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">{app.venue}</td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">
                      {formatDate(app.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant={
                          app.status === 'approved'
                            ? 'success'
                            : app.status === 'rejected'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {app.status === 'approved'
                          ? 'Approved'
                          : app.status === 'rejected'
                            ? 'Rejected'
                            : 'Pending'}
                      </Badge>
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
