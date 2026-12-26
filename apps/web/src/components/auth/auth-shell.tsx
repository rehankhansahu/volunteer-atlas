import type React from 'react';
import { SpotlightCard } from '@/components/clean-pro';
import { PublicFooter, PublicNav } from '@/components/layouts/public-nav';
import { cn } from '@/lib/utils';
import { AuthBrandPanel, type AuthPanelVariant } from './auth-brand-panel';

export function AuthShell({
  variant,
  hideAdminLink = false,
  cardClassName,
  contentClassName,
  children,
}: {
  variant: AuthPanelVariant;
  hideAdminLink?: boolean;
  cardClassName?: string;
  contentClassName?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col overflow-x-clip text-[var(--tx)]">
      <PublicNav compact hideAdminLink={hideAdminLink} />

      <main className="flex flex-1 items-center justify-center px-3 py-2 sm:px-5 sm:py-2.5">
        <SpotlightCard
          spotlight={false}
          className={cn(
            'grid w-full max-w-[1120px] grid-cols-1 p-0 shadow-[0_16px_40px_-20px_rgba(15,23,42,0.18)] md:grid-cols-12',
            cardClassName
          )}
        >
          <AuthBrandPanel variant={variant} />
          <div
            className={cn(
              'relative z-[6] flex flex-col justify-center rounded-b-[12px] border-t border-[var(--bd)]/50 bg-[var(--sf)] px-5 py-3.5 sm:px-8 sm:py-4 md:col-span-7 md:rounded-r-[12px] md:rounded-bl-none md:border-t-0 lg:px-10 lg:py-4',
              contentClassName
            )}
          >
            {children}
          </div>
        </SpotlightCard>
      </main>

      <PublicFooter compact />
    </div>
  );
}
