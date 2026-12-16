'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { AnimatedCounter, ProgressBar } from '@/components/clean-pro';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth } from '@/components/providers';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { TelegramConnectCard } from '@/components/volunteer/telegram-connect-card';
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
  const totalApps = stats?.totalApplications ?? 0;
  const approvedPct =
    totalApps > 0 ? Math.round(((stats?.approvedApplications ?? 0) / totalApps) * 100) : 0;
  const certPct =
    (stats?.approvedApplications ?? 0) > 0
      ? Math.round(((stats?.totalCertificates ?? 0) / (stats?.approvedApplications ?? 1)) * 100)
      : 0;

  return (
    <VolunteerShell>
      <h5 className="mb-1 text-[20px] font-bold text-[var(--tx)]">Welcome, {vol?.name}!</h5>
      <p className="mb-6 text-[14px] text-[var(--mu)]">
        Here&apos;s your volunteer activity overview.
      </p>

      <div className="mb-6 grid grid-cols-2 gap-3.5 md:grid-cols-4">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, idx) => (
            <Card key={idx} className="p-5">
              <Skeleton className="mb-2 h-8 w-16" />
              <Skeleton className="mb-3 h-3.5 w-28" />
              <Skeleton className="h-1.5 w-full" />
            </Card>
          ))
        ) : (
          <>
            <Card className="p-5">
              <div className="text-[12.5px] font-medium text-[var(--mu)]">Total Applications</div>
              <div className="mt-1 text-[28px] font-extrabold text-[var(--ac)]">
                <AnimatedCounter value={totalApps} />
              </div>
              <ProgressBar percent={totalApps > 0 ? 100 : 12} className="mt-2.5" />
            </Card>
            <Card className="p-5">
              <div className="text-[12.5px] font-medium text-[var(--mu)]">Approved</div>
              <div className="mt-1 text-[28px] font-extrabold text-[var(--ok)]">
                <AnimatedCounter value={stats?.approvedApplications ?? 0} />
              </div>
              <ProgressBar percent={approvedPct} className="mt-2.5" />
            </Card>
            <Card className="p-5">
              <div className="text-[12.5px] font-medium text-[var(--mu)]">Pending</div>
              <div className="mt-1 text-[28px] font-extrabold text-[var(--warn)]">
                <AnimatedCounter value={stats?.pendingApplications ?? 0} />
              </div>
              <ProgressBar
                percent={
                  totalApps > 0
                    ? Math.round(((stats?.pendingApplications ?? 0) / totalApps) * 100)
                    : 0
                }
                className="mt-2.5"
              />
            </Card>
            <Card className="p-5">
              <div className="text-[12.5px] font-medium text-[var(--mu)]">Certificates</div>
              <div className="mt-1 text-[28px] font-extrabold text-[var(--info)]">
                <AnimatedCounter value={stats?.totalCertificates ?? 0} />
              </div>
              <ProgressBar percent={certPct} className="mt-2.5" />
            </Card>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card>
          <CardBody>
            <h6 className="mb-3.5 text-[15px] font-semibold text-[var(--tx)]">My Info</h6>
            <div className="overflow-hidden rounded-[10px] border border-[var(--bd)] bg-[var(--bg)]">
              {[
                { label: 'Name', value: vol?.name ?? '-' },
                { label: 'Email', value: vol?.email ?? '-' },
                { label: 'Phone', value: vol?.phone ?? '-' },
                { label: 'Department', value: vol?.department ?? '-' },
              ].map((row, idx, arr) => (
                <div
                  key={row.label}
                  className={`flex px-3.5 py-2.5 text-[13px] ${
                    idx < arr.length - 1 ? 'border-b border-[var(--bd)]' : ''
                  }`}
                >
                  <span className="w-[38%] text-[var(--mu)]">{row.label}</span>
                  <span className="font-medium text-[var(--tx)]">{row.value}</span>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <h6 className="mb-3.5 text-[15px] font-semibold text-[var(--tx)]">Quick Links</h6>
            <div className="grid gap-2.5">
              <Link
                href="/volunteer/events"
                className="flex items-center rounded-[8px] border border-[var(--ac-border)] bg-[var(--ac-tint)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--ac-text)] no-underline transition-colors hover:border-[var(--ac)]"
              >
                <i className="bi bi-calendar-event mr-2" />
                Browse Available Events
              </Link>
              <Link
                href="/volunteer/applications"
                className="flex items-center rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--tx)] no-underline transition-colors hover:border-[var(--ac)] hover:text-[var(--ac)]"
              >
                <i className="bi bi-clipboard mr-2" />
                View My Applications
              </Link>
              <Link
                href="/volunteer/check-in"
                className="flex items-center rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--tx)] no-underline transition-colors hover:border-[var(--ac)] hover:text-[var(--ac)]"
              >
                <i className="bi bi-qr-code-scan mr-2 text-[var(--ac)]" />
                Event QR Check-In
              </Link>
              <Link
                href="/volunteer/certificates"
                className="flex items-center rounded-[8px] border border-[var(--ok-border)] bg-[var(--ok-tint)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--ok-text)] no-underline transition-colors hover:border-[var(--ok)]"
              >
                <i className="bi bi-award mr-2" />
                My Certificates
              </Link>
            </div>
          </CardBody>
        </Card>
      </div>

      <TelegramConnectCard />
    </VolunteerShell>
  );
}
