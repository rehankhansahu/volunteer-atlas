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
  variant = 'default',
  compact = false,
}: {
  value: string;
  onChange: (slug: string) => void;
  id?: string;
  variant?: 'default' | 'underline';
  compact?: boolean;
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
      <label
        htmlFor={id}
        className={`block font-medium text-[var(--mu)] ${
          compact ? 'mb-0.5 text-[12px]' : 'mb-1.5 text-[13px]'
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
        className={
          variant === 'underline'
            ? 'auth-underline-input rounded-t-[6px] rounded-b-none border-x-0 border-t-0 border-b-[1.5px] px-0.5 py-1.5 text-[13.5px] focus:ring-0'
            : undefined
        }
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
