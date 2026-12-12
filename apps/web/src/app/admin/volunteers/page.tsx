'use client';

import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth } from '@/components/providers';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/api';
import type { VolunteerListItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export default function AdminVolunteersPage() {
  const { user } = useAuth();

  const { data: volunteers = [], isLoading } = useQuery({
    queryKey: ['users', 'volunteers'],
    enabled: Boolean(user && user.role !== 'VOLUNTEER'),
    queryFn: async () => {
      const res = await apiFetch<{ data: VolunteerListItem[] }>('/users?limit=50');
      return res.data;
    },
  });

  return (
    <AdminShell title="All Volunteers">
      <h5 className="mb-4 text-[19px] font-semibold text-[var(--text-primary)]">All Volunteers</h5>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-36 w-full" />
        </Card>
      ) : volunteers.length === 0 ? (
        <div className="rounded-[8px] border border-[var(--accent-border)] bg-[var(--accent-light)] px-4 py-3.5 text-[14px] text-[var(--accent)]">
          No volunteers have registered yet.
        </div>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--table-border)] bg-[var(--table-head)] text-[13px] font-semibold text-[var(--text-sub)]">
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
                    className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0 hover:bg-[var(--table-hover)]"
                  >
                    <td className="px-4 py-3 text-[var(--text-sub)]">{i + 1}</td>
                    <td className="px-4 py-3 font-medium text-[var(--text-primary)]">{vol.name}</td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">{vol.email}</td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">{vol.phone ?? '-'}</td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">{vol.department ?? '-'}</td>
                    <td className="px-4 py-3 text-[var(--text-sub)]">
                      {formatDate(vol.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/admin/volunteers/${vol.id}`}
                        className="inline-flex items-center gap-1 rounded-[6px] bg-[#0891b2] px-2.5 py-1 text-[12px] font-medium text-white no-underline hover:bg-[#0e7490]"
                      >
                        <i className="bi bi-eye" />
                        View
                      </Link>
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
