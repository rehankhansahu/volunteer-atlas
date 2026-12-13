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
    <div className="flex min-h-dvh flex-col overflow-x-clip text-[var(--tx)] lg:h-dvh">
      <PublicNav compact hideAdminLink={hideAdminLink} />

      <main className="flex min-h-0 flex-1 items-center justify-center px-3 py-3 sm:px-5 lg:py-2.5">
        <SpotlightCard
          spotlight={false}
          className={cn(
            'grid w-full max-w-[1080px] grid-cols-1 overflow-hidden p-0 shadow-[0_16px_40px_-20px_rgba(15,23,42,0.18)] md:grid-cols-12 lg:max-h-[calc(100dvh-112px)]',
            cardClassName
          )}
        >
          <AuthBrandPanel variant={variant} />
          <div
            className={cn(
              'relative z-[6] flex flex-col justify-center border-t border-[var(--bd)]/50 bg-[var(--sf)] px-5 py-4 sm:px-8 sm:py-5 md:col-span-7 md:border-t-0 lg:px-10 lg:py-[clamp(14px,2vh,28px)]',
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
