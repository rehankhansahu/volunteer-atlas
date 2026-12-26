'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import type { NotificationItem, PaginationMeta } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export default function VolunteerNotificationsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['notifications', 'page', page],
    queryFn: async () =>
      apiFetch<{ data: NotificationItem[]; unreadCount: number; meta: PaginationMeta }>(
        `/notifications?page=${page}&limit=20`
      ),
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: string) =>
      apiFetch(`/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const markAllMutation = useMutation({
    mutationFn: async () => apiFetch('/notifications/read-all', { method: 'POST' }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['notifications'] });
    },
  });

  const items = data?.data ?? [];
  const unreadCount = data?.unreadCount ?? 0;
  const meta = data?.meta;

  return (
    <VolunteerShell>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">Notifications</h5>
          <small className="text-[var(--mu)]">
            {unreadCount > 0 ? `${unreadCount} unread update(s)` : 'All caught up'}
          </small>
        </div>
        <Button
          variant="outline"
          size="sm"
          disabled={unreadCount === 0 || markAllMutation.isPending}
          onClick={() => markAllMutation.mutate()}
        >
          <i className="bi bi-check2-all" aria-hidden="true" />
          Mark all as read
        </Button>
      </div>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-44 w-full" />
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <CardBody className="py-10 text-center text-[var(--mu)]">
            No notifications yet. Live updates for applications, roles, progress, and certificates
            will appear here.
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const isRead = Boolean(item.read_at);
            return (
              <Card key={item.id} className={isRead ? '' : 'border-[var(--ac-border)]'}>
                <CardBody className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[14.5px] font-semibold text-[var(--tx)]">
                        {item.title}
                      </span>
                      {!isRead && <Badge variant="subtle">Unread</Badge>}
                    </div>
                    <p className="m-0 text-[13.5px] text-[var(--mu)]">{item.body}</p>
                    <div className="text-[12px] text-[var(--mu)]">
                      {formatDate(item.created_at)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {item.link && (
                      <Link
                        href={item.link}
                        className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac)]"
                      >
                        Open
                      </Link>
                    )}
                    {!isRead && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={markReadMutation.isPending}
                        onClick={() => markReadMutation.mutate(item.id)}
                      >
                        Mark read
                      </Button>
                    )}
                  </div>
                </CardBody>
              </Card>
            );
          })}

          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-end gap-2 pt-2">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-[12.5px] text-[var(--mu)]">
                Page {page} of {meta.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= meta.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
    </VolunteerShell>
  );
}
