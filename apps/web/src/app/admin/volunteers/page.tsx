'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { AlertBanner, EmptyState } from '@/components/clean-pro';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth, usePlatformStatus } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import type { VolunteerListItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export default function AdminVolunteersPage() {
  const { user } = useAuth();
  const { isReadOnly } = usePlatformStatus();
  const queryClient = useQueryClient();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const { data: volunteers = [], isLoading } = useQuery({
    queryKey: ['users', 'volunteers'],
    enabled: Boolean(user && user.role !== 'VOLUNTEER'),
    queryFn: async () => {
      const res = await apiFetch<{ data: VolunteerListItem[] }>('/users?limit=50');
      return res.data;
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => apiFetch(`/users/${id}`, { method: 'DELETE' }),
    onSuccess: async () => {
      setBannerError(null);
      setBannerSuccess('User permanently deleted. They will no longer receive any emails.');
      await queryClient.invalidateQueries({ queryKey: ['users'] });
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(err instanceof ApiError ? err.message : 'Unable to delete user');
    },
  });

  return (
    <AdminShell title="All Volunteers">
      <h5 className="mb-4 text-[20px] font-bold text-[var(--tx)]">All Volunteers</h5>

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
        <Card className="p-5">
          <Skeleton className="h-36 w-full" />
        </Card>
      ) : volunteers.length === 0 ? (
        <EmptyState
          icon="bi-people"
          title="No volunteers registered yet"
          description="Volunteers registered in your organization will appear here."
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--bd)] bg-[var(--bg)] text-[12.5px] font-semibold text-[var(--mu)]">
                  <th className="px-4 py-3">#</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">Department</th>
                  <th className="px-4 py-3">Registered</th>
                  <th className="px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody>
                {volunteers.map((vol, i) => (
                  <tr
                    key={vol.id}
                    className="border-b border-[var(--bd)] text-[13.5px] last:border-b-0 hover:bg-[var(--ac-soft)]"
                  >
                    <td className="px-4 py-3 text-[var(--mu)]">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--tx)]">{vol.name}</td>
                    <td className="px-4 py-3 text-[var(--mu)]">{vol.email}</td>
                    <td className="px-4 py-3 text-[var(--mu)]">{vol.phone ?? '-'}</td>
                    <td className="px-4 py-3 text-[var(--mu)]">{vol.department ?? '-'}</td>
                    <td className="px-4 py-3 text-[var(--mu)]">{formatDate(vol.created_at)}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/admin/volunteers/${vol.id}`}
                          className="inline-flex items-center gap-1 rounded-[7px] border border-[var(--info-border)] bg-[var(--info-tint)] px-2.5 py-1 text-[12px] font-medium text-[var(--info-text)] no-underline transition-colors hover:border-[var(--info)]"
                        >
                          <i className="bi bi-eye" />
                          View
                        </Link>
                        {isSuperAdmin && (
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={isReadOnly || deleteMutation.isPending}
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Permanently delete ${vol.name} (${vol.email})? This removes all their records and stops all future emails.`
                                )
                              ) {
                                deleteMutation.mutate(vol.id);
                              }
                            }}
                          >
                            <i className="bi bi-trash" aria-hidden="true" />
                            Delete
                          </Button>
                        )}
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
