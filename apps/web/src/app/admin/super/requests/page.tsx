'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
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

interface OrgRequestItem {
  id: string;
  tenant_id: string;
  tenant_slug?: string;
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
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  decision_reason: string | null;
  submitted_at: string;
  email_verified_at: string | null;
  purge_after: string | null;
}

type StatusTab = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';

export default function SuperAdminOrgRequestsPage() {
  const { user } = useAuth();
  const { isReadOnly } = usePlatformStatus();
  const queryClient = useQueryClient();
  const [statusTab, setStatusTab] = useState<StatusTab>('PENDING_REVIEW');
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const { data, isLoading } = useQuery({
    queryKey: ['org-registrations', statusTab],
    enabled: Boolean(isSuperAdmin),
    queryFn: async () => {
      const res = await apiFetch<{
        data: { requests: OrgRequestItem[]; pendingCount: number };
      }>(`/org-registrations?status=${statusTab}`);
      return res.data;
    },
  });

  const approveMutation = useMutation({
    mutationFn: async (id: string) =>
      apiFetch(`/org-registrations/${id}/approve`, { method: 'POST' }),
    onSuccess: async () => {
      setBannerError(null);
      setBannerSuccess('Organization approved and activated.');
      await queryClient.invalidateQueries({ queryKey: ['org-registrations'] });
      await queryClient.invalidateQueries({ queryKey: ['tenants'] });
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(err instanceof ApiError ? err.message : 'Unable to approve request');
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
      apiFetch(`/org-registrations/${id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    onSuccess: async () => {
      setBannerError(null);
      setBannerSuccess('Organization request rejected and scheduled for purge.');
      setRejectingId(null);
      setRejectReason('');
      await queryClient.invalidateQueries({ queryKey: ['org-registrations'] });
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(err instanceof ApiError ? err.message : 'Unable to reject request');
    },
  });

  if (user && !isSuperAdmin) {
    return (
      <AdminShell title="Organization Requests">
        <AlertBanner tone="danger" icon="bi-shield-exclamation">
          403 Forbidden: Platform SuperAdmin access is required.
        </AlertBanner>
      </AdminShell>
    );
  }

  const requests = data?.requests ?? [];

  return (
    <AdminShell title="Organization Requests">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">
            Organization Registration Requests
          </h5>
          <small className="text-[var(--mu)]">
            Review email-verified organization onboarding requests. Live updates via Socket.IO.
          </small>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['PENDING_REVIEW', 'Pending'],
              ['APPROVED', 'Approved'],
              ['REJECTED', 'Rejected'],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              size="sm"
              variant={statusTab === key ? 'primary' : 'outline'}
              onClick={() => setStatusTab(key)}
            >
              {label}
              {key === 'PENDING_REVIEW' && typeof data?.pendingCount === 'number'
                ? ` (${data.pendingCount})`
                : ''}
            </Button>
          ))}
        </div>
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

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : requests.length === 0 ? (
        <Card>
          <CardBody className="py-10 text-center text-[13.5px] text-[var(--mu)]">
            No organization registration requests in this status.
          </CardBody>
        </Card>
      ) : (
        <div className="space-y-4">
          {requests.map((req) => (
            <Card key={req.id} spotlight={false}>
              <CardBody className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h6 className="m-0 text-[16px] font-bold text-[var(--tx)]">{req.org_name}</h6>
                      <Badge variant="neutral">{req.org_type}</Badge>
                      <Badge
                        variant={
                          req.status === 'APPROVED'
                            ? 'success'
                            : req.status === 'REJECTED'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {req.status === 'PENDING_REVIEW' ? 'Pending Review' : req.status}
                      </Badge>
                    </div>
                    <div className="mt-1 text-[12.5px] text-[var(--mu)]">
                      {req.city}, {req.country} &middot; Official: {req.official_email} &middot;
                      Applicant: {req.applicant_name} ({req.applicant_email})
                    </div>
                  </div>
                  <div className="text-[12px] text-[var(--mu)]">
                    Submitted {formatDate(req.submitted_at)}
                  </div>
                </div>

                <p className="m-0 text-[13px] text-[var(--tx)]">{req.description}</p>

                <div className="grid grid-cols-1 gap-2 rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] p-3 text-[12.5px] sm:grid-cols-3">
                  <div>
                    <span className="text-[var(--mu)]">Planned Events:</span>{' '}
                    <strong>{req.planned_event_types}</strong>
                  </div>
                  <div>
                    <span className="text-[var(--mu)]">First Event:</span>{' '}
                    <strong>{req.first_planned_event}</strong>
                  </div>
                  <div>
                    <span className="text-[var(--mu)]">Expected Volunteers:</span>{' '}
                    <strong>{req.expected_volunteers}</strong>
                  </div>
                </div>

                {req.decision_reason && (
                  <AlertBanner tone="danger" icon="bi-info-circle">
                    Rejection Reason: {req.decision_reason}
                  </AlertBanner>
                )}

                {req.status === 'PENDING_REVIEW' && (
                  <div className="space-y-2 border-t border-[var(--bd)] pt-3">
                    {rejectingId === req.id ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <Input
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Enter mandatory rejection reason (min 5 chars)..."
                          className="min-w-[260px] flex-1"
                        />
                        <Button
                          variant="danger"
                          size="sm"
                          disabled={
                            isReadOnly || rejectMutation.isPending || rejectReason.trim().length < 5
                          }
                          onClick={() =>
                            rejectMutation.mutate({ id: req.id, reason: rejectReason })
                          }
                        >
                          Confirm Reject
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            setRejectingId(null);
                            setRejectReason('');
                          }}
                        >
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          disabled={isReadOnly || approveMutation.isPending}
                          onClick={() => approveMutation.mutate(req.id)}
                        >
                          <i className="bi bi-check-lg" aria-hidden="true" />
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={isReadOnly}
                          onClick={() => setRejectingId(req.id)}
                        >
                          <i className="bi bi-x-lg" aria-hidden="true" />
                          Reject
                        </Button>
                      </div>
                    )}
                  </div>
                )}
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </AdminShell>
  );
}
