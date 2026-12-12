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
}: {
  value: string;
  onChange: (slug: string) => void;
  id?: string;
}) {
  const { data: tenants = [], isLoading } = useQuery({
    queryKey: ['tenants'],
    queryFn: async () => {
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
      <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-[var(--text-sub)]">
        Organization
      </label>
      <Select
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={isLoading}
        required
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
