'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import type { EventItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export function EventDetailClient({ eventId }: { eventId: string }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: event, isLoading } = useQuery({
    queryKey: ['events', 'detail', eventId],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{ data: EventItem }>(`/events/${eventId}`);
      return res.data;
    },
  });

  const applyMutation = useMutation({
    mutationFn: () =>
      apiFetch('/applications', {
        method: 'POST',
        body: JSON.stringify({ eventId }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['applications'] });
    },
  });

  return (
    <VolunteerShell>
      <div className="mb-4 flex items-center justify-between">
        <h5 className="m-0 text-[19px] font-semibold text-[var(--text-primary)]">Event Details</h5>
        <Link
          href="/volunteer/events"
          className="inline-flex items-center rounded-[7px] border border-[var(--table-border)] px-3 py-1.5 text-[12.5px] text-[var(--text-sub)] no-underline hover:border-[var(--accent)]"
        >
          <i className="bi bi-arrow-left mr-1.5" />
          Back
        </Link>
      </div>

      {isLoading || !event ? (
        <Card className="p-6">
          <Skeleton className="mb-3 h-7 w-1/2" />
          <Skeleton className="mb-2 h-4 w-1/3" />
          <Skeleton className="h-24 w-full" />
        </Card>
      ) : (
        <Card>
          <CardBody className="p-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <h4 className="m-0 text-[22px] font-bold text-[var(--text-primary)]">
                {event.event_name}
              </h4>
              <Badge variant="primary" className="px-3 py-1 text-[13px]">
                {formatDate(event.event_date)}
              </Badge>
            </div>

            <p className="mb-1.5 text-[14px] text-[var(--text-sub)]">
              <i className="bi bi-geo-alt mr-2 text-[var(--text-muted)]" />
              <strong>Venue:</strong> {event.venue}
            </p>
            <p className="mb-5 text-[14px] text-[var(--text-sub)]">
              <i className="bi bi-people mr-2 text-[var(--text-muted)]" />
              <strong>Volunteers Needed:</strong> {event.required_volunteers}
            </p>

            <h6 className="mb-2 text-[14px] font-semibold text-[var(--text-primary)]">
              Description
            </h6>
            <p className="whitespace-pre-line text-[14px] leading-[1.7] text-[var(--text-sub)]">
              {event.description}
            </p>

            <hr className="my-5 border-[var(--table-border)]" />

            {event.my_application_status ? (
              <div className="rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-3 text-[14px] text-[var(--text-sub)]">
                <strong className="mr-2 text-[var(--text-primary)]">
                  Your Application Status:
                </strong>
                <Badge
                  variant={
                    event.my_application_status === 'approved'
                      ? 'success'
                      : event.my_application_status === 'rejected'
                        ? 'danger'
                        : 'warning'
                  }
                >
                  {event.my_application_status.toUpperCase()}
                </Badge>
              </div>
            ) : (
              <Button disabled={applyMutation.isPending} onClick={() => applyMutation.mutate()}>
                <i className="bi bi-clipboard-plus" />
                {applyMutation.isPending ? 'Submitting...' : 'Apply for This Event'}
              </Button>
            )}
          </CardBody>
        </Card>
      )}
    </VolunteerShell>
  );
}
