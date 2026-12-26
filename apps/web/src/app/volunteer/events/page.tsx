'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AlertBanner, EmptyState } from '@/components/clean-pro';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import { deriveEventStatus, formatEventTimeRangePkt } from '@/lib/event-time';
import type { EventItem, PaginationMeta } from '@/lib/types';

function EventsSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <Card key={i} className="p-5">
          <Skeleton className="mb-3 h-5 w-2/3" />
          <Skeleton className="mb-2 h-4 w-1/2" />
          <Skeleton className="mb-4 h-12 w-full" />
          <Skeleton className="h-8 w-full" />
        </Card>
      ))}
    </div>
  );
}

function VolunteerEventsContent() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const page = Number(searchParams.get('page') ?? '1') || 1;
  const search = searchParams.get('search') ?? '';
  const sortBy = searchParams.get('sortBy') ?? 'event_date';
  const sortOrder = searchParams.get('sortOrder') ?? 'asc';
  const [searchInput, setSearchInput] = useState(search);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const updateQueryParams = (updates: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === undefined || v === '') next.delete(k);
      else next.set(k, String(v));
    }
    router.replace(`${pathname}?${next.toString()}`);
  };

  const queryKey = ['events', 'volunteer', { page, search, sortBy, sortOrder }];

  const { data, isLoading } = useQuery({
    queryKey,
    enabled: Boolean(user),
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '6',
        sortBy,
        sortOrder,
        ...(search ? { search } : {}),
      });
      return apiFetch<{ data: EventItem[]; meta: PaginationMeta }>(`/events?${qs.toString()}`);
    },
  });

  const applyMutation = useMutation({
    mutationFn: (eventId: string) =>
      apiFetch('/applications', {
        method: 'POST',
        body: JSON.stringify({ eventId }),
      }),
    onMutate: async (eventId) => {
      setFeedback(null);
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<{ data: EventItem[]; meta: PaginationMeta }>(queryKey);
      if (prev) {
        queryClient.setQueryData(queryKey, {
          ...prev,
          data: prev.data.map((ev) =>
            ev.id === eventId ? { ...ev, my_application_status: 'pending' as const } : ev
          ),
        });
      }
      return { prev };
    },
    onError: (err, _eventId, context) => {
      if (context?.prev) {
        queryClient.setQueryData(queryKey, context.prev);
      }
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Could not submit application',
      });
    },
    onSuccess: () => {
      setFeedback({ type: 'success', msg: 'Application submitted successfully!' });
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const events = data?.data ?? [];
  const meta = data?.meta;

  return (
    <VolunteerShell>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">Available Events</h5>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateQueryParams({ search: searchInput.trim(), page: 1 });
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <Input
            aria-label="Search events or venue"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search events or venue..."
            className="w-[200px] py-1.5 text-[13px]"
          />
          <Select
            aria-label="Sort events"
            value={`${sortBy}:${sortOrder}`}
            onChange={(e) => {
              const [sb, so] = e.target.value.split(':');
              updateQueryParams({ sortBy: sb, sortOrder: so, page: 1 });
            }}
            className="w-[165px] py-1.5 text-[13px]"
          >
            <option value="event_date:asc">Date (Soonest)</option>
            <option value="event_date:desc">Date (Latest)</option>
            <option value="event_name:asc">Name (A-Z)</option>
          </Select>
          <Button type="submit" size="sm">
            Filter
          </Button>
        </form>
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
        <EventsSkeleton />
      ) : events.length === 0 ? (
        <EmptyState
          icon="bi-calendar-x"
          title="No events available at the moment"
          description="Try clearing your search filter or check back soon for upcoming events."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {events.map((event) => (
              <Card key={event.id} className="flex h-full flex-col justify-between p-0">
                <div className="p-5">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <h6 className="m-0 text-[15.5px] font-semibold text-[var(--tx)]">
                      {event.event_name}
                    </h6>
                    <Badge
                      variant={
                        deriveEventStatus(event.start_at, event.end_at, event.status) === 'ONGOING'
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
                  </div>
                  <p className="mb-1 text-[12.5px] text-[var(--mu)]">
                    <i className="bi bi-clock mr-1.5" />
                    {formatEventTimeRangePkt(event.start_at, event.end_at, event.event_date)}
                  </p>
                  <p className="mb-1 text-[13px] text-[var(--mu)]">
                    <i className="bi bi-geo-alt mr-1.5" />
                    {event.venue}
                  </p>
                  <p className="mb-3 text-[13px] text-[var(--mu)]">
                    <i className="bi bi-people mr-1.5" />
                    {event.required_volunteers} volunteers needed
                  </p>
                  <p className="m-0 line-clamp-3 text-[13.5px] text-[var(--mu)]">
                    {event.description}
                  </p>
                </div>

                <div className="border-t border-[var(--bd)] px-5 py-3.5">
                  {event.my_application_status ? (
                    <span className="inline-flex w-full items-center justify-center rounded-[8px] border border-[var(--ok-border)] bg-[var(--ok-tint)] px-3 py-1.5 text-[12.5px] font-semibold text-[var(--ok-text)] capitalize">
                      <i className="bi bi-check-circle mr-1.5" />
                      Applied ({event.my_application_status})
                    </span>
                  ) : (
                    <div className="flex gap-2">
                      <Link
                        href={`/volunteer/events/${event.id}`}
                        className="inline-flex items-center justify-center rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac-text)]"
                      >
                        View Details
                      </Link>
                      <Button
                        size="sm"
                        className="flex-1"
                        disabled={applyMutation.isPending}
                        onClick={() => applyMutation.mutate(event.id)}
                      >
                        <i className="bi bi-clipboard-plus" />
                        Apply Now
                      </Button>
                    </div>
                  )}
                </div>
              </Card>
            ))}
          </div>

          {meta && meta.totalPages > 1 && (
            <div className="mt-5 flex items-center justify-between text-[13px] text-[var(--mu)]">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} events)
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={meta.page <= 1}
                  onClick={() => updateQueryParams({ page: meta.page - 1 })}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => updateQueryParams({ page: meta.page + 1 })}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </VolunteerShell>
  );
}

export default function VolunteerEventsPage() {
  return (
    <Suspense
      fallback={
        <VolunteerShell>
          <EventsSkeleton />
        </VolunteerShell>
      }
    >
      <VolunteerEventsContent />
    </Suspense>
  );
}
