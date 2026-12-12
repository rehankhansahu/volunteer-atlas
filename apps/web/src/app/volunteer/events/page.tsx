'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import type { EventItem, PaginationMeta } from '@/lib/types';
import { formatDate } from '@/lib/utils';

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
        <h5 className="m-0 text-[19px] font-semibold text-[var(--text-primary)]">
          Available Events
        </h5>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            updateQueryParams({ search: searchInput.trim(), page: 1 });
          }}
          className="flex flex-wrap items-center gap-2"
        >
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search events or venue..."
            className="w-[200px] py-1.5 text-[13px]"
          />
          <Select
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
        <div
          className={`mb-4 rounded-[8px] border px-4 py-2.5 text-[13.5px] ${
            feedback.type === 'success'
              ? 'border-[#22c55e]/25 bg-[#22c55e]/10 text-[#22c55e]'
              : 'border-[#ef4444]/25 bg-[#ef4444]/10 text-[#ef4444]'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {isLoading ? (
        <EventsSkeleton />
      ) : events.length === 0 ? (
        <div className="rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-3.5 text-[14px] text-[var(--accent)]">
          No events available at the moment.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {events.map((event) => (
              <Card key={event.id} className="flex h-full flex-col justify-between">
                <div className="p-5">
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <h6 className="m-0 text-[15px] font-semibold text-[var(--text-primary)]">
                      {event.event_name}
                    </h6>
                    <Badge variant="primary">{formatDate(event.event_date)}</Badge>
                  </div>
                  <p className="mb-1 text-[13px] text-[var(--text-muted)]">
                    <i className="bi bi-geo-alt mr-1.5" />
                    {event.venue}
                  </p>
                  <p className="mb-3 text-[13px] text-[var(--text-muted)]">
                    <i className="bi bi-people mr-1.5" />
                    {event.required_volunteers} volunteers needed
                  </p>
                  <p className="m-0 line-clamp-3 text-[13.5px] text-[var(--text-sub)]">
                    {event.description}
                  </p>
                </div>

                <div className="border-t border-[var(--table-border)] px-4 py-3">
                  {event.my_application_status ? (
                    <span className="inline-flex w-full items-center justify-center rounded-[7px] bg-[#16a34a] px-3 py-1.5 text-[12.5px] font-semibold text-white capitalize opacity-90">
                      <i className="bi bi-check-circle mr-1.5" />
                      Applied ({event.my_application_status})
                    </span>
                  ) : (
                    <div className="flex gap-2">
                      <Link
                        href={`/volunteer/events/${event.id}`}
                        className="inline-flex items-center justify-center rounded-[7px] border border-[var(--table-border)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-sub)] no-underline hover:border-[var(--accent)] hover:text-[var(--accent)]"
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
            <div className="mt-5 flex items-center justify-between text-[13px] text-[var(--text-muted)]">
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
