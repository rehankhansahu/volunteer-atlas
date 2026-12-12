'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch, callRpc } from '@/lib/api';
import type { EventItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export default function AdminCertificatesIndexPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [notice, setNotice] = useState<string | null>(null);

  const { data: events = [], isLoading } = useQuery({
    queryKey: ['events', 'admin', 'cert-index'],
    enabled: Boolean(user && user.role !== 'VOLUNTEER'),
    queryFn: async () => {
      const res = await apiFetch<{ data: EventItem[] }>('/events?limit=50');
      return res.data;
    },
  });

  const generateMutation = useMutation({
    mutationFn: (eventId: string) =>
      callRpc<{ count: number }>('generateEventCertificates', { eventId }),
    onSuccess: (res) => {
      setNotice(`Certificates generated for ${res.count} present volunteer(s).`);
      void queryClient.invalidateQueries({ queryKey: ['certificates'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  return (
    <AdminShell title="Certificate Generation">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h5 className="m-0 text-[19px] font-semibold text-[var(--text-primary)]">
          Generate Certificates
        </h5>
        <Link
          href="/admin/certificates/all"
          className="inline-flex items-center gap-1.5 rounded-[7px] bg-[#0891b2] px-3 py-1.5 text-[12.5px] font-medium text-white no-underline hover:bg-[#0e7490]"
        >
          <i className="bi bi-list-ul" />
          View All Certificates
        </Link>
      </div>

      <p className="mb-4 text-[13px] text-[var(--text-muted)]">
        Certificates are automatically generated via Kafka async pipeline for all volunteers marked{' '}
        <strong>Present</strong> in an event.
      </p>

      {notice && (
        <div className="mb-4 rounded-[8px] border border-[#22c55e]/25 bg-[#22c55e]/10 px-4 py-2.5 text-[13.5px] text-[#22c55e]">
          <i className="bi bi-check-circle mr-2" />
          {notice}
        </div>
      )}

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-36 w-full" />
        </Card>
      ) : events.length === 0 ? (
        <div className="rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-3.5 text-[14px] text-[var(--accent)]">
          No events found.
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--table-border)] bg-[var(--table-head)] text-[13px] font-semibold text-[var(--text-sub)]">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Event Name</th>
                  <th className="px-4 py-3">Event Date</th>
                  <th className="px-4 py-3">Venue</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {events.map((ev, i) => (
                  <tr
                    key={ev.id}
                    className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0 hover:bg-[var(--table-hover)]"
                  >
                    <td className="px-4 py-3 text-[var(--text-sub)]">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                      {ev.event_name}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">
                      {formatDate(ev.event_date)}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">{ev.venue}</td>
                    <td className="px-4 py-3">
                      <Button
                        variant="success"
                        size="sm"
                        disabled={generateMutation.isPending}
                        onClick={() => {
                          if (window.confirm('Generate certificates for all present volunteers?')) {
                            generateMutation.mutate(ev.id);
                          }
                        }}
                      >
                        <i className="bi bi-award" />
                        Generate Certificates
                      </Button>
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
