'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AlertBanner, AnimatedCounter, ProgressBar } from '@/components/clean-pro';
import { ConfirmDeleteDialog } from '@/components/clean-pro/confirm-delete-dialog';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth, usePlatformStatus, type PlatformStatusState } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ApiError, apiFetch, downloadProtectedFile } from '@/lib/api';
import type { ManagedTenantItem } from '@/lib/types';
import { formatDate } from '@/lib/utils';

const EXPORT_SECTION_OPTIONS = [
  { key: 'org', label: 'Org' },
  { key: 'admins', label: 'Admins' },
  { key: 'volunteers', label: 'Volunteers' },
  { key: 'events', label: 'Events' },
  { key: 'progress', label: 'Progress' },
  { key: 'certificates', label: 'Certificates' },
  { key: 'summary', label: 'Summary' },
] as const;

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
  const { isReadOnly, updatedAt: readOnlyUpdatedAt, setPlatformStatus } = usePlatformStatus();
  const queryClient = useQueryClient();
  const [showCreate, setShowCreate] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [exportingTenantId, setExportingTenantId] = useState<string | null>(null);
  const [downloadedTenantIds, setDownloadedTenantIds] = useState<Record<string, boolean>>({});
  const [deleteTarget, setDeleteTarget] = useState<ManagedTenantItem | null>(null);
  const [selectedSections, setSelectedSections] = useState<string[]>([
    'org',
    'admins',
    'volunteers',
    'events',
    'certificates',
    'summary',
  ]);

  const toggleSection = (key: string) => {
    setSelectedSections((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  const handleExportTxt = async (t: ManagedTenantItem) => {
    if (selectedSections.length === 0) {
      setBannerSuccess(null);
      setBannerError('Please select at least one export section.');
      return;
    }
    setBannerError(null);
    setBannerSuccess(null);
    setExportingTenantId(t.id);
    try {
      const defaultKeys = ['org', 'admins', 'volunteers', 'events', 'certificates', 'summary'];
      const isDefaultSelection =
        selectedSections.length === defaultKeys.length &&
        defaultKeys.every((k) => selectedSections.includes(k));
      const qs = isDefaultSelection
        ? ''
        : `?sections=${encodeURIComponent(selectedSections.join(','))}`;
      const dateStamp = new Date().toISOString().slice(0, 10);
      await downloadProtectedFile(
        `/tenants/${encodeURIComponent(t.id)}/export.txt${qs}`,
        `volunteer-atlas-${t.slug}-${dateStamp}.txt`,
        t.slug
      );
      setDownloadedTenantIds((prev) => ({ ...prev, [t.id]: true }));
      setBannerSuccess(`Export download started for "${t.name}".`);
    } catch (err) {
      setBannerError(
        err instanceof ApiError ? err.message : 'Unable to export organization TXT file'
      );
    } finally {
      setExportingTenantId(null);
    }
  };

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  const readOnlyMutation = useMutation({
    mutationFn: async (readOnly: boolean) =>
      apiFetch<{ data: PlatformStatusState }>('/platform/read-only', {
        method: 'PATCH',
        body: JSON.stringify({ readOnly }),
      }),
    onSuccess: (res) => {
      setBannerError(null);
      setPlatformStatus(res.data);
      setBannerSuccess(
        res.data.readOnly
          ? 'Platform Read-Only Mode enabled across the entire website.'
          : 'Platform Read-Only Mode disabled — normal operations resumed.'
      );
    },
    onError: (err) => {
      setBannerSuccess(null);
      setBannerError(
        err instanceof ApiError ? err.message : 'Unable to update platform read-only mode'
      );
    },
  });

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
    onMutate: async ({ id, isActive }) => {
      setBannerError(null);
      await queryClient.cancelQueries({ queryKey: ['tenants', 'manage'] });
      const prev = queryClient.getQueryData<ManagedTenantItem[]>(['tenants', 'manage']);
      if (prev) {
        queryClient.setQueryData<ManagedTenantItem[]>(
          ['tenants', 'manage'],
          prev.map((t) => (t.id === id ? { ...t, is_active: isActive } : t))
        );
      }
      return { prev };
    },
    onSuccess: (res) => {
      setBannerSuccess(
        `Organization "${res.data.name}" is now ${res.data.is_active ? 'Active' : 'Suspended'}.`
      );
      void queryClient.invalidateQueries({ queryKey: ['tenants'] });
    },
    onError: (err, _vars, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['tenants', 'manage'], ctx.prev);
      setBannerSuccess(null);
      setBannerError(
        err instanceof ApiError ? err.message : 'Unable to update organization status'
      );
    },
  });

  const deleteTenantMutation = useMutation({
    mutationFn: async (t: ManagedTenantItem) =>
      apiFetch(`/tenants/${encodeURIComponent(t.id)}`, {
        method: 'DELETE',
        body: JSON.stringify({
          confirmSlug: t.slug,
          archiveDownloaded: Boolean(downloadedTenantIds[t.id]),
        }),
      }),
    onMutate: async (t) => {
      setBannerError(null);
      await queryClient.cancelQueries({ queryKey: ['tenants', 'manage'] });
      const prev = queryClient.getQueryData<ManagedTenantItem[]>(['tenants', 'manage']);
      if (prev) {
        queryClient.setQueryData<ManagedTenantItem[]>(
          ['tenants', 'manage'],
          prev.filter((row) => row.id !== t.id)
        );
      }
      return { prev };
    },
    onSuccess: (_res, t) => {
      setDeleteTarget(null);
      setBannerSuccess(`Organization "${t.name}" deleted permanently and archived.`);
      void queryClient.invalidateQueries({ queryKey: ['tenants'] });
    },
    onError: (err, _t, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(['tenants', 'manage'], ctx.prev);
      setBannerSuccess(null);
      setBannerError(err instanceof ApiError ? err.message : 'Unable to delete organization');
    },
  });

  if (user && !isSuperAdmin) {
    return (
      <AdminShell title="Organizations">
        <AlertBanner tone="danger" icon="bi-shield-exclamation">
          403 Forbidden: Platform SuperAdmin access is required to manage organizations.
        </AlertBanner>
      </AdminShell>
    );
  }

  const activeCount = tenants.filter((t) => t.is_active).length;
  const totalUsers = tenants.reduce((acc, t) => acc + t.users_count, 0);
  const totalEvents = tenants.reduce((acc, t) => acc + t.events_count, 0);
  const activeRatio = tenants.length > 0 ? Math.round((activeCount / tenants.length) * 100) : 0;

  return (
    <AdminShell title="Platform Organizations">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">Multi-Tenant Organizations</h5>
          <small className="text-[var(--mu)]">
            SuperAdmin console for onboarding NGOs/organizations and controlling tenant isolation.
          </small>
        </div>
        <Button disabled={isReadOnly} onClick={() => setShowCreate((prev) => !prev)}>
          <i className={`bi ${showCreate ? 'bi-x-lg' : 'bi-plus-lg'}`} />
          {showCreate ? 'Close Form' : 'New Organization'}
        </Button>
      </div>

      <Card spotlight={false} className="mb-4">
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[15px] font-semibold text-[var(--tx)]">
                Platform-Wide Read-Only Mode
              </span>
              <Badge variant={isReadOnly ? 'warning' : 'success'}>
                <i
                  className={`bi ${isReadOnly ? 'bi-lock-fill' : 'bi-unlock-fill'} mr-1`}
                  aria-hidden="true"
                />
                {isReadOnly ? 'Read-Only Active' : 'Normal (Read & Write)'}
              </Badge>
            </div>
            <p className="m-0 text-[13px] text-[var(--mu)]">
              When enabled, the entire website enters Read-Only Mode: all users can view pages,
              while creating, editing, deleting, and new registrations are blocked.
              {readOnlyUpdatedAt ? ` Last updated: ${formatDate(readOnlyUpdatedAt)}.` : ''}
            </p>
          </div>
          <Button
            variant={isReadOnly ? 'primary' : 'outline'}
            disabled={readOnlyMutation.isPending}
            onClick={() => readOnlyMutation.mutate(!isReadOnly)}
          >
            <i
              className={`bi ${
                readOnlyMutation.isPending
                  ? 'bi-arrow-repeat animate-spin'
                  : isReadOnly
                    ? 'bi-unlock'
                    : 'bi-lock'
              }`}
              aria-hidden="true"
            />
            {isReadOnly ? 'Disable Read-Only Mode' : 'Enable Read-Only Mode'}
          </Button>
        </CardBody>
      </Card>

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

      <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <div className="text-[12px] font-medium text-[var(--mu)]">Total Organizations</div>
          <div className="mt-1 text-[26px] font-bold text-[var(--tx)]">
            <AnimatedCounter value={tenants.length} />
          </div>
          <ProgressBar percent={tenants.length > 0 ? 100 : 10} className="mt-2.5" />
        </Card>
        <Card className="p-5">
          <div className="text-[12px] font-medium text-[var(--mu)]">Active Tenants</div>
          <div className="mt-1 text-[26px] font-bold text-[var(--ok)]">
            <AnimatedCounter value={activeCount} />
          </div>
          <ProgressBar percent={activeRatio} className="mt-2.5" />
        </Card>
        <Card className="p-5">
          <div className="text-[12px] font-medium text-[var(--mu)]">
            Platform Users (All Tenants)
          </div>
          <div className="mt-1 text-[26px] font-bold text-[var(--ac)]">
            <AnimatedCounter value={totalUsers} />
          </div>
          <ProgressBar percent={totalUsers > 0 ? 100 : 10} className="mt-2.5" />
        </Card>
        <Card className="p-5">
          <div className="text-[12px] font-medium text-[var(--mu)]">
            Platform Events (All Tenants)
          </div>
          <div className="mt-1 text-[26px] font-bold text-[var(--tx)]">
            <AnimatedCounter value={totalEvents} />
          </div>
          <ProgressBar percent={totalEvents > 0 ? 100 : 10} className="mt-2.5" />
        </Card>
      </div>

      {showCreate && (
        <Card spotlight={false} className="mb-5 border-[var(--ac-border)]">
          <CardBody>
            <h6 className="mb-3 text-[15px] font-semibold text-[var(--tx)]">
              Onboard New Organization (Tenant)
            </h6>
            <form
              onSubmit={handleSubmit((vals) => createMutation.mutate(vals))}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div>
                  <label
                    htmlFor="tenant-name"
                    className="mb-1 block text-[12.5px] font-medium text-[var(--mu)]"
                  >
                    Organization Name *
                  </label>
                  <Input
                    id="tenant-name"
                    placeholder="e.g. Edhi Youth Wing"
                    {...register('name')}
                  />
                  {errors.name && (
                    <p className="mt-1 text-[12px] text-[var(--err-text)]">{errors.name.message}</p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="tenant-slug"
                    className="mb-1 block text-[12.5px] font-medium text-[var(--mu)]"
                  >
                    Slug *
                  </label>
                  <Input
                    id="tenant-slug"
                    placeholder="e.g. edhi-youth"
                    className="font-mono"
                    {...register('slug')}
                  />
                  {errors.slug && (
                    <p className="mt-1 text-[12px] text-[var(--err-text)]">{errors.slug.message}</p>
                  )}
                </div>
                <div>
                  <label
                    htmlFor="tenant-tagline"
                    className="mb-1 block text-[12.5px] font-medium text-[var(--mu)]"
                  >
                    Tagline
                  </label>
                  <Input
                    id="tenant-tagline"
                    placeholder="Serving communities nationwide"
                    {...register('tagline')}
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-[var(--mu)]">
                <input type="checkbox" {...register('createAdmin')} />
                Also create an initial Organization Admin (`TENANT_ADMIN`) account
              </label>

              {createAdminEnabled && (
                <div className="grid grid-cols-1 gap-4 rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-4 md:grid-cols-4">
                  <div>
                    <label
                      htmlFor="tenant-admin-name"
                      className="mb-1 block text-[12px] text-[var(--mu)]"
                    >
                      Admin Full Name *
                    </label>
                    <Input
                      id="tenant-admin-name"
                      placeholder="Dr. Sana Tariq"
                      {...register('adminName')}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tenant-admin-username"
                      className="mb-1 block text-[12px] text-[var(--mu)]"
                    >
                      Admin Username *
                    </label>
                    <Input
                      id="tenant-admin-username"
                      placeholder="admin_edhi"
                      {...register('adminUsername')}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tenant-admin-email"
                      className="mb-1 block text-[12px] text-[var(--mu)]"
                    >
                      Admin Email *
                    </label>
                    <Input
                      id="tenant-admin-email"
                      type="email"
                      placeholder="admin@edhi-youth.org"
                      {...register('adminEmail')}
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="tenant-admin-password"
                      className="mb-1 block text-[12px] text-[var(--mu)]"
                    >
                      Initial Password *
                    </label>
                    <Input
                      id="tenant-admin-password"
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
        <Card className="overflow-hidden p-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--bd)] bg-[var(--bg)] px-4 py-2.5 text-[12px]">
            <span className="font-semibold text-[var(--mu)]">Export sections:</span>
            {EXPORT_SECTION_OPTIONS.map((opt) => (
              <label
                key={opt.key}
                className="flex cursor-pointer items-center gap-1.5 text-[var(--tx)] select-none"
              >
                <input
                  type="checkbox"
                  checked={selectedSections.includes(opt.key)}
                  onChange={() => toggleSection(opt.key)}
                  className="h-3.5 w-3.5 rounded border-[var(--bd)] accent-[var(--ac)]"
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>
          <div
            tabIndex={0}
            role="region"
            aria-label="Organizations table"
            className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-[var(--ac)]"
          >
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--bd)] bg-[var(--bg)] text-[12.5px] font-semibold text-[var(--mu)]">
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
                      className="border-b border-[var(--bd)] text-[13.5px] last:border-b-0 hover:bg-[var(--ac-soft)]"
                    >
                      <td className="px-4 py-3">
                        <div className="font-semibold text-[var(--tx)]">{t.name}</div>
                        {t.tagline && (
                          <div className="max-w-[260px] truncate text-[12px] text-[var(--mu)]">
                            {t.tagline}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-[12.5px] font-semibold text-[var(--ac)]">
                        {t.slug}
                      </td>
                      <td className="px-4 py-3 text-[var(--tx)]">{t.users_count}</td>
                      <td className="px-4 py-3 text-[var(--tx)]">{t.events_count}</td>
                      <td className="px-4 py-3 text-[var(--tx)]">{t.certificates_count}</td>
                      <td className="px-4 py-3">
                        {t.is_active ? (
                          <Badge variant="success">Active</Badge>
                        ) : (
                          <Badge variant="danger">Suspended</Badge>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[var(--mu)]">{formatDate(t.created_at)}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={exportingTenantId === t.id}
                            onClick={() => void handleExportTxt(t)}
                          >
                            <i
                              className={`bi ${
                                exportingTenantId === t.id
                                  ? 'bi-arrow-repeat animate-spin'
                                  : 'bi-filetype-txt'
                              }`}
                              aria-hidden="true"
                            />
                            {exportingTenantId === t.id ? 'Exporting...' : 'Export TXT'}
                          </Button>
                          <Link
                            href={`/admin/audit-logs?tenant=${encodeURIComponent(t.slug)}`}
                            className="inline-flex items-center gap-1 rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-1 text-[12px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac)]"
                          >
                            <i className="bi bi-journal-text" />
                            Audit Logs
                          </Link>
                          <Button
                            variant={t.is_active ? 'outline' : 'success'}
                            size="sm"
                            disabled={isReadOnly || toggleStatusMutation.isPending || isOwnTenant}
                            title={
                              isOwnTenant ? 'Cannot suspend your active session tenant' : undefined
                            }
                            onClick={() =>
                              toggleStatusMutation.mutate({ id: t.id, isActive: !t.is_active })
                            }
                          >
                            {t.is_active ? 'Suspend' : 'Activate'}
                          </Button>
                          {t.slug !== 'comsats-welfare' && (
                            <Button
                              variant="outlineDanger"
                              size="sm"
                              disabled={isReadOnly || deleteTenantMutation.isPending}
                              onClick={() => setDeleteTarget(t)}
                            >
                              <i className="bi bi-trash" aria-hidden="true" />
                              Delete
                            </Button>
                          )}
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

      <ConfirmDeleteDialog
        open={Boolean(deleteTarget)}
        title="Delete Organization Permanently"
        description={
          deleteTarget
            ? `Permanently delete "${deleteTarget.name}" (${deleteTarget.slug}) and all scoped data?`
            : ''
        }
        warning={
          deleteTarget
            ? `This will remove ${deleteTarget.users_count} user(s), ${deleteTarget.events_count} event(s), and ${deleteTarget.certificates_count} certificate(s). A PII-free summary row will be saved in Archive History.`
            : undefined
        }
        confirmText={deleteTarget?.slug}
        confirmLabel="Delete Organization"
        requireArchiveCheckbox
        archiveDownloaded={Boolean(deleteTarget && downloadedTenantIds[deleteTarget.id])}
        onDownloadArchive={() => {
          if (deleteTarget) void handleExportTxt(deleteTarget);
        }}
        isPending={deleteTenantMutation.isPending}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) deleteTenantMutation.mutate(deleteTarget);
        }}
      />
    </AdminShell>
  );
}
