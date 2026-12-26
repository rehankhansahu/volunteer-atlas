'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AlertBanner, EmptyState, ProgressBar } from '@/components/clean-pro';
import { AdminShell } from '@/components/layouts/admin-shell';
import { usePlatformStatus } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import { formatEventTimeRangePkt } from '@/lib/event-time';
import type { EventTaskItem, ProgressStatus } from '@/lib/types';

interface AdminEventProgressResponse {
  event: {
    id: string;
    event_name: string;
    event_date: string;
    start_at: string | null;
    end_at: string | null;
    venue: string;
    status: string;
  };
  tasks: EventTaskItem[];
  volunteers: Array<{
    volunteer_id: string;
    volunteer_name: string;
    volunteer_email: string;
    department: string | null;
    attendance_status: 'present' | 'absent' | null;
    progress_id: string | null;
    status: ProgressStatus;
    progress_percent: number;
    hours_contributed: number | null;
    admin_note: string | null;
    updated_at: string | null;
    completions: Array<{
      progress_id: string;
      task_id: string;
      completed_by: string;
      verified_by_admin: boolean;
      completed_at: string;
    }>;
  }>;
}

export default function AdminEventProgressPage() {
  const { eventId } = useParams<{ eventId: string }>();
  const { isReadOnly } = usePlatformStatus();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const [newTitle, setNewTitle] = useState('');
  const [newWeight, setNewWeight] = useState('1');
  const [bulkStatus, setBulkStatus] = useState<ProgressStatus>('COMPLETED');
  const [selectedVols, setSelectedVols] = useState<string[]>([]);
  const [hoursDraft, setHoursDraft] = useState<Record<string, string>>({});
  const [noteDraft, setNoteDraft] = useState<Record<string, string>>({});

  const queryKey = ['progress', 'admin', 'event', eventId];

  const { data, isLoading } = useQuery({
    queryKey,
    enabled: Boolean(eventId),
    queryFn: async () => {
      const res = await apiFetch<{ data: AdminEventProgressResponse }>(
        `/progress/events/${eventId}`
      );
      return res.data;
    },
  });

  const addTaskMutation = useMutation({
    mutationFn: async () =>
      apiFetch(`/progress/events/${eventId}/tasks`, {
        method: 'POST',
        body: JSON.stringify({
          title: newTitle.trim(),
          weight: Number(newWeight) || 1,
          sortOrder: (data?.tasks.length ?? 0) + 1,
        }),
      }),
    onSuccess: async () => {
      setNewTitle('');
      setNewWeight('1');
      setFeedback({ type: 'success', msg: 'Task added to checklist.' });
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Unable to add task',
      });
    },
  });

  const deleteTaskMutation = useMutation({
    mutationFn: async (taskId: string) =>
      apiFetch(`/progress/events/${eventId}/tasks/${taskId}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setFeedback({ type: 'success', msg: 'Task removed.' });
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  const updateVolunteerMutation = useMutation({
    mutationFn: async (vars: {
      volunteerId: string;
      status?: ProgressStatus;
      hoursContributed?: number | null;
      adminNote?: string | null;
      verifyTaskIds?: string[];
      unverifyTaskIds?: string[];
    }) =>
      apiFetch(`/progress/events/${eventId}/volunteers/${vars.volunteerId}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: vars.status,
          hoursContributed: vars.hoursContributed,
          adminNote: vars.adminNote,
          verifyTaskIds: vars.verifyTaskIds,
          unverifyTaskIds: vars.unverifyTaskIds,
        }),
      }),
    onSuccess: async () => {
      setFeedback({ type: 'success', msg: 'Volunteer progress saved.' });
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Unable to update progress',
      });
    },
  });

  const bulkUpdateMutation = useMutation({
    mutationFn: async () =>
      apiFetch('/rpc', {
        method: 'POST',
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'bulkUpdateProgress',
          params: {
            eventId,
            records: selectedVols.map((volunteerId) => ({
              volunteerId,
              status: bulkStatus,
            })),
          },
        }),
      }),
    onSuccess: async () => {
      setSelectedVols([]);
      setFeedback({ type: 'success', msg: `Bulk progress updated to ${bulkStatus}.` });
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (err) => {
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Bulk update failed',
      });
    },
  });

  const toggleSelect = (id: string) => {
    setSelectedVols((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  if (isLoading || !data) {
    return (
      <AdminShell title="Event Progress">
        <Skeleton className="h-64 w-full" />
      </AdminShell>
    );
  }

  return (
    <AdminShell title={`Progress: ${data.event.event_name}`}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">{data.event.event_name}</h5>
          <small className="text-[var(--mu)]">
            {formatEventTimeRangePkt(data.event.start_at, data.event.end_at, data.event.event_date)}{' '}
            • {data.event.venue}
          </small>
        </div>
        <Link
          href="/admin/progress"
          className="inline-flex items-center rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac-text)]"
        >
          <i className="bi bi-arrow-left mr-1.5" />
          Back
        </Link>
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

      {/* Checklist CRUD (spotlight disabled because it contains a form) */}
      <Card spotlight={false} className="mb-5">
        <CardBody className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h6 className="m-0 text-[15px] font-semibold text-[var(--tx)]">
                Event Tasks Checklist
              </h6>
              <small className="text-[var(--mu)]">
                If no tasks exist, volunteer progress can be updated manually below.
              </small>
            </div>
            <Badge variant="subtle">{data.tasks.length} task(s)</Badge>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTitle.trim()) return;
              addTaskMutation.mutate();
            }}
            className="flex flex-wrap items-end gap-3"
          >
            <div className="min-w-[220px] flex-1">
              <label
                htmlFor="new-task-title"
                className="mb-1 block text-[12.5px] font-medium text-[var(--mu)]"
              >
                Task Title
              </label>
              <Input
                id="new-task-title"
                value={newTitle}
                disabled={isReadOnly}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Setup registration desk"
              />
            </div>
            <div className="w-[110px]">
              <label
                htmlFor="new-task-weight"
                className="mb-1 block text-[12.5px] font-medium text-[var(--mu)]"
              >
                Weight
              </label>
              <Input
                id="new-task-weight"
                type="number"
                min={1}
                max={100}
                disabled={isReadOnly}
                value={newWeight}
                onChange={(e) => setNewWeight(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              disabled={isReadOnly || !newTitle.trim() || addTaskMutation.isPending}
            >
              <i className="bi bi-plus-lg" />
              Add Task
            </Button>
          </form>

          {data.tasks.length > 0 && (
            <div className="space-y-2">
              {data.tasks.map((t) => (
                <div
                  key={t.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-3.5 py-2"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-[13.5px] font-medium text-[var(--tx)]">{t.title}</span>
                    <Badge variant="neutral">Weight {t.weight}</Badge>
                  </div>
                  <Button
                    variant="outlineDanger"
                    size="sm"
                    disabled={isReadOnly || deleteTaskMutation.isPending}
                    onClick={() => deleteTaskMutation.mutate(t.id)}
                  >
                    <i className="bi bi-trash" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {/* Bulk actions bar */}
      {selectedVols.length > 0 && (
        <Card spotlight={false} className="mb-4 border-[var(--ac-border)]">
          <CardBody className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span className="text-[13px] font-semibold text-[var(--tx)]">
              {selectedVols.length} volunteer(s) selected
            </span>
            <div className="flex items-center gap-2">
              <Select
                aria-label="Bulk progress status"
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value as ProgressStatus)}
                className="w-[160px] py-1.5 text-[13px]"
              >
                <option value="NOT_STARTED">Not Started</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="COMPLETED">Completed</option>
              </Select>
              <Button
                size="sm"
                disabled={isReadOnly || bulkUpdateMutation.isPending}
                onClick={() => bulkUpdateMutation.mutate()}
              >
                Bulk Update
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Volunteer progress table */}
      {data.volunteers.length === 0 ? (
        <EmptyState
          icon="bi-people"
          title="No approved volunteers yet"
          description="Approve volunteer applications for this event to track their progress."
        />
      ) : (
        <Card spotlight={false} className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--bd)] bg-[var(--bg)] text-[12.5px] font-semibold text-[var(--mu)]">
                  <th className="px-4 py-3">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="px-4 py-3">Volunteer</th>
                  <th className="px-4 py-3">Attendance (Read-only)</th>
                  <th className="px-4 py-3">Progress</th>
                  <th className="px-4 py-3">Tasks</th>
                  <th className="px-4 py-3">Hours / Note</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.volunteers.map((v) => {
                  const hoursVal =
                    hoursDraft[v.volunteer_id] ??
                    (v.hours_contributed !== null ? String(v.hours_contributed) : '');
                  const noteVal = noteDraft[v.volunteer_id] ?? v.admin_note ?? '';
                  const compMap = new Map(v.completions.map((c) => [c.task_id, c]));

                  return (
                    <tr
                      key={v.volunteer_id}
                      className="border-b border-[var(--bd)] align-top text-[13px] last:border-b-0"
                    >
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${v.volunteer_name}`}
                          checked={selectedVols.includes(v.volunteer_id)}
                          onChange={() => toggleSelect(v.volunteer_id)}
                          className="h-4 w-4 rounded border-[var(--bd)] accent-[var(--ac)]"
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[var(--tx)]">{v.volunteer_name}</div>
                        <div className="text-[12px] text-[var(--mu)]">{v.volunteer_email}</div>
                      </td>
                      <td className="px-4 py-3">
                        {v.attendance_status === 'present' ? (
                          <Badge variant="success">Present</Badge>
                        ) : v.attendance_status === 'absent' ? (
                          <Badge variant="danger">Absent</Badge>
                        ) : (
                          <Badge variant="neutral">Unmarked</Badge>
                        )}
                      </td>
                      <td className="min-w-[140px] px-4 py-3">
                        <div className="mb-1 text-[12px] font-semibold text-[var(--tx)]">
                          {v.progress_percent}%
                        </div>
                        <ProgressBar percent={v.progress_percent} />
                      </td>
                      <td className="min-w-[180px] px-4 py-3">
                        {data.tasks.length === 0 ? (
                          <span className="text-[12px] text-[var(--mu)]">Manual mode</span>
                        ) : (
                          <div className="space-y-1">
                            {data.tasks.map((t) => {
                              const comp = compMap.get(t.id);
                              const verified = Boolean(comp?.verified_by_admin);
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  disabled={isReadOnly || updateVolunteerMutation.isPending}
                                  onClick={() =>
                                    updateVolunteerMutation.mutate({
                                      volunteerId: v.volunteer_id,
                                      verifyTaskIds: verified ? undefined : [t.id],
                                      unverifyTaskIds: verified ? [t.id] : undefined,
                                    })
                                  }
                                  className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-[6px] border px-2 py-1 text-left text-[11.5px] ${
                                    verified
                                      ? 'border-[var(--ok-border)] bg-[var(--ok-tint)] text-[var(--ok-text)]'
                                      : comp
                                        ? 'border-[var(--warn-border)] bg-[var(--warn-tint)] text-[var(--warn-text)]'
                                        : 'border-[var(--bd)] bg-[var(--bg)] text-[var(--mu)]'
                                  }`}
                                >
                                  <span className="truncate">{t.title}</span>
                                  <span>{verified ? 'Verified' : comp ? 'Verify?' : 'Mark'}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </td>
                      <td className="min-w-[190px] px-4 py-3">
                        <div className="flex flex-col gap-1.5">
                          <Input
                            aria-label={`Hours for ${v.volunteer_name}`}
                            type="number"
                            min={0}
                            step="0.5"
                            placeholder="Hours"
                            disabled={isReadOnly}
                            value={hoursVal}
                            onChange={(e) =>
                              setHoursDraft((prev) => ({
                                ...prev,
                                [v.volunteer_id]: e.target.value,
                              }))
                            }
                            className="h-8 text-[12px]"
                          />
                          <Input
                            aria-label={`Note for ${v.volunteer_name}`}
                            placeholder="Admin note..."
                            disabled={isReadOnly}
                            value={noteVal}
                            onChange={(e) =>
                              setNoteDraft((prev) => ({
                                ...prev,
                                [v.volunteer_id]: e.target.value,
                              }))
                            }
                            className="h-8 text-[12px]"
                          />
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={isReadOnly || updateVolunteerMutation.isPending}
                            onClick={() =>
                              updateVolunteerMutation.mutate({
                                volunteerId: v.volunteer_id,
                                hoursContributed: hoursVal.trim() === '' ? null : Number(hoursVal),
                                adminNote: noteVal.trim() || null,
                              })
                            }
                          >
                            Save
                          </Button>
                        </div>
                      </td>
                      <td className="min-w-[140px] px-4 py-3">
                        <Select
                          aria-label={`Status for ${v.volunteer_name}`}
                          value={v.status}
                          disabled={isReadOnly || updateVolunteerMutation.isPending}
                          onChange={(e) =>
                            updateVolunteerMutation.mutate({
                              volunteerId: v.volunteer_id,
                              status: e.target.value as ProgressStatus,
                            })
                          }
                          className="h-9 text-[12.5px]"
                        >
                          <option value="NOT_STARTED">Not Started</option>
                          <option value="IN_PROGRESS">In Progress</option>
                          <option value="COMPLETED">Completed</option>
                        </Select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AdminShell>
  );
}
