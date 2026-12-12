'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth } from '@/components/providers';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import type { AuthUser } from '@/lib/types';

export default function VolunteerDashboardPage() {
  const { user } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard', 'volunteer'],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{
        data: {
          stats: {
            totalApplications: number;
            approvedApplications: number;
            pendingApplications: number;
            totalCertificates: number;
          };
          volunteer: AuthUser;
        };
      }>('/dashboard/volunteer');
      return res.data;
    },
  });

  const stats = data?.stats;
  const vol = data?.volunteer ?? user;

  return (
    <VolunteerShell>
      <h5 className="mb-1 text-[19px] font-semibold text-[var(--text-primary)]">
        Welcome, {vol?.name}!
      </h5>
      <p className="mb-6 text-[14px] text-[var(--text-muted)]">
        Here&apos;s your volunteer activity overview.
      </p>

      <div className="mb-6 grid grid-cols-2 gap-3.5 md:grid-cols-4">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <Card key={idx} className="p-4">
              <Skeleton className="mx-auto mb-2 h-8 w-14" />
              <Skeleton className="mx-auto h-3.5 w-24" />
            </Card>
          ))
        ) : (
          <>
            <Card className="p-4 text-center">
              <div className="text-[28px] font-extrabold text-[var(--accent)]">
                {stats?.totalApplications ?? 0}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-muted)]">Total Applications</div>
            </Card>
            <Card className="p-4 text-center">
              <div className="text-[28px] font-extrabold text-[#22c55e]">
                {stats?.approvedApplications ?? 0}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-muted)]">Approved</div>
            </Card>
            <Card className="p-4 text-center">
              <div className="text-[28px] font-extrabold text-[#eab308]">
                {stats?.pendingApplications ?? 0}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-muted)]">Pending</div>
            </Card>
            <Card className="p-4 text-center">
              <div className="text-[28px] font-extrabold text-[#0891b2]">
                {stats?.totalCertificates ?? 0}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-muted)]">Certificates</div>
            </Card>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardBody>
            <h6 className="mb-3.5 text-[15px] font-semibold text-[var(--text-primary)]">My Info</h6>
            <div className="overflow-hidden rounded-[8px] border border-[var(--table-border)]">
              {[
                { label: 'Name', value: vol?.name ?? '-' },
                { label: 'Email', value: vol?.email ?? '-' },
                { label: 'Phone', value: vol?.phone ?? '-' },
                { label: 'Department', value: vol?.department ?? '-' },
              ].map((row, idx, arr) => (
                <div
                  key={row.label}
                  className={`flex px-3.5 py-2.5 text-[13px] ${
                    idx < arr.length - 1 ? 'border-b border-[var(--table-border)]' : ''
                  }`}
                >
                  <span className="w-[38%] text-[var(--text-muted)]">{row.label}</span>
                  <span className="text-[var(--text-primary)]">{row.value}</span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h6 className="mb-3.5 text-[15px] font-semibold text-[var(--text-primary)]">
              Quick Links
            </h6>
            <div className="grid gap-2">
              <Link
                href="/volunteer/events"
                className="flex items-center rounded-[7px] border border-[var(--accent)]/50 px-3 py-2 text-[13px] font-medium text-[var(--accent)] no-underline transition-colors hover:bg-[var(--accent-light)]"
              >
                <i className="bi bi-calendar-event mr-2" />
                Browse Available Events
              </Link>
              <Link
                href="/volunteer/applications"
                className="flex items-center rounded-[7px] border border-[var(--border)] px-3 py-2 text-[13px] font-medium text-[var(--text-sub)] no-underline transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <i className="bi bi-clipboard mr-2" />
                View My Applications
              </Link>
              <Link
                href="/volunteer/certificates"
                className="flex items-center rounded-[7px] border border-[#16a34a]/50 px-3 py-2 text-[13px] font-medium text-[#22c55e] no-underline transition-colors hover:bg-[#16a34a]/10"
              >
                <i className="bi bi-award mr-2" />
                My Certificates
              </Link>
            </div>
          </CardBody>
        </Card>
      </div>
    </VolunteerShell>
  );
}
