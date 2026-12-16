'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AlertBanner } from '@/components/clean-pro';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth, usePlatformStatus } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/utils';

interface AutomationSettings {
  webhookUrl: string | null;
  enabled: boolean;
  applicationApproved: boolean;
  applicationRejected: boolean;
  eventReminder: boolean;
  hasSigningSecret: boolean;
  signingSecretPrefix: string | null;
  updatedAt: string | null;
}

interface AutomationDelivery {
  id: string;
  event_type: string;
  status: 'pending' | 'success' | 'failed';
  attempts: number;
  last_error: string | null;
  response_code: number | null;
  created_at: string;
}

const automationFormSchema = z.object({
  webhookUrl: z
    .string()
    .trim()
    .refine(
      (val) => val.length === 0 || val.startsWith('https://'),
      'Webhook URL must start with https://'
    ),
  enabled: z.boolean(),
  applicationApproved: z.boolean(),
  applicationRejected: z.boolean(),
  eventReminder: z.boolean(),
});

type AutomationFormValues = z.infer<typeof automationFormSchema>;

export default function AdminAutomationPage() {
  const { user } = useAuth();
  const { isReadOnly } = usePlatformStatus();
  const queryClient = useQueryClient();
  const [revealedSecret, setRevealedSecret] = useState<string | null>(null);
  const [copiedSecret, setCopiedSecret] = useState(false);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['automation', 'settings'],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{
        data: { settings: AutomationSettings; deliveries: AutomationDelivery[] };
      }>('/automation/settings');
      return res.data;
    },
  });

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<AutomationFormValues>({
    resolver: zodResolver(automationFormSchema),
    defaultValues: {
      webhookUrl: '',
      enabled: false,
      applicationApproved: true,
      applicationRejected: true,
      eventReminder: true,
    },
  });

  useEffect(() => {
    if (!data?.settings) return;
    reset({
      webhookUrl: data.settings.webhookUrl ?? '',
      enabled: data.settings.enabled,
      applicationApproved: data.settings.applicationApproved,
      applicationRejected: data.settings.applicationRejected,
      eventReminder: data.settings.eventReminder,
    });
  }, [data?.settings, reset]);

  const saveMutation = useMutation({
    mutationFn: async (values: AutomationFormValues) =>
      apiFetch<{ data: { settings: AutomationSettings; signingSecret: string | null } }>(
        '/automation/settings',
        {
          method: 'PUT',
          body: JSON.stringify({
            webhookUrl: values.webhookUrl.trim() || null,
            enabled: values.enabled,
            applicationApproved: values.applicationApproved,
            applicationRejected: values.applicationRejected,
            eventReminder: values.eventReminder,
          }),
        }
      ),
    onSuccess: async (res) => {
      setBannerError(null);
      setBannerSuccess('Automation settings saved successfully.');
      if (res.data.signingSecret) {
        setRevealedSecret(res.data.signingSecret);
      }
      await queryClient.invalidateQueries({ queryKey: ['automation', 'settings'] });
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(err instanceof ApiError ? err.message : 'Unable to save automation settings');
    },
  });

  const regenerateMutation = useMutation({
    mutationFn: async () =>
      apiFetch<{ data: { signingSecret: string; signingSecretPrefix: string } }>(
        '/automation/settings/regenerate-secret',
        { method: 'POST' }
      ),
    onSuccess: async (res) => {
      setBannerError(null);
      setRevealedSecret(res.data.signingSecret);
      setCopiedSecret(false);
      setBannerSuccess('New signing secret generated. Copy it now — it will not be shown again.');
      await queryClient.invalidateQueries({ queryKey: ['automation', 'settings'] });
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(err instanceof ApiError ? err.message : 'Unable to regenerate secret');
    },
  });

  const testMutation = useMutation({
    mutationFn: async () =>
      apiFetch<{
        data: {
          deliveryId: string;
          status: 'success' | 'failed';
          attempts: number;
          responseCode: number | null;
          lastError: string | null;
        };
      }>('/automation/settings/test', { method: 'POST' }),
    onSuccess: async (res) => {
      if (res.data.status === 'success') {
        setBannerError(null);
        setBannerSuccess(`Test webhook delivered (HTTP ${res.data.responseCode ?? 200}).`);
      } else {
        setBannerSuccess(null);
        setBannerError(
          `Test webhook failed (${res.data.lastError ?? 'Unknown error'}). Check your webhook URL.`
        );
      }
      await queryClient.invalidateQueries({ queryKey: ['automation', 'settings'] });
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(err instanceof ApiError ? err.message : 'Unable to send test webhook');
    },
  });

  const copySecret = async () => {
    if (!revealedSecret || typeof navigator === 'undefined') return;
    await navigator.clipboard.writeText(revealedSecret);
    setCopiedSecret(true);
  };

  const settings = data?.settings;
  const deliveries = data?.deliveries ?? [];

  return (
    <AdminShell title="Automation & Webhooks">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">
            Telegram &amp; Activepieces Automation
          </h5>
          <small className="text-[var(--mu)]">
            Configure your organization&apos;s signed webhook endpoint for application updates and
            reminders.
          </small>
        </div>
        {settings && (
          <Badge variant={settings.enabled ? 'success' : 'neutral'}>
            {settings.enabled ? 'Automation Enabled' : 'Automation Disabled'}
          </Badge>
        )}
      </div>

      {bannerSuccess && (
        <AlertBanner tone="success" icon="bi-check-circle" className="mb-4">
          {bannerSuccess}
        </AlertBanner>
      )}
      {bannerError && (
        <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-4">
          {bannerError}
        </AlertBanner>
      )}

      {revealedSecret && (
        <AlertBanner tone="warning" icon="bi-key" className="mb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="font-semibold">One-Time Signing Secret (copy now):</div>
              <code className="block text-[12.5px] break-all">{revealedSecret}</code>
            </div>
            <Button size="sm" variant="outline" onClick={copySecret}>
              <i className={`bi ${copiedSecret ? 'bi-check2' : 'bi-clipboard'}`} />
              {copiedSecret ? 'Copied' : 'Copy Secret'}
            </Button>
          </div>
        </AlertBanner>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <Card spotlight={false} className="lg:col-span-6">
          <CardBody className="space-y-4">
            <h6 className="m-0 text-[15px] font-semibold text-[var(--tx)]">Webhook Settings</h6>
            {isLoading ? (
              <div className="space-y-3">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-24 w-full" />
              </div>
            ) : (
              <form
                onSubmit={handleSubmit((values) => saveMutation.mutate(values))}
                className="space-y-4"
              >
                <div className="space-y-1.5">
                  <label
                    htmlFor="webhookUrl"
                    className="block text-[13px] font-medium text-[var(--tx)]"
                  >
                    Activepieces Webhook URL (HTTPS only)
                  </label>
                  <Input
                    id="webhookUrl"
                    type="url"
                    placeholder="https://cloud.activepieces.com/api/v1/webhooks/..."
                    {...register('webhookUrl')}
                  />
                  {errors.webhookUrl && (
                    <p className="m-0 text-[12px] text-[var(--err-text)]">
                      {errors.webhookUrl.message}
                    </p>
                  )}
                </div>

                <div className="space-y-2.5 border-t border-[var(--bd)] pt-3">
                  <label className="flex cursor-pointer items-center gap-2.5 text-[13.5px] font-medium text-[var(--tx)]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-[var(--bd)] accent-[var(--ac)]"
                      {...register('enabled')}
                    />
                    <span>Enable automation webhook deliveries</span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-[var(--mu)]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-[var(--bd)] accent-[var(--ac)]"
                      {...register('applicationApproved')}
                    />
                    <span>Notify when application is approved</span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-[var(--mu)]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-[var(--bd)] accent-[var(--ac)]"
                      {...register('applicationRejected')}
                    />
                    <span>Notify when application is rejected</span>
                  </label>

                  <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-[var(--mu)]">
                    <input
                      type="checkbox"
                      className="h-4 w-4 rounded border-[var(--bd)] accent-[var(--ac)]"
                      {...register('eventReminder')}
                    />
                    <span>Include in 24-hour event reminder feed</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--bd)] pt-3">
                  <Button
                    type="submit"
                    disabled={isReadOnly || isSubmitting || saveMutation.isPending}
                  >
                    <i className="bi bi-save" aria-hidden="true" />
                    {saveMutation.isPending ? 'Saving...' : 'Save Settings'}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isReadOnly || testMutation.isPending || !settings?.webhookUrl}
                    onClick={() => testMutation.mutate()}
                  >
                    <i className="bi bi-send" aria-hidden="true" />
                    {testMutation.isPending ? 'Sending...' : 'Send Test Message'}
                  </Button>
                </div>
              </form>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bd)] pt-3">
              <div className="text-[12.5px] text-[var(--mu)]">
                Signing Secret:{' '}
                <code className="text-[var(--tx)]">
                  {settings?.hasSigningSecret
                    ? `${settings.signingSecretPrefix ?? 'vas_'}********`
                    : 'Not generated yet'}
                </code>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isReadOnly || regenerateMutation.isPending}
                onClick={() => regenerateMutation.mutate()}
              >
                <i className="bi bi-arrow-repeat" aria-hidden="true" />
                Regenerate Secret
              </Button>
            </div>
          </CardBody>
        </Card>

        <Card className="lg:col-span-6">
          <CardBody className="space-y-3">
            <h6 className="m-0 text-[15px] font-semibold text-[var(--tx)]">
              Recent Webhook Deliveries
            </h6>
            {isLoading ? (
              <Skeleton className="h-40 w-full" />
            ) : deliveries.length === 0 ? (
              <p className="m-0 py-6 text-center text-[13px] text-[var(--mu)]">
                No webhook deliveries recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="border-b border-[var(--bd)] text-[11.5px] tracking-[0.04em] text-[var(--mu)] uppercase">
                      <th className="py-2 pr-3">Event</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Attempts</th>
                      <th className="py-2">Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {deliveries.map((item) => (
                      <tr key={item.id} className="border-b border-[var(--bd)]/60">
                        <td className="py-2.5 pr-3 font-medium text-[var(--tx)]">
                          {item.event_type}
                        </td>
                        <td className="py-2.5 pr-3">
                          <Badge
                            variant={
                              item.status === 'success'
                                ? 'success'
                                : item.status === 'failed'
                                  ? 'danger'
                                  : 'warning'
                            }
                          >
                            {item.status}
                            {item.response_code ? ` (${item.response_code})` : ''}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3 text-[var(--mu)]">{item.attempts}</td>
                        <td className="py-2.5 text-[var(--mu)]">{formatDate(item.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardBody>
        </Card>
      </div>
    </AdminShell>
  );
}
