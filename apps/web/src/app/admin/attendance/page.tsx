'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth } from '@/components/providers';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import type { EventItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export default function AdminAttendanceIndexPage() {
  const { user } = useAuth();

  const { data: events = [], isLoading } = useQuery({
    queryKey: ['events', 'admin', 'attendance-index'],
    enabled: Boolean(user && user.role !== 'VOLUNTEER'),
    queryFn: async () => {
      const res = await apiFetch<{ data: EventItem[] }>('/events?limit=50');
      return res.data;
    },
  });

  return (
    <AdminShell title="Attendance Management">
      <h5 className="mb-4 text-[19px] font-semibold text-[var(--text-primary)]">
        Attendance Management &mdash; Select an Event
      </h5>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-36 w-full" />
        </Card>
      ) : events.length === 0 ? (
        <div className="rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-3.5 text-[14px] text-[var(--accent)]">
          No events found.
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
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev, i) => (
                  <tr
                    key={ev.id}
                    className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0 hover:bg-[var(--table-hover)]"
                  >
                    <td className="px-4 py-3 text-[var(--text-sub)]">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                      {ev.event_name}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">
                      {formatDate(ev.event_date)}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">{ev.venue}</td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/attendance/${ev.id}`}
                        className="inline-flex items-center gap-1.5 rounded-[7px] bg-[var(--accent)] px-3 py-1.5 text-[12.5px] font-medium text-white no-underline hover:bg-[var(--accent-hover)]"
                      >
                        <i className="bi bi-check2-square" />
                        Mark Attendance
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AdminShell>
  );
}
