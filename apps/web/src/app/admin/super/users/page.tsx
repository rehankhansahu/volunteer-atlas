'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { AlertBanner, EmptyState } from '@/components/clean-pro';
import { ConfirmDeleteDialog } from '@/components/clean-pro/confirm-delete-dialog';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth, usePlatformStatus } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import type { ManagedTenantItem, PaginationMeta } from '@/lib/types';
import { formatDate } from '@/lib/utils';

interface ManagedUserRow {
  id: string;
  tenant_id: string;
  tenant_slug: string;
  tenant_name: string;
  role: 'SUPER_ADMIN' | 'TENANT_ADMIN' | 'VOLUNTEER';
  name: string;
  username: string | null;
  email: string;
  department: string | null;
  is_active: boolean;
  created_at: string;
  is_last_admin: boolean;
}

export default function SuperAdminUsersPage() {
  const { user } = useAuth();
  const { isReadOnly } = usePlatformStatus();
  const queryClient = useQueryClient();

  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [tenantSlug, setTenantSlug] = useState('');
  const [role, setRole] = useState('');
  const [targetUser, setTargetUser] = useState<ManagedUserRow | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const { data: tenants = [] } = useQuery({
    queryKey: ['tenants', 'manage'],
    enabled: Boolean(isSuperAdmin),
    queryFn: async () => {
      const res = await apiFetch<{ data: ManagedTenantItem[] }>('/tenants/manage');
      return res.data;
    },
  });

  const usersQueryKey = ['users', 'manage', { page, search, tenantSlug, role }];
  const { data, isLoading } = useQuery({
    queryKey: usersQueryKey,
    enabled: Boolean(isSuperAdmin),
    queryFn: async () => {
      const qs = new URLSearchParams({
        page: String(page),
        limit: '15',
        ...(search ? { search } : {}),
        ...(tenantSlug ? { tenantSlug } : {}),
        ...(role ? { role } : {}),
      });
      return apiFetch<{ data: ManagedUserRow[]; meta: PaginationMeta }>(
        `/users/manage?${qs.toString()}`
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (userId: string) =>
      apiFetch(`/users/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
    onMutate: async (userId) => {
      setFeedback(null);
      await queryClient.cancelQueries({ queryKey: usersQueryKey });
      const prev = queryClient.getQueryData<{ data: ManagedUserRow[]; meta: PaginationMeta }>(
        usersQueryKey
      );
      if (prev) {
        queryClient.setQueryData(usersQueryKey, {
          ...prev,
          data: prev.data.filter((u) => u.id !== userId),
          meta: { ...prev.meta, total: Math.max(0, prev.meta.total - 1) },
        });
      }
      return { prev };
    },
    onError: (err, _userId, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(usersQueryKey, ctx.prev);
      setFeedback({
        type: 'error',
        msg: err instanceof ApiError ? err.message : 'Unable to delete user',
      });
    },
    onSuccess: () => {
      setTargetUser(null);
      setFeedback({
        type: 'success',
        msg: 'User deleted permanently. Existing certificates remain valid as "Deleted Volunteer".',
      });
      void queryClient.invalidateQueries({ queryKey: usersQueryKey });
    },
  });

  if (user && !isSuperAdmin) {
    return (
      <AdminShell title="Users">
        <AlertBanner tone="danger" icon="bi-shield-exclamation">
          403 Forbidden: Platform SuperAdmin access is required to manage users across
          organizations.
        </AlertBanner>
      </AdminShell>
    );
  }

  const users = data?.data ?? [];
  const meta = data?.meta;

  return (
    <AdminShell title="Platform Users">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">All Platform Users</h5>
          <small className="text-[var(--mu)]">
            Search, filter, and permanently remove volunteers or organization admins across tenants.
          </small>
        </div>
      </div>

      {isReadOnly && (
        <AlertBanner tone="warning" icon="bi-lock-fill" className="mb-4">
          Platform abhi Read-Only mode mein hai — delete buttons disabled hain.
        </AlertBanner>
      )}

      {feedback && (
        <AlertBanner
          tone={feedback.type === 'success' ? 'success' : 'danger'}
          icon={feedback.type === 'success' ? 'bi-check-circle' : 'bi-exclamation-triangle'}
          className="mb-4"
        >
          {feedback.msg}
        </AlertBanner>
      )}

      <Card spotlight={false} className="mb-4 p-4">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
          className="flex flex-wrap items-center gap-2.5"
        >
          <Input
            aria-label="Search users by name or email"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name or email..."
            className="min-w-[200px] flex-1"
          />
          <Select
            aria-label="Filter by organization"
            value={tenantSlug}
            onChange={(e) => {
              setPage(1);
              setTenantSlug(e.target.value);
            }}
            className="w-[190px]"
          >
            <option value="">All organizations</option>
            {tenants.map((t) => (
              <option key={t.id} value={t.slug}>
                {t.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Filter by role"
            value={role}
            onChange={(e) => {
              setPage(1);
              setRole(e.target.value);
            }}
            className="w-[160px]"
          >
            <option value="">All roles</option>
            <option value="VOLUNTEER">Volunteer</option>
            <option value="TENANT_ADMIN">Org Admin</option>
            <option value="SUPER_ADMIN">SuperAdmin</option>
          </Select>
          <Button type="submit" size="sm">
            Filter
          </Button>
        </form>
      </Card>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-44 w-full" />
        </Card>
      ) : users.length === 0 ? (
        <EmptyState
          icon="bi-people"
          title="No users found"
          description="Try adjusting your search or filter criteria."
        />
      ) : (
        <>
          <Card spotlight={false} className="overflow-hidden p-0">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-[var(--bd)] bg-[var(--bg)] text-[12.5px] font-semibold text-[var(--mu)]">
                    <th className="px-4 py-3">User</th>
                    <th className="px-4 py-3">Organization</th>
                    <th className="px-4 py-3">Role</th>
                    <th className="px-4 py-3">Joined</th>
                    <th className="px-4 py-3">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const protectedUser = u.role === 'SUPER_ADMIN' || u.id === user?.id;
                    return (
                      <tr
                        key={u.id}
                        className="border-b border-[var(--bd)] text-[13.5px] last:border-b-0 hover:bg-[var(--ac-soft)]"
                      >
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[var(--tx)]">{u.name}</div>
                          <div className="text-[12px] text-[var(--mu)]">{u.email}</div>
                        </td>
                        <td className="px-4 py-3 text-[var(--tx)]">{u.tenant_name}</td>
                        <td className="px-4 py-3">
                          <Badge
                            variant={
                              u.role === 'SUPER_ADMIN'
                                ? 'primary'
                                : u.role === 'TENANT_ADMIN'
                                  ? 'warning'
                                  : 'subtle'
                            }
                          >
                            {u.role}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-[var(--mu)]">{formatDate(u.created_at)}</td>
                        <td className="px-4 py-3">
                          <Button
                            variant="outlineDanger"
                            size="sm"
                            disabled={isReadOnly || protectedUser || deleteMutation.isPending}
                            title={protectedUser ? 'SuperAdmin account is protected' : undefined}
                            onClick={() => setTargetUser(u)}
                          >
                            <i className="bi bi-trash" aria-hidden="true" />
                            Delete
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {meta && meta.totalPages > 1 && (
            <div className="mt-4 flex items-center justify-between text-[13px] text-[var(--mu)]">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} users)
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={meta.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={meta.page >= meta.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}

      <ConfirmDeleteDialog
        open={Boolean(targetUser)}
        title="Delete User Permanently"
        description={
          targetUser
            ? `Delete ${targetUser.name} (${targetUser.email}) from ${targetUser.tenant_name}? Their personal data, applications, roles, attendance, progress, notifications, tokens, and OAuth links will be removed. Issued certificates remain verifiable as "Deleted Volunteer".`
            : ''
        }
        warning={
          targetUser?.is_last_admin
            ? 'Warning: Is organization ka koi aur admin nahi bachega.'
            : undefined
        }
        confirmLabel="Delete User"
        isPending={deleteMutation.isPending}
        onCancel={() => setTargetUser(null)}
        onConfirm={() => {
          if (targetUser) deleteMutation.mutate(targetUser.id);
        }}
      />
    </AdminShell>
  );
}
