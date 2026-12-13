'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { AnimatedCounter, ProgressBar } from '@/components/clean-pro';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth } from '@/components/providers';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';

export default function AdminDashboardPage() {
  const { user } = useAuth();

  const { data: stats, isLoading } = useQuery({
    queryKey: ['dashboard', 'admin'],
    enabled: Boolean(user && user.role !== 'VOLUNTEER'),
    queryFn: async () => {
      const res = await apiFetch<{
        data: {
          totalVolunteers: number;
          totalEvents: number;
          pendingApplications: number;
          totalCertificates: number;
        };
      }>('/dashboard/admin');
      return res.data;
    },
  });

  const vols = stats?.totalVolunteers ?? 0;
  const evs = stats?.totalEvents ?? 0;
  const pend = stats?.pendingApplications ?? 0;
  const certs = stats?.totalCertificates ?? 0;

  return (
    <AdminShell title="Dashboard">
      <h5 className="mb-4 text-[20px] font-bold text-[var(--tx)]">Dashboard Overview</h5>

      <div className="mb-6 grid grid-cols-2 gap-3.5 md:grid-cols-4">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="p-5">
              <Skeleton className="mb-2 h-8 w-16" />
              <Skeleton className="mb-3 h-3.5 w-28" />
              <Skeleton className="h-1.5 w-full" />
            </Card>
          ))
        ) : (
          <>
            <Card className="p-5">
              <div className="text-[12.5px] font-medium text-[var(--mu)]">Total Volunteers</div>
              <div className="mt-1 text-[28px] font-extrabold text-[var(--ac)]">
                <AnimatedCounter value={vols} />
              </div>
              <ProgressBar percent={vols > 0 ? 100 : 12} className="mt-2.5" />
            </Card>
            <Card className="p-5">
              <div className="text-[12.5px] font-medium text-[var(--mu)]">Total Events</div>
              <div className="mt-1 text-[28px] font-extrabold text-[var(--ok)]">
                <AnimatedCounter value={evs} />
              </div>
              <ProgressBar percent={evs > 0 ? Math.min(100, evs * 20) : 10} className="mt-2.5" />
            </Card>
            <Card className="p-5">
              <div className="text-[12.5px] font-medium text-[var(--mu)]">Pending Applications</div>
              <div className="mt-1 text-[28px] font-extrabold text-[var(--warn)]">
                <AnimatedCounter value={pend} />
              </div>
              <ProgressBar percent={pend > 0 ? Math.min(100, pend * 15) : 5} className="mt-2.5" />
            </Card>
            <Card className="p-5">
              <div className="text-[12.5px] font-medium text-[var(--mu)]">Certificates Issued</div>
              <div className="mt-1 text-[28px] font-extrabold text-[var(--info)]">
                <AnimatedCounter value={certs} />
              </div>
              <ProgressBar percent={certs > 0 ? 100 : 10} className="mt-2.5" />
            </Card>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card>
          <CardBody>
            <h6 className="mb-3 text-[15px] font-semibold text-[var(--tx)]">Quick Actions</h6>
            <div className="grid gap-2.5">
              <Link
                href="/admin/events/create"
                className="flex items-center rounded-[8px] border border-[var(--ac-border)] bg-[var(--ac-tint)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--ac-text)] no-underline transition-colors hover:border-[var(--ac)]"
              >
                <i className="bi bi-plus-circle mr-2" />
                Create New Event
              </Link>
              <Link
                href="/admin/applications"
                className="flex items-center rounded-[8px] border border-[var(--warn-border)] bg-[var(--warn-tint)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--warn-text)] no-underline transition-colors hover:border-[var(--warn)]"
              >
                <i className="bi bi-clipboard-check mr-2" />
                Review Applications
              </Link>
              <Link
                href="/admin/certificates"
                className="flex items-center rounded-[8px] border border-[var(--info-border)] bg-[var(--info-tint)] px-3.5 py-2.5 text-[13px] font-medium text-[var(--info-text)] no-underline transition-colors hover:border-[var(--info)]"
              >
                <i className="bi bi-award mr-2" />
                Generate Certificates
              </Link>
            </div>
          </CardBody>
        </Card>
      </div>
    </AdminShell>
  );
}
