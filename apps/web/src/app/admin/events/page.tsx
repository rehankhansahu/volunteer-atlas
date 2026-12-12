'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import type { EventItem, PaginationMeta } from '@/lib/types';
import { formatDate } from '@/lib/utils';

function AdminEventsContent() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const page = Number(searchParams.get('page') ?? '1') || 1;
  const search = searchParams.get('search') ?? '';
  const [searchInput, setSearchInput] = useState(search);

  const updateParams = (updates: Record<string, string | number | undefined>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === undefined || v === '') next.delete(k);
      else next.set(k, String(v));
    }
    router.replace(`${pathname}?${next.toString()}`);
  };

  const { data, isLoading } = useQuery({
    queryKey: ['events', 'admin', { page, search }],
    enabled: Boolean(user && user.role !== 'VOLUNTEER'),
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '10',
        ...(search ? { search } : {}),
      });
      return apiFetch<{ data: EventItem[]; meta: PaginationMeta }>(`/events?${qs.toString()}`);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/events/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const events = data?.data ?? [];
  const meta = data?.meta;

  return (
    <AdminShell title="Manage Events">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h5 className="m-0 text-[19px] font-semibold text-[var(--text-primary)]">All Events</h5>
        <div className="flex flex-wrap items-center gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateParams({ search: searchInput.trim(), page: 1 });
            }}
            className="flex gap-2"
          >
            <Input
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
            className="inline-flex items-center gap-1.5 rounded-[7px] bg-[var(--accent)] px-3 py-1.5 text-[12.5px] font-medium text-white no-underline hover:bg-[var(--accent-hover)]"
          >
            <i className="bi bi-plus-circle" />
            Create Event
          </Link>
        </div>
      </div>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-40 w-full" />
        </Card>
      ) : events.length === 0 ? (
        <div className="rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-3.5 text-[14px] text-[var(--accent)]">
          No events found.{' '}
          <Link href="/admin/events/create" className="font-semibold text-[var(--accent)]">
            Create one now.
          </Link>
        </div>
      ) : (
        <>
          <Card className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--table-border)] bg-[var(--table-head)] text-[13px] font-semibold text-[var(--text-sub)]">
                    <th className="px-4 py-3">#</th>
                    <th className="px-4 py-3">Event Name</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Venue</th>
                    <th className="px-4 py-3">Required</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {events.map((event, idx) => (
                    <tr
                      key={event.id}
                      className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0 hover:bg-[var(--table-hover)]"
                    >
                      <td className="px-4 py-3 text-[var(--text-sub)]">{idx + 1}</td>
                      <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                        {event.event_name}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-sub)]">
                        {formatDate(event.event_date)}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-sub)]">{event.venue}</td>
                      <td className="px-4 py-3 text-[var(--text-sub)]">
                        {event.required_volunteers}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-1.5">
                          <Link
                            href={`/admin/events/${event.id}/volunteers`}
                            title="Volunteers"
                            className="inline-flex rounded-[6px] bg-[#0891b2] px-2.5 py-1 text-[12px] text-white no-underline hover:bg-[#0e7490]"
                          >
                            <i className="bi bi-people" />
                          </Link>
                          <Link
                            href={`/admin/events/${event.id}/edit`}
                            title="Edit"
                            className="inline-flex rounded-[6px] bg-[#d97706] px-2.5 py-1 text-[12px] text-white no-underline hover:bg-[#b45309]"
                          >
                            <i className="bi bi-pencil" />
                          </Link>
                          <Button
                            variant="danger"
                            size="sm"
                            className="px-2.5 py-1"
                            title="Delete"
                            onClick={() => {
                              if (window.confirm('Delete this event?')) {
                                deleteMutation.mutate(event.id);
                              }
                            }}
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
            <div className="mt-4 flex items-center justify-between text-[13px] text-[var(--text-muted)]">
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
