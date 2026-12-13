'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { AlertBanner } from '@/components/clean-pro';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';

interface CheckInSuccess {
  eventId: string;
  eventName: string;
  volunteerId: string;
  attendanceStatus: 'present';
  checkedInAt: string;
}

function extractToken(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) return '';
  try {
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
      const parsed = new URL(trimmed);
      return parsed.searchParams.get('token')?.trim() ?? trimmed;
    }
  } catch {
    // Fall back to raw token string
  }
  return trimmed;
}

function CheckInContent() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const urlToken = searchParams.get('token') ?? '';
  const [tokenInput, setTokenInput] = useState(urlToken);
  const [result, setResult] = useState<CheckInSuccess | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const autoSubmittedRef = useRef(false);

  const checkInMutation = useMutation({
    mutationFn: async (token: string) => {
      const res = await apiFetch<{ data: CheckInSuccess }>('/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({ token }),
      });
      return res.data;
    },
    onSuccess: (data) => {
      setErrorMsg(null);
      setResult(data);
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (err) => {
      setResult(null);
      setErrorMsg(err instanceof ApiError ? err.message : 'Unable to verify check-in QR code');
    },
  });

  useEffect(() => {
    if (urlToken) {
      setTokenInput(urlToken);
    }
  }, [urlToken]);

  useEffect(() => {
    if (user && urlToken && !autoSubmittedRef.current) {
      autoSubmittedRef.current = true;
      checkInMutation.mutate(extractToken(urlToken));
    }
  }, [user, urlToken, checkInMutation]);

  return (
    <VolunteerShell>
      <div className="mx-auto max-w-[680px]">
        <h5 className="mb-1 text-[20px] font-bold text-[var(--tx)]">Event QR Check-In</h5>
        <p className="mb-5 text-[14px] text-[var(--mu)]">
          Scan the event check-in QR code shown by your coordinator, or paste the check-in token/URL
          below to mark your attendance live as <strong>Present</strong>.
        </p>

        {result && (
          <Card className="mb-5 border-[var(--ok-border)]">
            <CardBody className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] border border-[var(--ok-border)] bg-[var(--ok-soft)] text-[22px] text-[var(--ok)]">
                <i className="bi bi-check-circle-fill" />
              </div>
              <div className="flex-1">
                <h6 className="mb-1 text-[16px] font-bold text-[var(--ok)]">
                  Attendance Confirmed!
                </h6>
                <p className="mb-2 text-[13.5px] text-[var(--tx)]">
                  You are checked in as <strong>Present</strong> for{' '}
                  <strong>{result.eventName}</strong>.
                </p>
                <div className="text-[12px] text-[var(--mu)]">
                  Recorded at {new Date(result.checkedInAt).toLocaleString()}
                </div>
                <div className="mt-3">
                  <Link
                    href="/volunteer/attendance"
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--ac)] no-underline hover:underline"
                  >
                    <i className="bi bi-check2-square" />
                    View My Attendance
                  </Link>
                </div>
              </div>
            </CardBody>
          </Card>
        )}

        {errorMsg && (
          <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-4">
            {errorMsg}
          </AlertBanner>
        )}

        <Card spotlight={false}>
          <CardBody>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const extracted = extractToken(tokenInput);
                if (!extracted) {
                  setErrorMsg('Please paste a check-in URL or token first.');
                  return;
                }
                checkInMutation.mutate(extracted);
              }}
              className="space-y-4"
            >
              <div>
                <label
                  htmlFor="checkin-token-input"
                  className="mb-1.5 block text-[13px] font-medium text-[var(--mu)]"
                >
                  Check-In Token or QR URL *
                </label>
                <Input
                  id="checkin-token-input"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Paste QR link or check-in token..."
                  className="font-mono text-[12.5px]"
                />
              </div>
              <Button type="submit" disabled={checkInMutation.isPending}>
                <i className="bi bi-qr-code-scan" />
                {checkInMutation.isPending ? 'Checking In...' : 'Confirm Check-In'}
              </Button>
            </form>
          </CardBody>
        </Card>
      </div>
    </VolunteerShell>
  );
}

export default function VolunteerCheckInPage() {
  return (
    <Suspense
      fallback={
        <VolunteerShell>
          <div className="mx-auto max-w-[680px]">
            <Skeleton className="h-48 w-full" />
          </div>
        </VolunteerShell>
      }
    >
      <CheckInContent />
    </Suspense>
  );
}
