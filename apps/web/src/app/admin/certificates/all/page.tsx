'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { EmptyState } from '@/components/clean-pro';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch, downloadProtectedFile } from '@/lib/api';
import type { CertificateItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export default function AdminAllCertificatesPage() {
  const { user } = useAuth();

  const { data: certs = [], isLoading } = useQuery({
    queryKey: ['certificates', 'admin', 'all'],
    enabled: Boolean(user && user.role !== 'VOLUNTEER'),
    queryFn: async () => {
      const res = await apiFetch<{ data: CertificateItem[] }>('/certificates?limit=50');
      return res.data;
    },
  });

  return (
    <AdminShell title="All Certificates">
      <div className="mb-4 flex items-center justify-between">
        <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">All Issued Certificates</h5>
        <Link
          href="/admin/certificates"
          className="inline-flex items-center rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac)]"
        >
          <i className="bi bi-arrow-left mr-1.5" />
          Back
        </Link>
      </div>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-36 w-full" />
        </Card>
      ) : certs.length === 0 ? (
        <EmptyState
          icon="bi-award"
          title="No certificates issued yet"
          description="Generate certificates for present volunteers from an event first."
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--bd)] bg-[var(--bg)] text-[12.5px] font-semibold text-[var(--mu)]">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Certificate No</th>
                  <th className="px-4 py-3">Volunteer</th>
                  <th className="px-4 py-3">Event</th>
                  <th className="px-4 py-3">Issue Date</th>
                  <th className="px-4 py-3">PDF</th>
                </tr>
              </thead>
              <tbody>
                {certs.map((cert, i) => (
                  <tr
                    key={cert.id}
                    className="border-b border-[var(--bd)] text-[13.5px] last:border-b-0 hover:bg-[var(--ac-soft)]"
                  >
                    <td className="px-4 py-3 text-[var(--mu)]">{i + 1}</td>
                    <td className="px-4 py-3 font-mono text-[12.5px] font-semibold text-[var(--ac)]">
                      {cert.certificate_code}
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--tx)]">
                      {cert.volunteer_name}
                    </td>
                    <td className="px-4 py-3 text-[var(--mu)]">{cert.event_name}</td>
                    <td className="px-4 py-3 text-[var(--mu)]">{formatDate(cert.issue_date)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            void downloadProtectedFile(
                              `/certificates/${cert.id}/download`,
                              `${cert.certificate_code}.pdf`
                            )
                          }
                        >
                          <i className="bi bi-download" />
                          Download
                        </Button>
                        <Link
                          href={`/verify/${encodeURIComponent(cert.certificate_code)}`}
                          className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--tx)] no-underline transition-colors hover:border-[var(--ac)] hover:text-[var(--ac)]"
                        >
                          <i className="bi bi-patch-check" />
                          Verify
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AdminShell>
  );
}
