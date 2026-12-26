'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { AlertBanner } from '@/components/clean-pro';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth, usePlatformStatus } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import { deriveEventStatus, eventsOverlap, formatEventTimeRangePkt } from '@/lib/event-time';
import type { EventItem } from '@/lib/types';

export function EventDetailClient({ eventId }: { eventId: string }) {
  const { user } = useAuth();
  const { isReadOnly } = usePlatformStatus();
  const queryClient = useQueryClient();
  const [inviteVerified, setInviteVerified] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  useEffect(() => {
    if (!user || typeof window === 'undefined') return;
    const token = new URLSearchParams(window.location.search).get('invite');
    if (!token) return;
    void apiFetch('/invitations/verify-token', {
      method: 'POST',
      body: JSON.stringify({ token, eventId }),
    })
      .then(() => {
        setInviteVerified(true);
        setInviteError(null);
      })
      .catch((err) => {
        setInviteError(
          err instanceof Error ? err.message : 'Invitation link is invalid or expired.'
        );
      });
  }, [user, eventId]);

  const { data: event, isLoading } = useQuery({
    queryKey: ['events', 'detail', eventId],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{ data: EventItem }>(`/events/${eventId}`);
      return res.data;
    },
  });

  const { data: allEvents = [] } = useQuery({
    queryKey: ['events', 'volunteer', 'overlap-check'],
    enabled: Boolean(user && event && !event.my_application_status),
    queryFn: async () => {
      const res = await apiFetch<{ data: EventItem[] }>('/events?page=1&limit=50');
      return res.data;
    },
  });

  const overlappingEvent =
    event && !event.my_application_status
      ? allEvents.find(
          (other) =>
            other.id !== event.id &&
            (other.my_application_status === 'approved' ||
              other.my_application_status === 'pending') &&
            eventsOverlap(event.start_at, event.end_at, other.start_at, other.end_at)
        )
      : undefined;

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
        <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">Event Details</h5>
        <Link
          href="/volunteer/events"
          className="inline-flex items-center rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac)]"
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
              <h4 className="m-0 text-[22px] font-bold text-[var(--tx)]">{event.event_name}</h4>
              <Badge
                variant={
                  deriveEventStatus(event.start_at, event.end_at, event.status) === 'ONGOING'
                    ? 'success'
                    : deriveEventStatus(event.start_at, event.end_at, event.status) === 'COMPLETED'
                      ? 'neutral'
                      : 'subtle'
                }
                className="px-3 py-1 text-[13px]"
              >
                {event.derived_status ??
                  deriveEventStatus(event.start_at, event.end_at, event.status)}
              </Badge>
            </div>

            <p className="mb-1.5 text-[14px] text-[var(--mu)]">
              <i className="bi bi-clock mr-2" />
              <strong className="text-[var(--tx)]">Schedule:</strong>{' '}
              {formatEventTimeRangePkt(event.start_at, event.end_at, event.event_date)}
            </p>
            <p className="mb-1.5 text-[14px] text-[var(--mu)]">
              <i className="bi bi-geo-alt mr-2" />
              <strong className="text-[var(--tx)]">Venue:</strong> {event.venue}
            </p>
            <p className="mb-5 text-[14px] text-[var(--mu)]">
              <i className="bi bi-people mr-2" />
              <strong className="text-[var(--tx)]">Volunteers Needed:</strong>{' '}
              {event.required_volunteers}
            </p>

            <h6 className="mb-2 text-[14px] font-semibold text-[var(--tx)]">Description</h6>
            <p className="whitespace-pre-line text-[14px] leading-[1.7] text-[var(--mu)]">
              {event.description}
            </p>

            <hr className="my-5 border-[var(--bd)]" />

            {inviteVerified && (
              <AlertBanner tone="success" icon="bi-envelope-heart" className="mb-4">
                You were invited to join this event as a past volunteer! Click &ldquo;Request to
                Join&rdquo; below to submit your application for admin review.
              </AlertBanner>
            )}
            {inviteError && (
              <AlertBanner tone="warning" icon="bi-exclamation-triangle" className="mb-4">
                {inviteError}
              </AlertBanner>
            )}

            {overlappingEvent && (
              <AlertBanner tone="warning" icon="bi-calendar-x" className="mb-4">
                Schedule overlap notice: This event overlaps with{' '}
                <strong>{overlappingEvent.event_name}</strong> (
                {formatEventTimeRangePkt(
                  overlappingEvent.start_at,
                  overlappingEvent.end_at,
                  overlappingEvent.event_date
                )}
                ). You can still apply if you prefer.
              </AlertBanner>
            )}

            {event.my_application_status ? (
              <AlertBanner tone="info" icon="bi-info-circle">
                <strong className="mr-2 text-[var(--tx)]">Your Application Status:</strong>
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
              </AlertBanner>
            ) : (
              <Button
                disabled={isReadOnly || applyMutation.isPending}
                onClick={() => applyMutation.mutate()}
              >
                <i className="bi bi-clipboard-plus" />
                {applyMutation.isPending
                  ? 'Submitting...'
                  : inviteVerified
                    ? 'Request to Join'
                    : 'Apply for This Event'}
              </Button>
            )}
          </CardBody>
        </Card>
      )}
    </VolunteerShell>
  );
}
