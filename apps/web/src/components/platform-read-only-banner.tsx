'use client';

import { usePlatformStatus } from './providers';

export function PlatformReadOnlyBanner({ className = '' }: { className?: string }) {
  const { isReadOnly } = usePlatformStatus();

  if (!isReadOnly) {
    return null;
  }

  return (
    <div
      role="status"
      className={`flex items-center justify-center gap-2 border border-[var(--warn-border)] bg-[var(--warn-tint)] px-4 py-2 text-[12.5px] font-medium text-[var(--warn-text)] ${className}`}
    >
      <i className="bi bi-lock-fill shrink-0" aria-hidden="true" />
      <span>
        Platform Read-Only Mode is active — browsing is available, while creating, editing, and
        deleting are temporarily disabled.
      </span>
    </div>
  );
}
