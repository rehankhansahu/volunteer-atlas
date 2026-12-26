'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AlertBanner } from '@/components/clean-pro';
import { AdminShell } from '@/components/layouts/admin-shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import { pktInputToIso, utcToPktInputValue, validateEventWindowClient } from '@/lib/event-time';
import type { EventItem } from '@/lib/types';

const editEventSchema = z
  .object({
    eventName: z.string().trim().min(2).max(255),
    startAt: z.string().trim().min(10, 'Start date & time is required'),
    endAt: z.string().trim().min(10, 'End date & time is required'),
    venue: z.string().trim().min(2).max(255),
    description: z.string().trim().min(10),
    requiredVolunteers: z.number().int().min(1),
  })
  .superRefine((vals, ctx) => {
    const err = validateEventWindowClient(vals.startAt, vals.endAt, false);
    if (err) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endAt'],
        message: err,
      });
    }
  });

type EditEventValues = z.infer<typeof editEventSchema>;

export default function AdminEditEventPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const { data: event, isLoading } = useQuery({
    queryKey: ['events', 'detail', id],
    queryFn: async () => {
      const res = await apiFetch<{ data: EventItem }>(`/events/${id}`);
      return res.data;
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<EditEventValues>({
    resolver: zodResolver(editEventSchema),
  });

  useEffect(() => {
    if (event) {
      reset({
        eventName: event.event_name,
        startAt: utcToPktInputValue(event.start_at, event.event_date, '09:00'),
        endAt: utcToPktInputValue(event.end_at, event.event_date, '17:00'),
        venue: event.venue,
        description: event.description,
        requiredVolunteers: event.required_volunteers,
      });
    }
  }, [event, reset]);

  const onSubmit = async (values: EditEventValues) => {
    setServerError(null);
    const startIso = pktInputToIso(values.startAt);
    const endIso = pktInputToIso(values.endAt);
    if (!startIso || !endIso) {
      setServerError('Please enter valid Pakistan time (PKT) start and end values.');
      return;
    }
    try {
      await apiFetch(`/events/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          eventName: values.eventName,
          eventDate: values.startAt.slice(0, 10),
          startAt: startIso,
          endAt: endIso,
          venue: values.venue,
          description: values.description,
          requiredVolunteers: values.requiredVolunteers,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      router.push('/admin/events');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Failed to update event');
    }
  };

  return (
    <AdminShell title="Edit Event">
      <div className="mb-4 flex items-center justify-between">
        <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">Edit Event</h5>
        <Link
          href="/admin/events"
          className="inline-flex items-center rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac-text)]"
        >
          <i className="bi bi-arrow-left mr-1.5" />
          Back
        </Link>
      </div>

      <Card spotlight={false}>
        <CardBody className="p-6">
          {isLoading ? (
            <Skeleton className="h-64 w-full" />
          ) : (
            <>
              {serverError && (
                <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-4">
                  {serverError}
                </AlertBanner>
              )}
              <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <div>
                  <label
                    htmlFor="edit-event-name"
                    className="mb-1.5 block text-[13px] font-semibold text-[var(--mu)]"
                  >
                    Event Name
                  </label>
                  <Input id="edit-event-name" {...register('eventName')} />
                  {errors.eventName && (
                    <p className="mt-1 text-[12px] text-[var(--err-text)]">
                      {errors.eventName.message}
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div>
                    <label
                      htmlFor="edit-event-start"
                      className="mb-1.5 block text-[13px] font-semibold text-[var(--mu)]"
                    >
                      Start Date &amp; Time (PKT)
                    </label>
                    <Input id="edit-event-start" type="datetime-local" {...register('startAt')} />
                    {errors.startAt && (
                      <p className="mt-1 text-[12px] text-[var(--err-text)]">
                        {errors.startAt.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label
                      htmlFor="edit-event-end"
                      className="mb-1.5 block text-[13px] font-semibold text-[var(--mu)]"
                    >
                      End Date &amp; Time (PKT)
                    </label>
                    <Input id="edit-event-end" type="datetime-local" {...register('endAt')} />
                    {errors.endAt && (
                      <p className="mt-1 text-[12px] text-[var(--err-text)]">
                        {errors.endAt.message}
                      </p>
                    )}
                  </div>
                </div>
                <div>
                  <label
                    htmlFor="edit-event-venue"
                    className="mb-1.5 block text-[13px] font-semibold text-[var(--mu)]"
                  >
                    Venue
                  </label>
                  <Input id="edit-event-venue" {...register('venue')} />
                </div>
                <div>
                  <label
                    htmlFor="edit-event-description"
                    className="mb-1.5 block text-[13px] font-semibold text-[var(--mu)]"
                  >
                    Description
                  </label>
                  <Textarea id="edit-event-description" rows={6} {...register('description')} />
                </div>
                <div>
                  <label
                    htmlFor="edit-event-volunteers"
                    className="mb-1.5 block text-[13px] font-semibold text-[var(--mu)]"
                  >
                    Required Volunteers
                  </label>
                  <Input
                    id="edit-event-volunteers"
                    type="number"
                    min={1}
                    {...register('requiredVolunteers', { valueAsNumber: true })}
                  />
                </div>
                <Button type="submit" disabled={isSubmitting}>
                  <i className="bi bi-check-circle" />
                  {isSubmitting ? 'Updating...' : 'Update Event'}
                </Button>
              </form>
            </>
          )}
        </CardBody>
      </Card>
    </AdminShell>
  );
}
