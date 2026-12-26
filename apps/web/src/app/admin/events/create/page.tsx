'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AlertBanner } from '@/components/clean-pro';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth, usePlatformStatus } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { ApiError, apiFetch } from '@/lib/api';
import { pktInputToIso, validateEventWindowClient } from '@/lib/event-time';

const createEventSchema = z
  .object({
    eventName: z.string().trim().min(2, 'Event name is required').max(255),
    startAt: z.string().trim().min(10, 'Start date & time is required'),
    endAt: z.string().trim().min(10, 'End date & time is required'),
    venue: z.string().trim().min(2, 'Venue is required').max(255),
    description: z.string().trim().min(10, 'Description must be at least 10 characters'),
    requiredVolunteers: z.number().int().min(1, 'At least 1 volunteer required'),
    invitePastVolunteers: z.boolean().optional(),
  })
  .superRefine((vals, ctx) => {
    const err = validateEventWindowClient(vals.startAt, vals.endAt, true);
    if (err) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['endAt'],
        message: err,
      });
    }
  });

type CreateEventValues = z.infer<typeof createEventSchema>;

export default function AdminCreateEventPage() {
  const router = useRouter();
  const { user } = useAuth();
  const { isReadOnly } = usePlatformStatus();
  const queryClient = useQueryClient();
  const [aiLoading, setAiLoading] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const { data: invitePreview } = useQuery({
    queryKey: ['invitations', 'preview'],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{
        data: {
          eligibleCount: number;
          immediateEstimate: number;
          queuedEstimate: number;
          dailyUsed: number;
          dailyCap: number;
        };
      }>('/invitations/preview');
      return res.data;
    },
  });

  const {
    register,
    handleSubmit,
    getValues,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<CreateEventValues>({
    resolver: zodResolver(createEventSchema),
    defaultValues: { invitePastVolunteers: true },
  });
  const inviteEnabled = watch('invitePastVolunteers');

  const handleGenerateAi = async () => {
    const eventName = getValues('eventName')?.trim();
    if (!eventName) {
      setServerError('Please enter an Event Name first so Gemini AI can write a description.');
      return;
    }
    setServerError(null);
    setAiLoading(true);
    try {
      const res = await apiFetch<{ data: { description: string } }>(
        '/events/generate-description',
        {
          method: 'POST',
          body: JSON.stringify({ eventName }),
        }
      );
      setValue('description', res.data.description, { shouldValidate: true });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Failed to generate AI description');
    } finally {
      setAiLoading(false);
    }
  };

  const onSubmit = async (values: CreateEventValues) => {
    setServerError(null);
    const startIso = pktInputToIso(values.startAt);
    const endIso = pktInputToIso(values.endAt);
    if (!startIso || !endIso) {
      setServerError('Please enter valid Pakistan time (PKT) start and end values.');
      return;
    }
    const eventDate = values.startAt.slice(0, 10);
    try {
      await apiFetch('/events', {
        method: 'POST',
        body: JSON.stringify({
          eventName: values.eventName,
          eventDate,
          startAt: startIso,
          endAt: endIso,
          venue: values.venue,
          description: values.description,
          requiredVolunteers: values.requiredVolunteers,
          invitePastVolunteers: values.invitePastVolunteers,
        }),
      });
      await queryClient.invalidateQueries({ queryKey: ['events'] });
      await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      router.push('/admin/events');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Could not create event');
    }
  };

  return (
    <AdminShell title="Create Event">
      <div className="mb-4 flex items-center justify-between">
        <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">Create New Event</h5>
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
          {serverError && (
            <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-4">
              {serverError}
            </AlertBanner>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <div>
              <label
                htmlFor="create-event-name"
                className="mb-1.5 block text-[13px] font-semibold text-[var(--mu)]"
              >
                Event Name <span className="text-[var(--err-text)]">*</span>
              </label>
              <Input
                id="create-event-name"
                placeholder="e.g. Clean Green Plantation Drive"
                {...register('eventName')}
              />
              {errors.eventName && (
                <p className="mt-1 text-[12px] text-[var(--err-text)]">
                  {errors.eventName.message}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <label
                  htmlFor="create-event-start"
                  className="mb-1.5 block text-[13px] font-semibold text-[var(--mu)]"
                >
                  Start Date &amp; Time (PKT) <span className="text-[var(--err-text)]">*</span>
                </label>
                <Input id="create-event-start" type="datetime-local" {...register('startAt')} />
                {errors.startAt && (
                  <p className="mt-1 text-[12px] text-[var(--err-text)]">
                    {errors.startAt.message}
                  </p>
                )}
              </div>
              <div>
                <label
                  htmlFor="create-event-end"
                  className="mb-1.5 block text-[13px] font-semibold text-[var(--mu)]"
                >
                  End Date &amp; Time (PKT) <span className="text-[var(--err-text)]">*</span>
                </label>
                <Input id="create-event-end" type="datetime-local" {...register('endAt')} />
                {errors.endAt && (
                  <p className="mt-1 text-[12px] text-[var(--err-text)]">{errors.endAt.message}</p>
                )}
              </div>
            </div>
            <p className="mt-[-8px] text-[12px] text-[var(--mu)]">
              Times are entered in Pakistan time (Asia/Karachi, PKT). QR check-in opens 30 minutes
              before start and closes at end time.
            </p>

            <div>
              <label
                htmlFor="create-event-venue"
                className="mb-1.5 block text-[13px] font-semibold text-[var(--mu)]"
              >
                Venue <span className="text-[var(--err-text)]">*</span>
              </label>
              <Input
                id="create-event-venue"
                placeholder="e.g. Main Auditorium / City Park"
                {...register('venue')}
              />
              {errors.venue && (
                <p className="mt-1 text-[12px] text-[var(--err-text)]">{errors.venue.message}</p>
              )}
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between gap-2">
                <label
                  htmlFor="create-event-description"
                  className="text-[13px] font-semibold text-[var(--mu)]"
                >
                  Description <span className="text-[var(--err-text)]">*</span>
                </label>
                <Button
                  type="button"
                  variant="outlinePrimary"
                  size="sm"
                  disabled={aiLoading}
                  onClick={() => void handleGenerateAi()}
                >
                  {aiLoading ? 'Writing Description...' : 'Generate with Gemini AI'}
                </Button>
              </div>
              <Textarea
                id="create-event-description"
                rows={8}
                placeholder="Enter event details or write title above and click the AI button..."
                {...register('description')}
              />
              {errors.description && (
                <p className="mt-1 text-[12px] text-[var(--err-text)]">
                  {errors.description.message}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="create-event-volunteers"
                className="mb-1.5 block text-[13px] font-semibold text-[var(--mu)]"
              >
                Required Volunteers <span className="text-[var(--err-text)]">*</span>
              </label>
              <Input
                id="create-event-volunteers"
                type="number"
                min={1}
                {...register('requiredVolunteers', { valueAsNumber: true })}
              />
              {errors.requiredVolunteers && (
                <p className="mt-1 text-[12px] text-[var(--err)]">
                  {errors.requiredVolunteers.message}
                </p>
              )}
            </div>

            <div className="rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-3.5">
              <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] font-semibold text-[var(--tx)]">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-[var(--bd)] accent-[var(--ac)]"
                  {...register('invitePastVolunteers')}
                />
                <span>Invite past volunteers</span>
              </label>
              <p className="mt-1 mb-0 text-[12.5px] text-[var(--mu)]">
                {inviteEnabled
                  ? `${invitePreview?.eligibleCount ?? 0} purane volunteers ko invitation jaye gi (${invitePreview?.immediateEstimate ?? 0} immediate, ${invitePreview?.queuedEstimate ?? 0} queued; daily quota ${invitePreview?.dailyUsed ?? 0}/${invitePreview?.dailyCap ?? 250}).`
                  : 'Past volunteer email invitations are disabled for this event.'}
              </p>
            </div>

            <Button type="submit" disabled={isReadOnly || isSubmitting}>
              <i className="bi bi-check-circle" />
              {isSubmitting ? 'Creating...' : 'Create Event'}
            </Button>
          </form>
        </CardBody>
      </Card>
    </AdminShell>
  );
}
