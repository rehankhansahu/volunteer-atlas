'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { EmptyState } from '@/components/clean-pro';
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
      <h5 className="mb-4 text-[20px] font-bold text-[var(--tx)]">
        Attendance Management &mdash; Select an Event
      </h5>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-36 w-full" />
        </Card>
      ) : events.length === 0 ? (
        <EmptyState
          icon="bi-check2-square"
          title="No events found"
          description="Create an event to manage volunteer attendance and QR check-ins."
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
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev, i) => (
                  <tr
                    key={ev.id}
                    className="border-b border-[var(--bd)] text-[13.5px] last:border-b-0 hover:bg-[var(--ac-soft)]"
                  >
                    <td className="px-4 py-3 text-[var(--mu)]">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--tx)]">{ev.event_name}</td>
                    <td className="px-4 py-3 text-[var(--mu)]">{formatDate(ev.event_date)}</td>
                    <td className="px-4 py-3 text-[var(--mu)]">{ev.venue}</td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/attendance/${ev.id}`}
                        className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--tx)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--bg)] no-underline transition-all hover:-translate-y-px hover:opacity-85"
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
