'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { useAuth } from '../providers';
import { ThemeToggle } from '../theme-toggle';

export function AdminShell({ title, children }: { title: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, tenant, isLoading, logout, liveNotice, clearNotice } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  useEffect(() => {
    if (!isLoading && !isLoggingOut) {
      if (!user) {
        router.replace('/admin/login');
      } else if (user.role === 'VOLUNTEER') {
        router.replace('/volunteer/dashboard');
      }
    }
  }, [isLoading, isLoggingOut, user, router]);

  if (isLoading || !user || user.role === 'VOLUNTEER') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-portal-base)] text-[var(--text-muted)]">
        Loading Volunteer Atlas Admin...
      </div>
    );
  }

  const navLinkClass = (href: string) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return `flex items-center gap-2.5 border-l-3 px-5 py-2.5 text-[13.5px] no-underline transition-all ${
      active
        ? 'border-[var(--sidebar-active-border)] bg-[var(--sidebar-active-bg)] text-[var(--sidebar-active)]'
        : 'border-transparent text-[var(--sidebar-link)] hover:bg-[var(--sidebar-link-hover-bg)] hover:text-[var(--sidebar-link-hover)]'
    }`;
  };

  return (
    <div className="min-h-screen bg-[var(--bg-portal-base)] text-[var(--text-primary)]">
      <aside className="border-b border-[var(--border)] bg-[var(--bg-sidebar)] md:fixed md:top-0 md:left-0 md:h-screen md:w-[230px] md:overflow-y-auto md:border-r md:border-b-0">
        <div className="flex items-center gap-2 border-b border-[var(--border)] px-5 py-4 text-[15px] font-bold text-[var(--text-primary)]">
          <Image src="/volunteer-atlas-mark.svg" alt="Volunteer Atlas" width={20} height={20} />
          <span>Volunteer Atlas</span>
        </div>

        {tenant && (
          <div className="border-b border-[var(--border)] px-5 py-2.5">
            <div className="text-[10px] font-semibold tracking-[1px] text-[var(--text-muted)] uppercase">
              Organization
            </div>
            <div className="truncate text-[12.5px] font-semibold text-[var(--accent)]">
              {tenant.name}
            </div>
          </div>
        )}

        <div className="px-5 pt-4 pb-1 text-[10px] font-semibold tracking-[1.2px] text-[var(--section-color)] uppercase">
          Main
        </div>
        <Link href="/admin/dashboard" className={navLinkClass('/admin/dashboard')}>
          <i className="bi bi-speedometer2" />
          Dashboard
        </Link>

        <div className="px-5 pt-4 pb-1 text-[10px] font-semibold tracking-[1.2px] text-[var(--section-color)] uppercase">
          Events
        </div>
        <Link href="/admin/events" className={navLinkClass('/admin/events')}>
          <i className="bi bi-calendar-event" />
          Manage Events
        </Link>

        <div className="px-5 pt-4 pb-1 text-[10px] font-semibold tracking-[1.2px] text-[var(--section-color)] uppercase">
          Volunteers
        </div>
        <Link href="/admin/volunteers" className={navLinkClass('/admin/volunteers')}>
          <i className="bi bi-person-lines-fill" />
          All Volunteers
        </Link>
        <Link href="/admin/applications" className={navLinkClass('/admin/applications')}>
          <i className="bi bi-clipboard-check" />
          Applications
        </Link>
        <Link href="/admin/roles" className={navLinkClass('/admin/roles')}>
          <i className="bi bi-tags" />
          Role Assignment
        </Link>
        <Link href="/admin/attendance" className={navLinkClass('/admin/attendance')}>
          <i className="bi bi-check2-square" />
          Attendance
        </Link>
        <Link href="/admin/certificates" className={navLinkClass('/admin/certificates')}>
          <i className="bi bi-award" />
          Certificates
        </Link>

        <div className="px-5 pt-4 pb-1 text-[10px] font-semibold tracking-[1.2px] text-[var(--section-color)] uppercase">
          Security
        </div>
        <Link href="/admin/audit-logs" className={navLinkClass('/admin/audit-logs')}>
          <i className="bi bi-journal-text" />
          Audit Logs
        </Link>

        {user.role === 'SUPER_ADMIN' && (
          <>
            <div className="px-5 pt-4 pb-1 text-[10px] font-semibold tracking-[1.2px] text-[var(--section-color)] uppercase">
              Platform
            </div>
            <Link href="/admin/super/tenants" className={navLinkClass('/admin/super/tenants')}>
              <i className="bi bi-buildings" />
              Organizations
            </Link>
          </>
        )}

        <div className="mt-5 border-t border-[var(--border)] px-5 py-4">
          <button
            type="button"
            onClick={async () => {
              setIsLoggingOut(true);
              await logout();
              router.replace('/');
            }}
            className="w-full cursor-pointer rounded-[6px] border border-[#ef4444]/40 bg-transparent px-3 py-1.5 text-[13px] font-medium text-[#ef4444] transition-colors hover:bg-[#ef4444]/10"
          >
            <i className="bi bi-box-arrow-left mr-1.5" />
            Logout
          </button>
        </div>
      </aside>

      <div className="md:ml-[230px]">
        <header className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border)] bg-[var(--bg-topbar)] px-6 py-3">
          <span className="text-[14px] font-semibold text-[var(--text-primary)]">{title}</span>
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <span className="text-[12px] text-[var(--text-muted)]">
              <i className="bi bi-shield-check mr-1 text-[var(--accent)]" />
              {user.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Organization Admin'}
            </span>
          </div>
        </header>

        <main className="p-5 md:p-7">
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
