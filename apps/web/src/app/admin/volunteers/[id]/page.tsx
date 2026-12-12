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
        <h5 className="m-0 text-[19px] font-semibold text-[var(--text-primary)]">
          Volunteer: {data?.user.name ?? '...'}
        </h5>
        <Link
          href="/admin/volunteers"
          className="inline-flex items-center rounded-[7px] border border-[var(--border)] px-3 py-1.5 text-[12.5px] text-[var(--text-sub)] no-underline"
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
              <h6 className="mb-3 text-[15px] font-semibold">Personal Info</h6>
              <div className="space-y-2 text-[13.5px] text-[var(--text-sub)]">
                <p>
                  <strong>Name:</strong> {data.user.name}
                </p>
                <p>
                  <strong>Email:</strong> {data.user.email}
                </p>
                <p>
                  <strong>Phone:</strong> {data.user.phone ?? '-'}
                </p>
                <p>
                  <strong>Department:</strong> {data.user.department ?? '-'}
                </p>
                <p>
                  <strong>Registered:</strong> {formatDate(data.user.createdAt)}
                </p>
              </div>
            </CardBody>
          </Card>

          <div className="space-y-4 md:col-span-2">
            <Card>
              <CardBody>
                <h6 className="mb-3 text-[15px] font-semibold">
                  Applications ({data.activities.length})
                </h6>
                {data.activities.length === 0 ? (
                  <p className="text-[13px] text-[var(--text-muted)]">No applications.</p>
                ) : (
                  data.activities.map((a) => (
                    <div
                      key={a.application_id}
                      className="flex items-center justify-between border-b border-[var(--table-border)] py-2 text-[13.5px] last:border-b-0"
                    >
                      <span>{a.event_name}</span>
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
                <h6 className="mb-3 text-[15px] font-semibold">
                  Assigned Roles ({data.activities.filter((a) => a.role_name).length})
                </h6>
                {data.activities.filter((a) => a.role_name).length === 0 ? (
                  <p className="text-[13px] text-[var(--text-muted)]">No roles assigned.</p>
                ) : (
                  data.activities
                    .filter((a) => a.role_name)
                    .map((a) => (
                      <div
                        key={a.application_id}
                        className="flex items-center justify-between border-b border-[var(--table-border)] py-2 text-[13.5px] last:border-b-0"
                      >
                        <span>{a.event_name}</span>
                        <Badge variant="primary">{a.role_name}</Badge>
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
