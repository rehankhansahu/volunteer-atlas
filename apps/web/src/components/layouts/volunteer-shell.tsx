'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { DeveloperCredit } from '../developer-credit';
import { PlatformReadOnlyBanner } from '../platform-read-only-banner';
import { useAuth } from '../providers';
import { ThemeToggle } from '../theme-toggle';
import { NotificationBell } from '../volunteer/notification-bell';
import { SiteFooter } from './public-nav';

const NAV_ITEMS = [
  { href: '/volunteer/dashboard', label: 'Dashboard', icon: 'bi-house' },
  { href: '/volunteer/events', label: 'Available Events', icon: 'bi-calendar-event' },
  { href: '/volunteer/applications', label: 'My Applications', icon: 'bi-clipboard' },
  { href: '/volunteer/roles', label: 'My Roles', icon: 'bi-tag' },
  { href: '/volunteer/attendance', label: 'My Attendance', icon: 'bi-check2-square' },
  { href: '/volunteer/progress', label: 'Progress', icon: 'bi-bar-chart-steps' },
  { href: '/volunteer/check-in', label: 'QR Check-In', icon: 'bi-qr-code-scan' },
  { href: '/volunteer/certificates', label: 'My Certificates', icon: 'bi-award' },
];

export function VolunteerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, tenant, isLoading, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    if (!isLoading && !isLoggingOut && !user) {
      const search = typeof window !== 'undefined' ? window.location.search : '';
      const nextTarget = `${pathname}${search}`;
      const loginHref =
        pathname && pathname !== '/volunteer/dashboard'
          ? `/volunteer/login?next=${encodeURIComponent(nextTarget)}`
          : '/volunteer/login';
      router.replace(loginHref);
    } else if (
      !isLoading &&
      !isLoggingOut &&
      user &&
      user.role === 'VOLUNTEER' &&
      user.profileCompleted === false &&
      pathname !== '/volunteer/complete-profile'
    ) {
      const search = typeof window !== 'undefined' ? window.location.search : '';
      const nextTarget = `${pathname}${search}`;
      const cpHref =
        pathname && pathname !== '/volunteer/dashboard'
          ? `/volunteer/complete-profile?next=${encodeURIComponent(nextTarget)}`
          : '/volunteer/complete-profile';
      router.replace(cpHref);
    }
  }, [isLoading, isLoggingOut, pathname, user, router]);

  if (isLoading || !user) {
    return (
      <div className="mx-auto max-w-[1040px] space-y-4 p-6 md:p-10">
        <Skeleton className="h-12 w-full" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <Skeleton className="h-48 w-full" />
          <Skeleton className="h-48 w-full md:col-span-3" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh flex-col text-[var(--tx)]">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--bd)] bg-[var(--sf)]/90 px-5 py-3 backdrop-blur">
        <Link
          href="/volunteer/dashboard"
          className="flex min-w-0 items-center gap-2 text-[15px] font-bold tracking-[-0.02em] text-[var(--tx)] no-underline"
        >
          <Image src="/volunteer-atlas-mark.svg" alt="Volunteer Atlas" width={22} height={22} />
          <span>Volunteer Atlas</span>
          {tenant && (
            <span className="ml-1 truncate rounded-full border border-[var(--ac-border)] bg-[var(--ac-tint)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ac-text)]">
              {tenant.name}
            </span>
          )}
        </Link>

        <div className="flex items-center gap-2.5">
          <NotificationBell />
          <ThemeToggle />
          <span className="hidden text-[13px] text-[var(--mu)] md:inline">
            <i className="bi bi-person-circle mr-1" />
            <span className="font-medium text-[var(--tx)]">{user.name}</span>
          </span>
          <button
            type="button"
            onClick={async () => {
              setIsLoggingOut(true);
              await logout();
              router.replace('/');
            }}
            className="cursor-pointer rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-2.5 py-1.5 text-[12.5px] font-medium text-[var(--mu)] transition-colors hover:border-[var(--ac)] hover:text-[var(--ac-text)]"
          >
            <i className="bi bi-box-arrow-left mr-1" />
            Logout
          </button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <aside className="flex w-full shrink-0 flex-col border-b border-[var(--bd)] bg-[var(--sf)]/95 pt-3 md:sticky md:top-[53px] md:h-[calc(100dvh-53px)] md:w-[220px] md:border-r md:border-b-0">
          <div className="px-5 pt-2 pb-1.5 text-[10.5px] font-semibold tracking-[0.08em] text-[var(--mu)] uppercase">
            Menu
          </div>
          <nav className="flex flex-row overflow-x-auto md:flex-1 md:flex-col md:overflow-y-auto">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 border-l-3 px-5 py-2.5 text-[13.5px] font-medium whitespace-nowrap no-underline transition-colors ${
                    active
                      ? 'border-[var(--ac)] bg-[var(--ac-tint)] text-[var(--ac-text)]'
                      : 'border-transparent text-[var(--mu)] hover:bg-[var(--ac-soft)] hover:text-[var(--tx)]'
                  }`}
                >
                  <i className={`bi ${item.icon}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
          <div className="border-t border-[var(--bd)] px-5 py-2.5 md:mt-auto md:py-3.5">
            <DeveloperCredit compact />
          </div>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <main className="min-w-0 flex-1 p-5 md:p-7">
            <PlatformReadOnlyBanner className="mb-4 rounded-[10px]" />
            {children}
          </main>
          <SiteFooter variant="portal" />
        </div>
      </div>
    </div>
  );
}
