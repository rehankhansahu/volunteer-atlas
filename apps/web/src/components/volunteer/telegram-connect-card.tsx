'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AlertBanner } from '@/components/clean-pro';
import { useAuth, usePlatformStatus } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/utils';

interface TelegramStatusResponse {
  connected: boolean;
  linkedAt: string | null;
  botConfigured: boolean;
  botUsername: string | null;
}

export function TelegramConnectCard() {
  const { user } = useAuth();
  const { isReadOnly } = usePlatformStatus();
  const queryClient = useQueryClient();
  const [deepLink, setDeepLink] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['telegram', 'status'],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{ data: TelegramStatusResponse }>('/telegram/status');
      return res.data;
    },
  });

  const connectMutation = useMutation({
    mutationFn: async () =>
      apiFetch<{
        data: { deepLink: string; expiresAt: string; botConfigured: boolean };
      }>('/telegram/connect', { method: 'POST' }),
    onSuccess: (res) => {
      setErrorMsg(null);
      setDeepLink(res.data.deepLink);
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to generate Telegram link');
    },
  });

  const { data: invitePref } = useQuery({
    queryKey: ['invitations', 'preferences'],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{ data: { invitationsOptOut: boolean } }>(
        '/invitations/preferences'
      );
      return res.data;
    },
  });

  const optOutMutation = useMutation({
    mutationFn: async (invitationsOptOut: boolean) =>
      apiFetch<{ data: { invitationsOptOut: boolean } }>('/invitations/preferences', {
        method: 'PATCH',
        body: JSON.stringify({ invitationsOptOut }),
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['invitations', 'preferences'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to update email preferences');
    },
  });

  const disconnectMutation = useMutation({
    mutationFn: async () => apiFetch('/telegram/disconnect', { method: 'DELETE' }),
    onSuccess: async () => {
      setErrorMsg(null);
      setDeepLink(null);
      await queryClient.invalidateQueries({ queryKey: ['telegram', 'status'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to disconnect Telegram');
    },
  });

  return (
    <Card spotlight={false} className="mt-5">
      <CardBody className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <i className="bi bi-telegram text-[18px] text-[var(--ac)]" aria-hidden="true" />
            <h6 className="m-0 text-[15px] font-semibold text-[var(--tx)]">
              Telegram Notifications
            </h6>
          </div>
          {isLoading ? (
            <Skeleton className="h-5 w-24" />
          ) : (
            <Badge variant={data?.connected ? 'success' : 'neutral'}>
              {data?.connected ? 'Connected' : 'Not Connected'}
            </Badge>
          )}
        </div>

        <p className="m-0 text-[13px] text-[var(--mu)]">
          Receive instant Telegram alerts when your event applications are approved or rejected,
          plus 24-hour event reminders.
        </p>

        {errorMsg && (
          <AlertBanner tone="danger" icon="bi-exclamation-triangle">
            {errorMsg}
          </AlertBanner>
        )}

        {data?.connected ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[var(--ok-border)] bg-[var(--ok-tint)] px-3.5 py-2.5">
            <span className="text-[13px] font-medium text-[var(--ok-text)]">
              <i className="bi bi-check-circle-fill mr-1.5" aria-hidden="true" />
              Connected
              {data.linkedAt ? ` on ${formatDate(data.linkedAt)}` : ''}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={isReadOnly || disconnectMutation.isPending}
              onClick={() => disconnectMutation.mutate()}
            >
              <i className="bi bi-x-circle" aria-hidden="true" />
              Disconnect Telegram
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                disabled={isReadOnly || connectMutation.isPending}
                onClick={() => connectMutation.mutate()}
              >
                <i className="bi bi-telegram" aria-hidden="true" />
                {connectMutation.isPending ? 'Generating link...' : 'Connect Telegram'}
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={isFetching}
                onClick={() => queryClient.invalidateQueries({ queryKey: ['telegram', 'status'] })}
              >
                <i className="bi bi-arrow-clockwise" aria-hidden="true" />
                Refresh Status
              </Button>
            </div>

            {deepLink && (
              <div className="rounded-[8px] border border-[var(--ac-border)] bg-[var(--ac-tint)] p-3 text-[13px]">
                <p className="m-0 mb-2 font-medium text-[var(--tx)]">
                  Step 2: Open Telegram and press <strong>Start</strong> in the bot chat, then click
                  Refresh Status above.
                </p>
                <a
                  href={deepLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-semibold text-[var(--ac-text)] underline break-all"
                >
                  <i className="bi bi-box-arrow-up-right" aria-hidden="true" />
                  <span>{deepLink}</span>
                </a>
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--bd)] pt-3">
          <div>
            <div className="text-[13px] font-medium text-[var(--tx)]">Event Invitation Emails</div>
            <div className="text-[12px] text-[var(--mu)]">
              Receive email invitations when your organization launches new events.
            </div>
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-[var(--tx)]">
            <input
              type="checkbox"
              disabled={isReadOnly || optOutMutation.isPending}
              checked={!invitePref?.invitationsOptOut}
              onChange={(e) => optOutMutation.mutate(!e.target.checked)}
              className="h-4 w-4 rounded border-[var(--bd)] accent-[var(--ac)]"
            />
            <span>{invitePref?.invitationsOptOut ? 'Opted Out' : 'Subscribed'}</span>
          </label>
        </div>
      </CardBody>
    </Card>
  );
}
