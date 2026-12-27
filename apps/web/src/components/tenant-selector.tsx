'use client';

import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Select } from '@/components/ui/input';
import { apiFetch } from '@/lib/api';
import type { TenantItem } from '@/lib/types';

export function TenantSelector({
  value,
  onChange,
  id = 'tenantSlug',
  compact = false,
}: {
  value: string;
  onChange: (slug: string) => void;
  id?: string;
  compact?: boolean;
}) {
  const { data: tenants = [], isLoading } = useQuery({
    queryKey: ['tenants'],
    staleTime: 60_000,
    queryFn: async () => {
      try {
        const edgeRes = await fetch('/api/public/tenants', { cache: 'force-cache' });
        if (edgeRes.ok) {
          const json = (await edgeRes.json()) as { data?: TenantItem[] };
          if (Array.isArray(json.data) && json.data.length > 0) {
            return json.data;
          }
        }
      } catch {
        // Fallback to direct API call below
      }
      const res = await apiFetch<{ data: TenantItem[] }>('/tenants', { skipAuthRefresh: true });
      return res.data;
    },
  });

  useEffect(() => {
    if (!value && tenants.length > 0) {
      onChange(tenants[0].slug);
    }
  }, [value, tenants, onChange]);

  return (
    <div>
      <label
        htmlFor={id}
        className={`block font-semibold text-[var(--tx)] ${
          compact ? 'mb-1 text-[12.5px]' : 'mb-1.5 text-[13px]'
        }`}
      >
        Organization
      </label>
      <Select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={isLoading}
        required
        className={compact ? 'h-10 px-3 text-[13.5px]' : 'h-11 px-3 text-[13.5px]'}
      >
        {isLoading ? (
          <option value="">Loading organizations...</option>
        ) : (
          tenants.map((t) => (
            <option key={t.id} value={t.slug}>
              {t.name} ({t.slug})
            </option>
          ))
        )}
      </Select>
    </div>
  );
}
