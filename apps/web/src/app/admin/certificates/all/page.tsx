'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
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
        <h5 className="m-0 text-[19px] font-semibold text-[var(--text-primary)]">
          All Issued Certificates
        </h5>
        <Link
          href="/admin/certificates"
          className="inline-flex items-center rounded-[7px] border border-[var(--border)] px-3 py-1.5 text-[12.5px] text-[var(--text-sub)] no-underline"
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
        <div className="rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-3.5 text-[14px] text-[var(--accent)]">
          No certificates have been issued yet.
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--table-border)] bg-[var(--table-head)] text-[13px] font-semibold text-[var(--text-sub)]">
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
                    className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0 hover:bg-[var(--table-hover)]"
                  >
                    <td className="px-4 py-3 text-[var(--text-sub)]">{i + 1}</td>
                    <td className="px-4 py-3 font-mono text-[12.5px] text-[var(--accent)]">
                      {cert.certificate_code}
                    </td>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">
                      {cert.volunteer_name}
                    </td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">{cert.event_name}</td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">
                      {formatDate(cert.issue_date)}
                    </td>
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
                          className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border)] px-2.5 py-1 text-[12px] text-[var(--text-sub)] no-underline transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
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
