'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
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

  return (
    <AdminShell title="Dashboard">
      <h5 className="mb-4 text-[19px] font-semibold text-[var(--text-primary)]">
        Dashboard Overview
      </h5>

      <div className="mb-6 grid grid-cols-2 gap-3.5 md:grid-cols-4">
        {isLoading ? (
          Array.from({ length: 4 }).map((_, i) => (
            <Card key={i} className="p-4">
              <Skeleton className="mx-auto mb-2 h-8 w-14" />
              <Skeleton className="mx-auto h-3.5 w-28" />
            </Card>
          ))
        ) : (
          <>
            <Card className="p-4 text-center">
              <div className="text-[28px] font-extrabold text-[var(--accent)]">
                {stats?.totalVolunteers ?? 0}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-muted)]">Total Volunteers</div>
            </Card>
            <Card className="p-4 text-center">
              <div className="text-[28px] font-extrabold text-[#22c55e]">
                {stats?.totalEvents ?? 0}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-muted)]">Total Events</div>
            </Card>
            <Card className="p-4 text-center">
              <div className="text-[28px] font-extrabold text-[#eab308]">
                {stats?.pendingApplications ?? 0}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-muted)]">Pending Applications</div>
            </Card>
            <Card className="p-4 text-center">
              <div className="text-[28px] font-extrabold text-[#0891b2]">
                {stats?.totalCertificates ?? 0}
              </div>
              <div className="mt-1 text-[12px] text-[var(--text-muted)]">Certificates Issued</div>
            </Card>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3">
        <Card>
          <CardBody>
            <h6 className="mb-3 text-[15px] font-semibold text-[var(--text-primary)]">
              Quick Actions
            </h6>
            <div className="grid gap-2">
              <Link
                href="/admin/events/create"
                className="flex items-center rounded-[7px] border border-[var(--accent)]/50 px-3 py-2 text-[13px] font-medium text-[var(--accent)] no-underline transition-colors hover:bg-[var(--accent-light)]"
              >
                <i className="bi bi-plus-circle mr-2" />
                Create New Event
              </Link>
              <Link
                href="/admin/applications"
                className="flex items-center rounded-[7px] border border-[#d97706]/50 px-3 py-2 text-[13px] font-medium text-[#eab308] no-underline transition-colors hover:bg-[#d97706]/10"
              >
                <i className="bi bi-clipboard-check mr-2" />
                Review Applications
              </Link>
              <Link
                href="/admin/certificates"
                className="flex items-center rounded-[7px] border border-[#0891b2]/50 px-3 py-2 text-[13px] font-medium text-[#0891b2] no-underline transition-colors hover:bg-[#0891b2]/10"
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
