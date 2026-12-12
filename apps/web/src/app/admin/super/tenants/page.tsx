'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch } from '@/lib/api';
import type { ManagedTenantItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

const createTenantFormSchema = z.object({
  name: z.string().trim().min(2, 'Organization name is required').max(150),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, 'Slug may only use lowercase letters, numbers, and hyphens')
    .min(2)
    .max(100),
  tagline: z.string().trim().max(255).optional(),
  createAdmin: z.boolean().optional(),
  adminName: z.string().trim().optional(),
  adminUsername: z.string().trim().optional(),
  adminEmail: z.string().trim().optional(),
  adminPassword: z.string().optional(),
});

type CreateTenantFormValues = z.infer<typeof createTenantFormSchema>;

export default function SuperAdminTenantsPage() {
  const { user, tenant: currentTenant } = useAuth();
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const { data: tenants = [], isLoading } = useQuery({
    queryKey: ['tenants', 'manage'],
    enabled: Boolean(isSuperAdmin),
    queryFn: async () => {
      const res = await apiFetch<{ data: ManagedTenantItem[] }>('/tenants/manage');
      return res.data;
    },
  });

  const {
    register,
    handleSubmit,
    watch,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CreateTenantFormValues>({
    resolver: zodResolver(createTenantFormSchema),
    defaultValues: { createAdmin: true },
  });

  const createAdminEnabled = watch('createAdmin');

  const createMutation = useMutation({
    mutationFn: async (values: CreateTenantFormValues) => {
      const payload: Record<string, unknown> = {
        name: values.name,
        slug: values.slug,
        tagline: values.tagline || undefined,
      };
      if (values.createAdmin) {
        if (
          !values.adminName ||
          !values.adminUsername ||
          !values.adminEmail ||
          !values.adminPassword
        ) {
          throw new Error('Fill all initial Organization Admin fields or uncheck the option');
        }
        payload.admin = {
          name: values.adminName,
          username: values.adminUsername,
          email: values.adminEmail,
          password: values.adminPassword,
        };
      }
      return apiFetch<{ data: ManagedTenantItem }>('/tenants', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: async (res) => {
      setBannerError(null);
      setBannerSuccess(`Organization "${res.data.name}" (${res.data.slug}) created successfully.`);
      setShowCreate(false);
      reset({ createAdmin: true });
      await queryClient.invalidateQueries({ queryKey: ['tenants'] });
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(
        err instanceof ApiError || err instanceof Error
          ? err.message
          : 'Unable to create organization'
      );
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiFetch<{ data: ManagedTenantItem }>(`/tenants/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive }),
      }),
    onSuccess: async (res) => {
      setBannerError(null);
      setBannerSuccess(
        `Organization "${res.data.name}" is now ${res.data.is_active ? 'Active' : 'Suspended'}.`
      );
      await queryClient.invalidateQueries({ queryKey: ['tenants'] });
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(
        err instanceof ApiError ? err.message : 'Unable to update organization status'
      );
    },
  });

  if (user && !isSuperAdmin) {
    return (
      <AdminShell title="Organizations">
        <div className="rounded-[8px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-4 py-3.5 text-[14px] text-[#ef4444]">
          <i className="bi bi-shield-exclamation mr-2" />
          403 Forbidden: Platform SuperAdmin access is required to manage organizations.
        </div>
      </AdminShell>
    );
  }

  const activeCount = tenants.filter((t) => t.is_active).length;
  const totalUsers = tenants.reduce((acc, t) => acc + t.users_count, 0);
  const totalEvents = tenants.reduce((acc, t) => acc + t.events_count, 0);

  return (
    <AdminShell title="Platform Organizations">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="m-0 text-[19px] font-semibold text-[var(--text-primary)]">
            Multi-Tenant Organizations
          </h5>
          <small className="text-[var(--text-muted)]">
            SuperAdmin console for onboarding NGOs/organizations and controlling tenant isolation.
          </small>
        </div>
        <Button onClick={() => setShowCreate((prev) => !prev)}>
          <i className={`bi ${showCreate ? 'bi-x-lg' : 'bi-plus-lg'}`} />
          {showCreate ? 'Close Form' : 'New Organization'}
        </Button>
      </div>

      {bannerSuccess && (
        <div className="mb-4 rounded-[8px] border border-[#10b981]/25 bg-[#10b981]/10 px-4 py-3 text-[13.5px] text-[#10b981]">
          <i className="bi bi-check-circle mr-2" />
          {bannerSuccess}
        </div>
      )}
      {bannerError && (
        <div className="mb-4 rounded-[8px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-4 py-3 text-[13.5px] text-[#ef4444]">
          <i className="bi bi-exclamation-triangle mr-2" />
          {bannerError}
        </div>
      )}

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardBody>
            <div className="text-[12px] font-medium text-[var(--text-muted)]">
              Total Organizations
            </div>
            <div className="mt-1 text-[24px] font-bold text-[var(--text-primary)]">
              {tenants.length}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-[12px] font-medium text-[var(--text-muted)]">Active Tenants</div>
            <div className="mt-1 text-[24px] font-bold text-[#10b981]">{activeCount}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-[12px] font-medium text-[var(--text-muted)]">
              Platform Users (All Tenants)
            </div>
            <div className="mt-1 text-[24px] font-bold text-[var(--accent)]">{totalUsers}</div>
          </CardBody>
        </Card>
        <Card>
          <CardBody>
            <div className="text-[12px] font-medium text-[var(--text-muted)]">
              Platform Events (All Tenants)
            </div>
            <div className="mt-1 text-[24px] font-bold text-[var(--text-primary)]">
              {totalEvents}
            </div>
          </CardBody>
        </Card>
      </div>

      {showCreate && (
        <Card className="mb-5 border-[var(--accent-border)]">
          <CardBody>
            <h6 className="mb-3 text-[15px] font-semibold text-[var(--text-primary)]">
              Onboard New Organization (Tenant)
            </h6>
            <form
              onSubmit={handleSubmit((vals) => createMutation.mutate(vals))}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[var(--text-sub)]">
                    Organization Name *
                  </label>
                  <Input placeholder="e.g. Edhi Youth Wing" {...register('name')} />
                  {errors.name && (
                    <p className="mt-1 text-[12px] text-[#ef4444]">{errors.name.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[var(--text-sub)]">
                    Slug *
                  </label>
                  <Input
                    placeholder="e.g. edhi-youth"
                    className="font-mono"
                    {...register('slug')}
                  />
                  {errors.slug && (
                    <p className="mt-1 text-[12px] text-[#ef4444]">{errors.slug.message}</p>
                  )}
                </div>
                <div>
                  <label className="mb-1 block text-[12.5px] font-medium text-[var(--text-sub)]">
                    Tagline
                  </label>
                  <Input placeholder="Serving communities nationwide" {...register('tagline')} />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-[var(--text-sub)]">
                <input type="checkbox" {...register('createAdmin')} />
                Also create an initial Organization Admin (`TENANT_ADMIN`) account
              </label>

              {createAdminEnabled && (
                <div className="grid grid-cols-1 gap-4 rounded-[8px] border border-[var(--border)] bg-[var(--bg-portal-base)] p-4 md:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Admin Full Name *
                    </label>
                    <Input placeholder="Dr. Sana Tariq" {...register('adminName')} />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Admin Username *
                    </label>
                    <Input placeholder="admin_edhi" {...register('adminUsername')} />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Admin Email *
                    </label>
                    <Input
                      type="email"
                      placeholder="admin@edhi-youth.org"
                      {...register('adminEmail')}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                      Initial Password *
                    </label>
                    <Input
                      type="password"
                      placeholder="Min 8 characters"
                      {...register('adminPassword')}
                    />
                  </div>
                </div>
              )}

              <Button type="submit" disabled={isSubmitting || createMutation.isPending}>
                <i className="bi bi-building-add" />
                {createMutation.isPending ? 'Creating Organization...' : 'Create Organization'}
              </Button>
            </form>
          </CardBody>
        </Card>
      )}

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-44 w-full" />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--table-border)] bg-[var(--table-head)] text-[13px] font-semibold text-[var(--text-sub)]">
                  <th className="px-4 py-3">Organization</th>
                  <th className="px-4 py-3">Slug</th>
                  <th className="px-4 py-3">Users</th>
                  <th className="px-4 py-3">Events</th>
                  <th className="px-4 py-3">Certificates</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody>
                {tenants.map((t) => {
                  const isOwnTenant = t.id === currentTenant?.id;
                  return (
                    <tr
                      key={t.id}
                      className="border-b border-[var(--table-border)] text-[13.5px] last:border-b-0 hover:bg-[var(--table-hover)]"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[var(--text-primary)]">{t.name}</div>
                        {t.tagline && (
                          <div className="max-w-[260px] truncate text-[12px] text-[var(--text-muted)]">
                            {t.tagline}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[12.5px] text-[var(--accent)]">
                        {t.slug}
                      </td>
                      <td className="px-4 py-3">{t.users_count}</td>
                      <td className="px-4 py-3">{t.events_count}</td>
                      <td className="px-4 py-3">{t.certificates_count}</td>
                      <td className="px-4 py-3">
                        {t.is_active ? (
                          <span className="rounded-full bg-[#10b981]/15 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#10b981]">
                            Active
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#ef4444]/15 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#ef4444]">
                            Suspended
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[var(--text-sub)]">
                        {formatDate(t.created_at)}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/admin/audit-logs?tenant=${encodeURIComponent(t.slug)}`}
                            className="inline-flex items-center gap-1 rounded-[6px] border border-[var(--border)] px-2.5 py-1 text-[12px] text-[var(--text-sub)] no-underline hover:border-[var(--accent)] hover:text-[var(--accent)]"
                          >
                            <i className="bi bi-journal-text" />
                            Audit Logs
                          </Link>
                          <Button
                            variant={t.is_active ? 'outline' : 'success'}
                            size="sm"
                            disabled={toggleStatusMutation.isPending || isOwnTenant}
                            title={
                              isOwnTenant ? 'Cannot suspend your active session tenant' : undefined
                            }
                            onClick={() =>
                              toggleStatusMutation.mutate({ id: t.id, isActive: !t.is_active })
                            }
                          >
                            {t.is_active ? 'Suspend' : 'Activate'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AdminShell>
  );
}
