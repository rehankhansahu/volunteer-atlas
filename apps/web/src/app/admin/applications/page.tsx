'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch, callRpc } from '@/lib/api';
import type { ApplicationItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

function AdminApplicationsContent() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const statusFilter = searchParams.get('status') ?? '';

  const queryKey = ['applications', 'admin', { statusFilter }];

  const { data: apps = [], isLoading } = useQuery({
    queryKey,
    enabled: Boolean(user && user.role !== 'VOLUNTEER'),
    queryFn: async () => {
      const qs = new URLSearchParams({
        limit: '50',
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      const res = await apiFetch<{ data: ApplicationItem[] }>(`/applications?${qs.toString()}`);
      return res.data;
    },
  });

  const reviewMutation = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: 'approved' | 'rejected' }) => {
      if (action === 'approved') {
        return callRpc('approveApplication', { applicationId: id });
      }
      return apiFetch(`/applications/${id}/reject`, { method: 'PATCH' });
    },
    onMutate: async ({ id, action }) => {
      await queryClient.cancelQueries({ queryKey });
      const prev = queryClient.getQueryData<ApplicationItem[]>(queryKey);
      if (prev) {
        queryClient.setQueryData(
          queryKey,
          prev.map((a) => (a.id === id ? { ...a, status: action } : a))
        );
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(queryKey, ctx.prev);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  return (
    <AdminShell title="Event Applications">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h5 className="m-0 text-[19px] font-semibold text-[var(--text-primary)]">
          All Event Applications
        </h5>
        <Select
          value={statusFilter}
          onChange={(e) => {
            const next = new URLSearchParams(searchParams.toString());
            if (e.target.value) next.set('status', e.target.value);
            else next.delete('status');
            router.replace(`${pathname}?${next.toString()}`);
          }}
          className="w-[170px] py-1.5 text-[13px]"
        >
          <option value="">All Statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
        </Select>
      </div>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-36 w-full" />
        </Card>
      ) : apps.length === 0 ? (
        <div className="rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-3.5 text-[14px] text-[var(--accent)]">
          No applications found.
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--table-border)] bg-[var(--table-head)] text-[13px] font-semibold text-[var(--text-sub)]">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Volunteer</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Applied On</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {apps.map((app, i) => (
                  <tr
                    key={app.id}
                    className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0 hover:bg-[var(--table-hover)]"
                  >
                    <td className="px-4 py-3 text-[var(--text-sub)]">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                      {app.volunteer_name}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">{app.event_name}</td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">
                      {formatDate(app.created_at)}
                    </td>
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
                    <td className="px-4 py-3">
                      {app.status === 'pending' ? (
                        <div className="flex gap-1.5">
                          <Button
                            variant="success"
                            size="sm"
                            onClick={() =>
                              reviewMutation.mutate({ id: app.id, action: 'approved' })
                            }
                          >
                            <i className="bi bi-check-lg" />
                            Approve
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={() =>
                              reviewMutation.mutate({ id: app.id, action: 'rejected' })
                            }
                          >
                            <i className="bi bi-x-lg" />
                            Reject
                          </Button>
                        </div>
                      ) : (
                        <span className="text-[12px] text-[var(--text-muted)]">No action</span>
                      )}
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

export default function AdminApplicationsPage() {
  return (
    <Suspense
      fallback={
        <AdminShell title="Event Applications">
          <Skeleton className="h-36 w-full" />
        </AdminShell>
      }
    >
      <AdminApplicationsContent />
    </Suspense>
  );
}
