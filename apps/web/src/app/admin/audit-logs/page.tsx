'use client';

import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { EmptyState } from '@/components/clean-pro';
import { AdminShell } from '@/components/layouts/admin-shell';
import { useAuth } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody } from '@/components/ui/card';
import { Input, Select } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch, downloadProtectedFile } from '@/lib/api';
import type { AuditLogItem, PaginationMeta, TenantItem } from '@/lib/types';

interface AuditLogsResponse {
  data: AuditLogItem[];
  meta: PaginationMeta;
  availableActions: string[];
}

function AuditLogsContent() {
  const { user, tenant } = useAuth();
  const searchParams = useSearchParams();
  const initialTenantSlug = searchParams.get('tenant') ?? '';

  const [selectedTenantSlug, setSelectedTenantSlug] = useState(initialTenantSlug);
  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const isSuperAdmin = user?.role === 'SUPER_ADMIN';

  useEffect(() => {
    if (initialTenantSlug) {
      setSelectedTenantSlug(initialTenantSlug);
    } else if (tenant?.slug && !selectedTenantSlug) {
      setSelectedTenantSlug(tenant.slug);
    }
  }, [initialTenantSlug, tenant?.slug, selectedTenantSlug]);

  const { data: tenants = [] } = useQuery({
    queryKey: ['tenants', 'public'],
    enabled: Boolean(isSuperAdmin),
    queryFn: async () => {
      const res = await apiFetch<{ data: TenantItem[] }>('/tenants');
      return res.data;
    },
  });

  const effectiveTenantSlug = isSuperAdmin
    ? selectedTenantSlug || tenant?.slug || undefined
    : undefined;

  const queryParams = new URLSearchParams();
  queryParams.set('page', String(page));
  queryParams.set('limit', '20');
  if (search.trim()) queryParams.set('search', search.trim());
  if (actionFilter) queryParams.set('action', actionFilter);
  if (fromDate) queryParams.set('from', fromDate);
  if (toDate) queryParams.set('to', toDate);

  const queryString = queryParams.toString();

  const { data, isLoading } = useQuery({
    queryKey: ['audit-logs', effectiveTenantSlug ?? tenant?.slug, queryString],
    enabled: Boolean(user && user.role !== 'VOLUNTEER'),
    queryFn: async () =>
      apiFetch<AuditLogsResponse>(`/audit-logs?${queryString}`, {
        tenantSlug: effectiveTenantSlug,
      }),
  });

  const exportParams = new URLSearchParams();
  if (search.trim()) exportParams.set('search', search.trim());
  if (actionFilter) exportParams.set('action', actionFilter);
  if (fromDate) exportParams.set('from', fromDate);
  if (toDate) exportParams.set('to', toDate);

  const logs = data?.data ?? [];
  const meta = data?.meta;
  const actions = data?.availableActions ?? [];

  return (
    <AdminShell title="Security Audit Logs">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="m-0 text-[20px] font-bold text-[var(--tx)]">
            Security &amp; Activity Audit Logs
          </h5>
          <small className="text-[var(--mu)]">
            Tenant-scoped audit trail recorded via Apache Kafka &amp; PostgreSQL with request
            correlation IDs.
          </small>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            void downloadProtectedFile(
              `/audit-logs/export?${exportParams.toString()}`,
              `audit-logs-${effectiveTenantSlug ?? tenant?.slug ?? 'tenant'}.csv`,
              effectiveTenantSlug
            )
          }
        >
          <i className="bi bi-file-earmark-spreadsheet" />
          Export CSV
        </Button>
      </div>

      <Card spotlight={false} className="mb-5">
        <CardBody>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
            {isSuperAdmin && (
              <div>
                <label
                  htmlFor="audit-org-scope"
                  className="mb-1 block text-[11.5px] font-medium text-[var(--mu)]"
                >
                  Organization Scope
                </label>
                <Select
                  id="audit-org-scope"
                  value={selectedTenantSlug}
                  onChange={(e) => {
                    setSelectedTenantSlug(e.target.value);
                    setActionFilter('');
                    setPage(1);
                  }}
                >
                  {tenants.map((t) => (
                    <option key={t.id} value={t.slug}>
                      {t.name} ({t.slug})
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div className={isSuperAdmin ? '' : 'md:col-span-2'}>
              <label
                htmlFor="audit-search"
                className="mb-1 block text-[11.5px] font-medium text-[var(--mu)]"
              >
                Search
              </label>
              <Input
                id="audit-search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Actor, action, entity, x-request-id..."
              />
            </div>
            <div>
              <label
                htmlFor="audit-action-type"
                className="mb-1 block text-[11.5px] font-medium text-[var(--mu)]"
              >
                Action Type
              </label>
              <Select
                id="audit-action-type"
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">All Actions</option>
                {actions.map((act) => (
                  <option key={act} value={act}>
                    {act}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label
                htmlFor="audit-from-date"
                className="mb-1 block text-[11.5px] font-medium text-[var(--mu)]"
              >
                From Date
              </label>
              <Input
                id="audit-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setFromDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>
            <div>
              <label
                htmlFor="audit-to-date"
                className="mb-1 block text-[11.5px] font-medium text-[var(--mu)]"
              >
                To Date
              </label>
              <Input
                id="audit-to-date"
                type="date"
                value={toDate}
                onChange={(e) => {
                  setToDate(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </div>
        </CardBody>
      </Card>

      {isLoading ? (
        <Card className="p-5">
          <Skeleton className="h-44 w-full" />
        </Card>
      ) : logs.length === 0 ? (
        <EmptyState
          icon="bi-journal-text"
          title="No audit log entries match your filters"
          description="Try resetting search keywords, action filter, or date boundaries."
        />
      ) : (
        <Card className="overflow-hidden p-0">
          <div
            tabIndex={0}
            role="region"
            aria-label="Security audit logs table"
            className="overflow-x-auto focus-visible:outline-2 focus-visible:outline-[var(--ac)]"
          >
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[var(--bd)] bg-[var(--bg)] text-[12.5px] font-semibold text-[var(--mu)]">
                  <th className="px-4 py-3">Timestamp</th>
                  <th className="px-4 py-3">Action</th>
                  <th className="px-4 py-3">Entity</th>
                  <th className="px-4 py-3">Actor</th>
                  <th className="px-4 py-3">Request ID</th>
                  <th className="px-4 py-3">Details</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr
                    key={log.id}
                    className="border-b border-[var(--bd)] text-[13px] last:border-b-0 hover:bg-[var(--ac-soft)]"
                  >
                    <td className="px-4 py-3 whitespace-nowrap text-[var(--mu)]">
                      {new Date(log.created_at).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <Badge variant="subtle" className="font-mono">
                        {log.action}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-[var(--tx)]">
                      <span className="font-medium">{log.entity_type}</span>
                      {log.entity_id && (
                        <div className="font-mono text-[11px] text-[var(--mu)]">
                          {log.entity_id.slice(0, 8)}...
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-[var(--tx)]">
                        {log.actor_name ?? 'System / Worker'}
                      </div>
                      {log.actor_email && (
                        <div className="text-[11.5px] text-[var(--mu)]">{log.actor_email}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11.5px] text-[var(--mu)]">
                      {log.request_id ? `${log.request_id.slice(0, 12)}...` : '—'}
                    </td>
                    <td className="px-4 py-3 font-mono text-[11.5px] text-[var(--mu)]">
                      {Object.keys(log.metadata ?? {}).length > 0
                        ? JSON.stringify(log.metadata)
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {meta && meta.totalPages > 1 && (
            <div className="flex items-center justify-between border-t border-[var(--bd)] px-4 py-3 text-[12.5px] text-[var(--mu)]">
              <span>
                Page {meta.page} of {meta.totalPages} ({meta.total} entries)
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
        </Card>
      )}
    </AdminShell>
  );
}

export default function AdminAuditLogsPage() {
  return (
    <Suspense
      fallback={
        <AdminShell title="Security Audit Logs">
          <Skeleton className="h-44 w-full" />
        </AdminShell>
      }
    >
      <AuditLogsContent />
    </Suspense>
  );
}
