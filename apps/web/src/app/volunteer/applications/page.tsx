'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { EmptyState } from '@/components/clean-pro';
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
      <h5 className="mb-4 text-[20px] font-bold text-[var(--tx)]">My Applications</h5>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-32 w-full" />
        </Card>
      ) : apps.length === 0 ? (
        <EmptyState
          icon="bi-clipboard"
          title="No applications yet"
          description="Apply to an upcoming event in your organization to get started."
          action={
            <Link href="/volunteer/events" className="btn-clean text-[13.5px] no-underline">
              Browse Events
            </Link>
          }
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
                  <th className="px-4 py-3">Applied On</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((app, i) => (
                  <tr
                    key={app.id}
                    className="border-b border-[var(--bd)] text-[13.5px] last:border-b-0 hover:bg-[var(--ac-soft)]"
                  >
                    <td className="px-4 py-3 text-[var(--mu)]">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--tx)]">{app.event_name}</td>
                    <td className="px-4 py-3 text-[var(--mu)]">
                      {app.event_date ? formatDate(app.event_date) : '-'}
                    </td>
                    <td className="px-4 py-3 text-[var(--mu)]">{app.venue}</td>
                    <td className="px-4 py-3 text-[var(--mu)]">{formatDate(app.created_at)}</td>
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
