'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AlertBanner, EmptyState } from '@/components/clean-pro';
import { ConfirmDeleteDialog } from '@/components/clean-pro/confirm-delete-dialog';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth, usePlatformStatus } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import { deriveEventStatus, formatEventTimeRangePkt } from '@/lib/event-time';
import type { EventItem, ManagedTenantItem, PaginationMeta } from '@/lib/types';

function AdminEventsContent() {
  const { user } = useAuth();
  const { isReadOnly } = usePlatformStatus();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const page = Number(searchParams.get('page') ?? '1') || 1;
  const search = searchParams.get('search') ?? '';
  const selectedTenantId = searchParams.get('tenantId') ?? '';
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const [searchInput, setSearchInput] = useState(search);
  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const { data: tenantsData } = useQuery({
    queryKey: ['tenants', 'manage'],
    enabled: isSuperAdmin,
    queryFn: () => apiFetch<{ data: ManagedTenantItem[] }>('/tenants/manage'),
  });
  const managedTenants = tenantsData?.data ?? [];

  const updateParams = (updates: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === undefined || v === '') next.delete(k);
      else next.set(k, String(v));
    }
    router.replace(`${pathname}?${next.toString()}`);
  };

  const eventsQueryKey = ['events', 'admin', { page, search, tenantId: selectedTenantId }];
  const { data, isLoading } = useQuery({
    queryKey: eventsQueryKey,
    enabled: Boolean(user && user.role !== 'VOLUNTEER'),
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '10',
        ...(search ? { search } : {}),
        ...(isSuperAdmin && selectedTenantId ? { tenantId: selectedTenantId } : {}),
      });
      return apiFetch<{ data: EventItem[]; meta: PaginationMeta }>(`/events?${qs.toString()}`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (ev: EventItem) =>
      apiFetch(`/events/${ev.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirmEventName: ev.event_name }),
      }),
    onMutate: async (ev) => {
      setFeedback(null);
      await queryClient.cancelQueries({ queryKey: eventsQueryKey });
      const prev = queryClient.getQueryData<{ data: EventItem[]; meta: PaginationMeta }>(
        eventsQueryKey
      );
      if (prev) {
        queryClient.setQueryData(eventsQueryKey, {
          ...prev,
          data: prev.data.filter((item) => item.id !== ev.id),
        });
      }
      return { prev };
    },
    onError: (err, _ev, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(eventsQueryKey, ctx.prev);
      setFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Unable to delete event',
      });
    },
    onSuccess: () => {
      setDeleteTarget(null);
      setFeedback({ type: 'success', msg: 'Event deleted successfully.' });
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const events = data?.data ?? [];
  const meta = data?.meta;

  return (
    <AdminShell title="Manage Events">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">All Events</h5>
        <div className="flex flex-wrap items-center gap-2">
          {isSuperAdmin && (
            <Select
              aria-label="Filter by organization"
              value={selectedTenantId}
              onChange={(e) => updateParams({ tenantId: e.target.value, page: 1 })}
              className="w-[210px] py-1.5 text-[13px]"
            >
              <option value="">Default Organization</option>
              {managedTenants.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.slug})
                </option>
              ))}
            </Select>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateParams({ search: searchInput.trim(), page: 1 });
            }}
            className="flex gap-2"
          >
            <Input
              aria-label="Search events"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search events..."
              className="w-[180px] py-1.5 text-[13px]"
            />
            <Button type="submit" variant="outline" size="sm">
              Search
            </Button>
          </form>
          <Link
            href="/admin/events/create"
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--tx)] px-3.5 py-1.5 text-[13px] font-semibold text-[var(--bg)] no-underline transition-all hover:-translate-y-px hover:opacity-85"
          >
            <i className="bi bi-plus-circle" />
            Create Event
          </Link>
        </div>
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

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-40 w-full" />
        </Card>
      ) : events.length === 0 ? (
        <EmptyState
          icon="bi-calendar-plus"
          title="No events found"
          description="Create an event for your organization or adjust your search filter."
          action={
            <Link href="/admin/events/create" className="btn-clean text-[13.5px] no-underline">
              Create Event
            </Link>
          }
        />
      ) : (
        <>
          <Card className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--bd)] bg-[var(--bg)] text-[12.5px] font-semibold text-[var(--mu)]">
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">Event Name</th>
                    <th className="px-4 py-3">Schedule (PKT)</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Venue</th>
                    <th className="px-4 py-3">Required</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event, idx) => (
                    <tr
                      key={event.id}
                      className="border-b border-[var(--bd)] text-[13.5px] last:border-b-0 hover:bg-[var(--ac-soft)]"
                    >
                      <td className="px-4 py-3 text-[var(--mu)]">{idx + 1}</td>
                      <td className="px-4 py-3 font-medium text-[var(--tx)]">{event.event_name}</td>
                      <td className="px-4 py-3 text-[12.5px] text-[var(--mu)]">
                        {formatEventTimeRangePkt(event.start_at, event.end_at, event.event_date)}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            deriveEventStatus(event.start_at, event.end_at, event.status) ===
                            'ONGOING'
                              ? 'success'
                              : deriveEventStatus(event.start_at, event.end_at, event.status) ===
                                  'COMPLETED'
                                ? 'neutral'
                                : 'subtle'
                          }
                        >
                          {event.derived_status ??
                            deriveEventStatus(event.start_at, event.end_at, event.status)}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-[var(--mu)]">{event.venue}</td>
                      <td className="px-4 py-3 text-[var(--mu)]">{event.required_volunteers}</td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/admin/progress/${event.id}`}
                            title="Progress Tracking"
                            className="inline-flex rounded-[7px] border border-[var(--ac-border)] bg-[var(--ac-tint)] px-2.5 py-1 text-[12px] text-[var(--ac-text)] no-underline transition-colors hover:border-[var(--ac)]"
                          >
                            <i className="bi bi-bar-chart-steps" />
                          </Link>
                          <Link
                            href={`/admin/events/${event.id}/volunteers`}
                            title="Volunteers"
                            className="inline-flex rounded-[7px] border border-[var(--info-border)] bg-[var(--info-tint)] px-2.5 py-1 text-[12px] text-[var(--info-text)] no-underline transition-colors hover:border-[var(--info)]"
                          >
                            <i className="bi bi-people" />
                          </Link>
                          <Link
                            href={`/admin/events/${event.id}/edit`}
                            title="Edit"
                            className="inline-flex rounded-[7px] border border-[var(--warn-border)] bg-[var(--warn-tint)] px-2.5 py-1 text-[12px] text-[var(--warn-text)] no-underline transition-colors hover:border-[var(--warn)]"
                          >
                            <i className="bi bi-pencil" />
                          </Link>
                          <Button
                            variant="outlineDanger"
                            size="sm"
                            className="px-2.5 py-1"
                            title="Delete"
                            disabled={isReadOnly || deleteMutation.isPending}
                            onClick={() => setDeleteTarget(event)}
                          >
                            <i className="bi bi-trash" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
          {meta && meta.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between text-[13px] text-[var(--mu)]">
              <span>
                Page {meta.page} of {meta.totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={meta.page <= 1}
                  onClick={() => updateParams({ page: meta.page - 1 })}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => updateParams({ page: meta.page + 1 })}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        title="Delete Event"
        description={
          deleteTarget
            ? (deleteTarget.certificates_count ?? 0) > 0
              ? `This event has ${deleteTarget.certificates_count} issued certificate(s). Delete "${deleteTarget.event_name}"? Related applications, roles, attendance, progress, tasks, and invitations will be removed. Issued certificates remain verifiable as "Deleted Event".`
              : `Delete "${deleteTarget.event_name}"? Related applications, roles, attendance, progress, tasks, and invitations will be removed.`
            : ''
        }
        confirmText={
          deleteTarget && (deleteTarget.certificates_count ?? 0) > 0
            ? deleteTarget.event_name
            : undefined
        }
        confirmLabel="Delete Event"
        isPending={deleteMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteMutation.mutate(deleteTarget);
        }}
      />
    </AdminShell>
  );
}

export default function AdminEventsPage() {
  return (
    <Suspense
      fallback={
        <AdminShell title="Manage Events">
          <Skeleton className="h-40 w-full" />
        </AdminShell>
      }
    >
      <AdminEventsContent />
    </Suspense>
  );
}
