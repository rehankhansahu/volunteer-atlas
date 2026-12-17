'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { AlertBanner } from '@/components/clean-pro';
import { AdminShell } from '@/components/layouts/admin-shell';
import { usePlatformStatus } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';

interface EventVolunteersResponse {
  event: { id: string; event_name: string };
  volunteers: Array<{
    application_id: string;
    volunteer_id: string;
    volunteer_name: string;
    volunteer_email: string;
    volunteer_department: string | null;
    application_status: 'pending' | 'approved' | 'rejected';
  }>;
}

export default function AdminEventVolunteersPage() {
  const { id } = useParams<{ id: string }>();
  const { isReadOnly } = usePlatformStatus();
  const queryClient = useQueryClient();
  const [inviteMsg, setInviteMsg] = useState<string | null>(null);
  const [inviteErr, setInviteErr] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['events', id, 'volunteers'],
    queryFn: async () => {
      const res = await apiFetch<{ data: EventVolunteersResponse }>(`/events/${id}/volunteers`);
      return res.data;
    },
  });

  const { data: inviteStats } = useQuery({
    queryKey: ['invitations', 'event', id],
    queryFn: async () => {
      const res = await apiFetch<{
        data: {
          summary: {
            total: number;
            queued: number;
            sent: number;
            failed: number;
            opened: number;
            applied: number;
            unsubscribed: number;
          };
        };
      }>(`/invitations/events/${id}`);
      return res.data.summary;
    },
  });

  const sendInvitesMutation = useMutation({
    mutationFn: async () =>
      apiFetch<{
        data: { dispatchedCount: number; remainingQueuedCount: number; eligibleCount: number };
      }>(`/invitations/events/${id}/send`, { method: 'POST' }),
    onSuccess: async (res) => {
      setInviteErr(null);
      setInviteMsg(
        `Invitations processed: ${res.data.dispatchedCount} sent/queued to Kafka, ${res.data.remainingQueuedCount} remaining in queue.`
      );
      await queryClient.invalidateQueries({ queryKey: ['invitations', 'event', id] });
    },
    onError: (err) => {
      setInviteMsg(null);
      setInviteErr(err instanceof ApiError ? err.message : 'Unable to send invitations');
    },
  });

  const markCompletedMutation = useMutation({
    mutationFn: async () => apiFetch(`/events/${id}/complete`, { method: 'PATCH' }),
    onSuccess: () => {
      setInviteErr(null);
      setInviteMsg('Event marked as COMPLETED.');
    },
    onError: (err) => {
      setInviteMsg(null);
      setInviteErr(err instanceof ApiError ? err.message : 'Unable to mark completed');
    },
  });

  return (
    <AdminShell title="Event Volunteers">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">Registered Volunteers</h5>
          <small className="text-[var(--mu)]">{data?.event.event_name}</small>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            disabled={isReadOnly || sendInvitesMutation.isPending}
            onClick={() => sendInvitesMutation.mutate()}
          >
            <i className="bi bi-envelope-paper" aria-hidden="true" />
            {sendInvitesMutation.isPending ? 'Sending...' : 'Send invitations'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={isReadOnly || markCompletedMutation.isPending}
            onClick={() => markCompletedMutation.mutate()}
          >
            <i className="bi bi-check2-all" aria-hidden="true" />
            Mark Completed
          </Button>
          <Link
            href="/admin/events"
            className="inline-flex items-center rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac)]"
          >
            <i className="bi bi-arrow-left mr-1.5" />
            Back
          </Link>
        </div>
      </div>

      {inviteMsg && (
        <AlertBanner tone="success" icon="bi-check-circle" className="mb-4">
          {inviteMsg}
        </AlertBanner>
      )}
      {inviteErr && (
        <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-4">
          {inviteErr}
        </AlertBanner>
      )}

      {inviteStats && inviteStats.total > 0 && (
        <Card className="mb-4">
          <CardBody className="flex flex-wrap items-center gap-4 text-[12.5px]">
            <strong className="text-[var(--tx)]">Past-Volunteer Invitations:</strong>
            <Badge variant="neutral">Total: {inviteStats.total}</Badge>
            <Badge variant="success">Sent: {inviteStats.sent}</Badge>
            <Badge variant="warning">Queued: {inviteStats.queued}</Badge>
            <Badge variant="primary">Opened: {inviteStats.opened}</Badge>
            <Badge variant="success">Applied: {inviteStats.applied}</Badge>
            {inviteStats.failed > 0 && <Badge variant="danger">Failed: {inviteStats.failed}</Badge>}
          </CardBody>
        </Card>
      )}

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-32 w-full" />
        </Card>
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--bd)] bg-[var(--bg)] text-[12.5px] font-semibold text-[var(--mu)]">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Volunteer Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {!data || data.volunteers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-[13.5px] text-[var(--mu)]">
                      No volunteers have applied for this event yet.
                    </td>
                  </tr>
                ) : (
                  data.volunteers.map((v, idx) => (
                    <tr
                      key={v.application_id}
                      className="border-b border-[var(--bd)] text-[13.5px] last:border-b-0 hover:bg-[var(--ac-soft)]"
                    >
                      <td className="px-4 py-3 text-[var(--mu)]">{idx + 1}</td>
                      <td className="px-4 py-3 font-medium text-[var(--tx)]">{v.volunteer_name}</td>
                      <td className="px-4 py-3 text-[var(--mu)]">{v.volunteer_email}</td>
                      <td className="px-4 py-3 text-[var(--mu)]">
                        {v.volunteer_department ?? '-'}
                      </td>
                      <td className="px-4 py-3">
                        <Badge
                          variant={
                            v.application_status === 'approved'
                              ? 'success'
                              : v.application_status === 'rejected'
                                ? 'danger'
                                : 'warning'
                          }
                        >
                          {v.application_status}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AdminShell>
  );
}
