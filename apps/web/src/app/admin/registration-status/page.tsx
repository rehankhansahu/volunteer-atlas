'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AlertBanner } from '@/components/clean-pro';
import { PublicNav, SiteFooter } from '@/components/layouts/public-nav';
import { useAuth } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import { formatDate } from '@/lib/utils';

interface MyRegistrationStatus {
  id: string;
  org_name: string;
  org_type: string;
  city: string;
  country: string;
  official_email: string;
  phone: string;
  website: string | null;
  description: string;
  planned_event_types: string;
  first_planned_event: string;
  expected_volunteers: number;
  applicant_name: string;
  applicant_email: string;
  status: 'PENDING_EMAIL_VERIFICATION' | 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  decision_reason: string | null;
  submitted_at: string;
  purge_after: string | null;
}

export default function AdminRegistrationStatusPage() {
  const router = useRouter();
  const { user, tenant, isLoading: authLoading, logout } = useAuth();
  const [ackError, setAckError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/admin/login');
    } else if (!authLoading && tenant?.status === 'ACTIVE') {
      router.replace('/admin/dashboard');
    }
  }, [authLoading, user, tenant?.status, router]);

  const { data, isLoading } = useQuery({
    queryKey: ['org-registrations', 'my-status'],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{ data: MyRegistrationStatus }>('/org-registrations/my-status');
      return res.data;
    },
  });

  const acknowledgeMutation = useMutation({
    mutationFn: async () => apiFetch('/org-registrations/acknowledge', { method: 'POST' }),
    onSuccess: async () => {
      await logout();
      router.replace('/');
    },
    onError: (err) => {
      setAckError(err instanceof ApiError ? err.message : 'Unable to acknowledge notice');
    },
  });

  return (
    <div className="flex min-h-dvh flex-col text-[var(--tx)]">
      <PublicNav hideAdminLink />

      <main className="mx-auto flex w-full max-w-[820px] flex-1 flex-col justify-center px-4 py-8">
        {isLoading || !data ? (
          <Card spotlight={false}>
            <CardBody className="space-y-3">
              <Skeleton className="h-7 w-64" />
              <Skeleton className="h-24 w-full" />
            </CardBody>
          </Card>
        ) : (
          <Card spotlight={false}>
            <CardBody className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--bd)] pb-4">
                <div>
                  <h1 className="m-0 text-[22px] font-bold text-[var(--tx)]">{data.org_name}</h1>
                  <p className="mt-1 mb-0 text-[13px] text-[var(--mu)]">
                    Submitted on {formatDate(data.submitted_at)}
                  </p>
                </div>
                <Badge
                  variant={
                    data.status === 'REJECTED'
                      ? 'danger'
                      : data.status === 'APPROVED'
                        ? 'success'
                        : 'warning'
                  }
                >
                  {data.status === 'PENDING_REVIEW' ? 'Pending SuperAdmin Review' : data.status}
                </Badge>
              </div>

              {data.status === 'REJECTED' ? (
                <AlertBanner tone="danger" icon="bi-x-octagon">
                  <div className="font-semibold">Registration Request Rejected</div>
                  <p className="mt-1 mb-2 text-[13px]">
                    <strong>Reason:</strong> {data.decision_reason ?? 'Not specified'}
                  </p>
                  <p className="m-0 text-[12px] text-[var(--mu)]">
                    Clicking &ldquo;Understood&rdquo; will permanently purge this rejected
                    organization&apos;s data so you can register again if needed.
                  </p>
                </AlertBanner>
              ) : (
                <AlertBanner tone="warning" icon="bi-hourglass-split">
                  <div className="font-semibold">Aap ki request review mein hai</div>
                  <p className="mt-1 mb-0 text-[13px]">
                    Your organization registration is verified and awaiting SuperAdmin approval.
                    Full admin features remain locked until approval.
                  </p>
                </AlertBanner>
              )}

              {ackError && (
                <AlertBanner tone="danger" icon="bi-exclamation-triangle">
                  {ackError}
                </AlertBanner>
              )}

              <div className="grid grid-cols-1 gap-3 rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-4 text-[13px] sm:grid-cols-2">
                <div>
                  <span className="text-[var(--mu)]">Type:</span>{' '}
                  <strong className="text-[var(--tx)]">{data.org_type}</strong>
                </div>
                <div>
                  <span className="text-[var(--mu)]">Location:</span>{' '}
                  <strong className="text-[var(--tx)]">
                    {data.city}, {data.country}
                  </strong>
                </div>
                <div>
                  <span className="text-[var(--mu)]">Official Email:</span>{' '}
                  <strong className="text-[var(--tx)]">{data.official_email}</strong>
                </div>
                <div>
                  <span className="text-[var(--mu)]">Applicant:</span>{' '}
                  <strong className="text-[var(--tx)]">
                    {data.applicant_name} ({data.applicant_email})
                  </strong>
                </div>
                <div className="sm:col-span-2">
                  <span className="text-[var(--mu)]">Planned Events:</span>{' '}
                  <strong className="text-[var(--tx)]">
                    {data.planned_event_types} &mdash; First: {data.first_planned_event}
                  </strong>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                {data.status === 'REJECTED' ? (
                  <Button
                    disabled={acknowledgeMutation.isPending}
                    onClick={() => acknowledgeMutation.mutate()}
                  >
                    <i className="bi bi-check2-circle" aria-hidden="true" />
                    {acknowledgeMutation.isPending ? 'Purging...' : 'Understood'}
                  </Button>
                ) : (
                  <span />
                )}

                <Button
                  variant="outline"
                  onClick={async () => {
                    await logout();
                    router.replace('/admin/login');
                  }}
                >
                  <i className="bi bi-box-arrow-left" aria-hidden="true" />
                  Logout
                </Button>
              </div>
            </CardBody>
          </Card>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
