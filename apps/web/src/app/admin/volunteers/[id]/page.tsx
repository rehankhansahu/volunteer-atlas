'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AdminShell } from '@/components/layouts/admin-shell';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import type { AuthUser } from '@/lib/types';
import { formatDate } from '@/lib/utils';

interface VolunteerDetailPayload {
  user: AuthUser & { createdAt: string };
  activities: Array<{
    application_id: string;
    event_name: string;
    status: 'pending' | 'approved' | 'rejected';
    role_name: string | null;
  }>;
}

export default function AdminVolunteerDetailPage() {
  const { id } = useParams<{ id: string }>();

  const { data, isLoading } = useQuery({
    queryKey: ['users', id],
    queryFn: async () => {
      const res = await apiFetch<{ data: VolunteerDetailPayload }>(`/users/${id}`);
      return res.data;
    },
  });

  return (
    <AdminShell title="Volunteer Details">
      <div className="mb-4 flex items-center justify-between">
        <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">
          Volunteer: {data?.user.name ?? '...'}
        </h5>
        <Link
          href="/admin/volunteers"
          className="inline-flex items-center rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac)]"
        >
          <i className="bi bi-arrow-left mr-1.5" />
          Back
        </Link>
      </div>

      {isLoading || !data ? (
        <Skeleton className="h-48 w-full" />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Card>
            <CardBody>
              <h6 className="mb-3 text-[15px] font-semibold text-[var(--tx)]">Personal Info</h6>
              <div className="space-y-2 text-[13.5px] text-[var(--mu)]">
                <p>
                  <strong className="text-[var(--tx)]">Name:</strong> {data.user.name}
                </p>
                <p>
                  <strong className="text-[var(--tx)]">Email:</strong> {data.user.email}
                </p>
                <p>
                  <strong className="text-[var(--tx)]">Phone:</strong> {data.user.phone ?? '-'}
                </p>
                <p>
                  <strong className="text-[var(--tx)]">Department:</strong>{' '}
                  {data.user.department ?? '-'}
                </p>
                <p>
                  <strong className="text-[var(--tx)]">Registered:</strong>{' '}
                  {formatDate(data.user.createdAt)}
                </p>
              </div>
            </CardBody>
          </Card>

          <div className="space-y-4 md:col-span-2">
            <Card>
              <CardBody>
                <h6 className="mb-3 text-[15px] font-semibold text-[var(--tx)]">
                  Applications ({data.activities.length})
                </h6>
                {data.activities.length === 0 ? (
                  <p className="text-[13px] text-[var(--mu)]">No applications.</p>
                ) : (
                  data.activities.map((a) => (
                    <div
                      key={a.application_id}
                      className="flex items-center justify-between border-b border-[var(--bd)] py-2.5 text-[13.5px] last:border-b-0"
                    >
                      <span className="font-medium text-[var(--tx)]">{a.event_name}</span>
                      <Badge
                        variant={
                          a.status === 'approved'
                            ? 'success'
                            : a.status === 'rejected'
                              ? 'danger'
                              : 'warning'
                        }
                      >
                        {a.status}
                      </Badge>
                    </div>
                  ))
                )}
              </CardBody>
            </Card>

            <Card>
              <CardBody>
                <h6 className="mb-3 text-[15px] font-semibold text-[var(--tx)]">
                  Assigned Roles ({data.activities.filter((a) => a.role_name).length})
                </h6>
                {data.activities.filter((a) => a.role_name).length === 0 ? (
                  <p className="text-[13px] text-[var(--mu)]">No roles assigned.</p>
                ) : (
                  data.activities
                    .filter((a) => a.role_name)
                    .map((a) => (
                      <div
                        key={a.application_id}
                        className="flex items-center justify-between border-b border-[var(--bd)] py-2.5 text-[13.5px] last:border-b-0"
                      >
                        <span className="font-medium text-[var(--tx)]">{a.event_name}</span>
                        <Badge variant="subtle">{a.role_name}</Badge>
                      </div>
                    ))
                )}
              </CardBody>
            </Card>
          </div>
        </div>
      )}
    </AdminShell>
  );
}
