'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AlertBanner, AnimatedCounter, EmptyState, ProgressBar } from '@/components/clean-pro';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth, usePlatformStatus } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import { formatEventTimeRangePkt } from '@/lib/event-time';
import type { ProgressStatus } from '@/lib/types';

interface VolunteerProgressResponse {
  summary: {
    totalEvents: number;
    completedEvents: number;
    totalHours: number;
    averageProgress: number;
  };
  items: Array<{
    event_id: string;
    event_name: string;
    event_date: string;
    start_at: string | null;
    end_at: string | null;
    venue: string;
    event_status: string;
    progress_id: string | null;
    status: ProgressStatus;
    progress_percent: number;
    hours_contributed: number | null;
    admin_note: string | null;
    tasks: Array<{
      id: string;
      title: string;
      description: string | null;
      weight: number;
      sort_order: number;
      completed: boolean;
      completed_by: 'VOLUNTEER' | 'ADMIN' | null;
      verified_by_admin: boolean;
    }>;
  }>;
}

function statusBadgeVariant(status: ProgressStatus): 'success' | 'info' | 'neutral' {
  if (status === 'COMPLETED') return 'success';
  if (status === 'IN_PROGRESS') return 'info';
  return 'neutral';
}

function statusLabel(status: ProgressStatus): string {
  if (status === 'COMPLETED') return 'Completed';
  if (status === 'IN_PROGRESS') return 'In Progress';
  return 'Not Started';
}

export default function VolunteerProgressPage() {
  const { user } = useAuth();
  const { isReadOnly } = usePlatformStatus();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['progress', 'me'],
    enabled: Boolean(user && user.role === 'VOLUNTEER'),
    queryFn: async () => {
      const res = await apiFetch<{ data: VolunteerProgressResponse }>('/progress/me');
      return res.data;
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (vars: { eventId: string; taskId: string; completed: boolean }) =>
      apiFetch(`/progress/events/${vars.eventId}/tasks/${vars.taskId}/toggle`, {
        method: 'POST',
        body: JSON.stringify({ completed: vars.completed }),
      }),
    onSuccess: async () => {
      setFeedback({ type: 'success', msg: 'Progress updated.' });
      await queryClient.invalidateQueries({ queryKey: ['progress'] });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Unable to update task status',
      });
    },
  });

  const summary = data?.summary ?? {
    totalEvents: 0,
    completedEvents: 0,
    totalHours: 0,
    averageProgress: 0,
  };
  const items = data?.items ?? [];

  return (
    <VolunteerShell>
      <div className="mb-4">
        <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">My Progress</h5>
        <small className="text-[var(--mu)]">
          Track task completion across your approved events. Progress is tracked separately from
          attendance.
        </small>
      </div>

      {feedback && (
        <AlertBanner
          tone={feedback.type === 'success' ? 'success' : 'danger'}
          icon={feedback.type === 'success' ? 'bi-check-circle' : 'bi-exclamation-triangle'}
          className="mb-4"
        >
          {feedback.msg}
        </AlertBanner>
      )}

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="text-[12px] font-medium text-[var(--mu)]">Approved Events</div>
          <div className="mt-1 text-[26px] font-bold text-[var(--tx)]">
            <AnimatedCounter value={summary.totalEvents} />
          </div>
          <ProgressBar percent={summary.totalEvents > 0 ? 100 : 10} className="mt-2.5" />
        </Card>
        <Card className="p-5">
          <div className="text-[12px] font-medium text-[var(--mu)]">Completed Events</div>
          <div className="mt-1 text-[26px] font-bold text-[var(--ok-text)]">
            <AnimatedCounter value={summary.completedEvents} />
          </div>
          <ProgressBar
            percent={
              summary.totalEvents > 0
                ? Math.round((summary.completedEvents / summary.totalEvents) * 100)
                : 0
            }
            className="mt-2.5"
          />
        </Card>
        <Card className="p-5">
          <div className="text-[12px] font-medium text-[var(--mu)]">Average Progress</div>
          <div className="mt-1 text-[26px] font-bold text-[var(--ac-text)]">
            <AnimatedCounter value={summary.averageProgress} />%
          </div>
          <ProgressBar percent={summary.averageProgress} className="mt-2.5" />
        </Card>
        <Card className="p-5">
          <div className="text-[12px] font-medium text-[var(--mu)]">Hours Contributed</div>
          <div className="mt-1 text-[26px] font-bold text-[var(--tx)]">
            <AnimatedCounter value={summary.totalHours} />h
          </div>
          <ProgressBar
            percent={summary.totalHours > 0 ? Math.min(100, summary.totalHours * 5) : 0}
            className="mt-2.5"
          />
        </Card>
      </div>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-44 w-full" />
        </Card>
      ) : items.length === 0 ? (
        <EmptyState
          icon="bi-bar-chart-steps"
          title="No approved events yet"
          description="Once an organization approves your event application, your tasks and progress will appear here."
        />
      ) : (
        <div className="space-y-4">
          {items.map((ev) => (
            <Card key={ev.event_id}>
              <CardBody className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h6 className="m-0 text-[16px] font-semibold text-[var(--tx)]">
                      {ev.event_name}
                    </h6>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-[var(--mu)]">
                      <span>
                        <i className="bi bi-clock mr-1" />
                        {formatEventTimeRangePkt(ev.start_at, ev.end_at, ev.event_date)}
                      </span>
                      <span>
                        <i className="bi bi-geo-alt mr-1" />
                        {ev.venue}
                      </span>
                      {ev.hours_contributed !== null && (
                        <span>
                          <i className="bi bi-hourglass-split mr-1" />
                          {ev.hours_contributed}h logged
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold text-[var(--tx)]">
                      {ev.progress_percent}%
                    </span>
                    <Badge variant={statusBadgeVariant(ev.status)}>{statusLabel(ev.status)}</Badge>
                  </div>
                </div>

                <ProgressBar percent={ev.progress_percent} />

                {ev.admin_note && (
                  <div className="rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-[12.5px] text-[var(--mu)]">
                    <strong className="text-[var(--tx)]">Admin note:</strong> {ev.admin_note}
                  </div>
                )}

                {ev.tasks.length === 0 ? (
                  <p className="m-0 text-[13px] text-[var(--mu)]">
                    No checklist tasks assigned yet. Your progress status is managed directly by the
                    organization admin.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {ev.tasks.map((task) => {
                      const locked = task.verified_by_admin || isReadOnly;
                      return (
                        <label
                          key={task.id}
                          className={`flex items-start gap-3 rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-3.5 py-2.5 ${
                            locked ? 'opacity-85' : 'cursor-pointer hover:border-[var(--ac)]'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={task.completed}
                            disabled={locked || toggleMutation.isPending}
                            onChange={(e) =>
                              toggleMutation.mutate({
                                eventId: ev.event_id,
                                taskId: task.id,
                                completed: e.target.checked,
                              })
                            }
                            className="mt-0.5 h-4 w-4 rounded border-[var(--bd)] accent-[var(--ac)]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`text-[13.5px] font-medium ${
                                  task.completed
                                    ? 'text-[var(--mu)] line-through'
                                    : 'text-[var(--tx)]'
                                }`}
                              >
                                {task.title}
                              </span>
                              <Badge variant="neutral">Weight {task.weight}</Badge>
                              {task.verified_by_admin ? (
                                <Badge variant="success">
                                  <i className="bi bi-patch-check mr-1" />
                                  Verified
                                </Badge>
                              ) : task.completed ? (
                                <Badge variant="warning">Pending Verification</Badge>
                              ) : null}
                            </div>
                            {task.description && (
                              <p className="mt-0.5 mb-0 text-[12px] text-[var(--mu)]">
                                {task.description}
                              </p>
                            )}
                          </div>
                        </label>
                      );
                    })}
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </VolunteerShell>
  );
}
