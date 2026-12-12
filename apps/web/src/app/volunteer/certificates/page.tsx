'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { VolunteerShell } from '@/components/layouts/volunteer-shell';
import { useAuth } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch, downloadProtectedFile } from '@/lib/api';
import type { CertificateItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export default function VolunteerCertificatesPage() {
  const { user } = useAuth();

  const { data: certs = [], isLoading } = useQuery({
    queryKey: ['certificates', 'mine'],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{ data: CertificateItem[] }>('/certificates?limit=50');
      return res.data;
    },
  });

  return (
    <VolunteerShell>
      <h5 className="mb-4 text-[19px] font-semibold text-[var(--text-primary)]">My Certificates</h5>

      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <Card className="p-5">
            <Skeleton className="h-24 w-full" />
          </Card>
        </div>
      ) : certs.length === 0 ? (
        <div className="rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-3.5 text-[14px] text-[var(--accent)]">
          No certificates available yet. Certificates are issued to volunteers who were marked{' '}
          <strong>Present</strong> at an event.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {certs.map((cert) => (
            <Card key={cert.id} className="h-full">
              <CardBody className="flex items-start gap-4">
                <div className="text-[36px] text-[#eab308]">
                  <i className="bi bi-award-fill" />
                </div>
                <div>
                  <h6 className="mb-1 text-[15px] font-bold text-[var(--text-primary)]">
                    {cert.event_name}
                  </h6>
                  <p className="mb-1 text-[12.5px] text-[var(--text-muted)]">
                    <i className="bi bi-calendar mr-1.5" />
                    Event Date: {cert.event_date ? formatDate(cert.event_date) : '-'}
                  </p>
                  <p className="mb-1 text-[12.5px] text-[var(--text-muted)]">
                    <i className="bi bi-patch-check mr-1.5" />
                    Issued: {formatDate(cert.issue_date)}
                  </p>
                  <p className="mb-3 text-[12px] font-mono text-[var(--accent)]">
                    {cert.certificate_code}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="success"
                      size="sm"
                      onClick={() =>
                        void downloadProtectedFile(
                          `/certificates/${cert.id}/download`,
                          `${cert.certificate_code}.pdf`
                        )
                      }
                    >
                      <i className="bi bi-download" />
                      Download PDF
                    </Button>
                    <Link
                      href={`/verify/${encodeURIComponent(cert.certificate_code)}`}
                      className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-sub)] no-underline transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
                    >
                      <i className="bi bi-patch-check" />
                      Verify
                    </Link>
                  </div>
                </div>
              </CardBody>
            </Card>
          ))}
        </div>
      )}
    </VolunteerShell>
  );
}
