'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../providers';
import { ThemeToggle } from '../theme-toggle';

const NAV_ITEMS = [
  { href: '/volunteer/dashboard', label: 'Dashboard', icon: 'bi-house' },
  { href: '/volunteer/events', label: 'Available Events', icon: 'bi-calendar-event' },
  { href: '/volunteer/applications', label: 'My Applications', icon: 'bi-clipboard' },
  { href: '/volunteer/roles', label: 'My Roles', icon: 'bi-tag' },
  { href: '/volunteer/attendance', label: 'My Attendance', icon: 'bi-check2-square' },
  { href: '/volunteer/check-in', label: 'QR Check-In', icon: 'bi-qr-code-scan' },
  { href: '/volunteer/certificates', label: 'My Certificates', icon: 'bi-award' },
];

export function VolunteerShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, tenant, isLoading, logout, liveNotice, clearNotice } = useAuth();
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
    }
  }, [isLoading, isLoggingOut, pathname, user, router]);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-portal-base)] text-[var(--text-muted)]">
        Loading Volunteer Atlas...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-portal-base)] text-[var(--text-primary)]">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg-topbar)] px-6 py-3">
        <Link
          href="/volunteer/dashboard"
          className="flex items-center gap-2 text-[15px] font-bold text-[var(--text-primary)] no-underline"
        >
          <Image src="/volunteer-atlas-mark.svg" alt="Volunteer Atlas" width={22} height={22} />
          <span>Volunteer Atlas</span>
          {tenant && (
            <span className="ml-1 rounded-full border border-[var(--accent-border)] bg-[var(--accent-light)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
              {tenant.name}
            </span>
          )}
        </Link>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <span className="hidden text-[13px] text-[var(--text-muted)] md:inline">
            <i className="bi bi-person-circle mr-1" />
            <span className="text-[var(--text-sub)]">{user.name}</span>
          </span>
          <button
            type="button"
            onClick={async () => {
              setIsLoggingOut(true);
              await logout();
              router.replace('/');
            }}
            className="cursor-pointer rounded-[6px] border border-[var(--border)] bg-transparent px-2.5 py-1 text-[12px] text-[var(--text-sub)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            <i className="bi bi-box-arrow-left mr-1" />
            Logout
          </button>
        </div>
      </header>

      <div className="flex min-h-[calc(100vh-49px)] flex-col md:flex-row">
        <aside className="w-full shrink-0 border-b border-[var(--border)] bg-[var(--bg-sidebar)] pt-3 md:sticky md:top-[49px] md:h-[calc(100vh-49px)] md:w-[210px] md:border-r md:border-b-0">
          <div className="px-5 pt-2 pb-1 text-[10px] font-semibold tracking-[1.2px] text-[var(--section-color)] uppercase">
            Menu
          </div>
          <nav className="flex flex-row overflow-x-auto md:flex-col">
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex items-center gap-2.5 border-l-3 px-5 py-2.5 text-[13.5px] whitespace-nowrap no-underline transition-all ${
                    active
                      ? 'border-[var(--sidebar-active-border)] bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active)]'
                      : 'border-transparent text-[var(--sidebar-link)] hover:bg-[var(--sidebar-link-hover-bg)] hover:text-[var(--sidebar-link-hover)]'
                  }`}
                >
                  <i className={`bi ${item.icon}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </aside>

        <main className="flex-1 p-5 md:p-7">
          {liveNotice && (
            <div className="mb-4 flex items-center justify-between rounded-[8px] border border-[#6366f1]/25 bg-[#6366f1]/10 px-4 py-2.5 text-[13px] text-[var(--accent)]">
              <span>
                <i className="bi bi-broadcast mr-2" />
                {liveNotice}
              </span>
              <button
                type="button"
                onClick={clearNotice}
                className="cursor-pointer text-xs opacity-70 hover:opacity-100"
              >
                ✕
              </button>
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
