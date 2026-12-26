'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { EmptyState, ProgressBar } from '@/components/clean-pro';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import { deriveEventStatus, formatEventTimeRangePkt } from '@/lib/event-time';

interface AdminProgressOverviewRow {
  id: string;
  event_name: string;
  event_date: string;
  start_at: string | null;
  end_at: string | null;
  venue: string;
  status: string;
  approved_volunteers: number;
  tasks_count: number;
  completed_count: number;
  avg_progress: number;
}

export default function AdminProgressOverviewPage() {
  const { user } = useAuth();

  const { data: events = [], isLoading } = useQuery({
    queryKey: ['progress', 'admin', 'events'],
    enabled: Boolean(user && user.role !== 'VOLUNTEER'),
    queryFn: async () => {
      const res = await apiFetch<{ data: AdminProgressOverviewRow[] }>('/progress/events');
      return res.data;
    },
  });

  return (
    <AdminShell title="Progress Tracking">
      <div className="mb-4">
        <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">Event Progress Tracking</h5>
        <small className="text-[var(--mu)]">
          Manage task checklists, verify volunteer completions, and log hours. Separate from
          attendance records.
        </small>
      </div>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-44 w-full" />
        </Card>
      ) : events.length === 0 ? (
        <EmptyState
          icon="bi-bar-chart-steps"
          title="No events found"
          description="Create an event first to start tracking volunteer progress."
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {events.map((ev) => {
            const derived = deriveEventStatus(ev.start_at, ev.end_at, ev.status);
            return (
              <Card key={ev.id} className="flex flex-col justify-between p-5">
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <h6 className="m-0 text-[15.5px] font-semibold text-[var(--tx)]">
                      {ev.event_name}
                    </h6>
                    <Badge
                      variant={
                        derived === 'ONGOING'
                          ? 'success'
                          : derived === 'COMPLETED'
                            ? 'neutral'
                            : 'subtle'
                      }
                    >
                      {derived}
                    </Badge>
                  </div>
                  <div className="text-[12.5px] text-[var(--mu)]">
                    <i className="bi bi-clock mr-1.5" />
                    {formatEventTimeRangePkt(ev.start_at, ev.end_at, ev.event_date)}
                  </div>
                  <div className="flex flex-wrap gap-3 text-[12.5px] text-[var(--mu)]">
                    <span>
                      <i className="bi bi-people mr-1" />
                      {ev.approved_volunteers} approved
                    </span>
                    <span>
                      <i className="bi bi-list-check mr-1" />
                      {ev.tasks_count} tasks
                    </span>
                    <span>
                      <i className="bi bi-check2-circle mr-1" />
                      {ev.completed_count} completed
                    </span>
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-[12px] text-[var(--mu)]">
                      <span>Average progress</span>
                      <span className="font-semibold text-[var(--tx)]">{ev.avg_progress}%</span>
                    </div>
                    <ProgressBar percent={ev.avg_progress} />
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[var(--bd)]">
                  <Link
                    href={`/admin/progress/${ev.id}`}
                    className="inline-flex w-full items-center justify-center gap-1.5 rounded-[8px] bg-[var(--tx)] px-3.5 py-2 text-[13px] font-semibold text-[var(--bg)] no-underline transition-all hover:-translate-y-px hover:opacity-85"
                  >
                    <i className="bi bi-sliders" />
                    Manage Progress
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </AdminShell>
  );
}
