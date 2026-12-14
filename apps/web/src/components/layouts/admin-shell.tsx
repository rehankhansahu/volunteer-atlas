'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { Skeleton } from '@/components/ui/skeleton';
import { DeveloperCredit } from '../developer-credit';
import { useAuth } from '../providers';
import { ThemeToggle } from '../theme-toggle';
import { SiteFooter } from './public-nav';

const READONLY_STORAGE_KEY = 'va_superadmin_readonly';

export function AdminShell({ title, children }: { title: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, tenant, isLoading, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [readOnlyMode, setReadOnlyMode] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      setReadOnlyMode(window.sessionStorage.getItem(READONLY_STORAGE_KEY) === '1');
    } catch {
      setReadOnlyMode(false);
    }
  }, []);

  const toggleReadOnlyMode = () => {
    const next = !readOnlyMode;
    setReadOnlyMode(next);
    if (typeof window !== 'undefined') {
      try {
        if (next) {
          window.sessionStorage.setItem(READONLY_STORAGE_KEY, '1');
        } else {
          window.sessionStorage.removeItem(READONLY_STORAGE_KEY);
        }
      } catch {
        // ignore storage errors
      }
    }
  };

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
      <div className="mx-auto max-w-[1140px] space-y-4 p-6 md:p-10">
        <Skeleton className="h-12 w-full" />
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <Skeleton className="h-60 w-full" />
          <Skeleton className="h-60 w-full md:col-span-3" />
        </div>
      </div>
    );
  }

  const navLinkClass = (href: string) => {
    const active = pathname === href || pathname.startsWith(`${href}/`);
    return `flex items-center gap-2.5 border-l-3 px-5 py-2.5 text-[13.5px] font-medium whitespace-nowrap no-underline transition-colors ${
      active
        ? 'border-[var(--ac)] bg-[var(--ac-tint)] text-[var(--ac-text)]'
        : 'border-transparent text-[var(--mu)] hover:bg-[var(--ac-soft)] hover:text-[var(--tx)]'
    }`;
  };

  return (
    <div className="flex min-h-dvh flex-col text-[var(--tx)] md:block">
      <aside className="flex flex-col border-b border-[var(--bd)] bg-[var(--sf)] md:fixed md:top-0 md:left-0 md:h-dvh md:w-[232px] md:border-r md:border-b-0">
        <div className="flex items-center gap-2 border-b border-[var(--bd)] px-5 py-4 text-[15px] font-bold tracking-[-0.02em] text-[var(--tx)]">
          <Image src="/volunteer-atlas-mark.svg" alt="Volunteer Atlas" width={20} height={20} />
          <span>Volunteer Atlas</span>
        </div>

        {tenant && (
          <div className="border-b border-[var(--bd)] px-5 py-2.5">
            <div className="text-[10px] font-semibold tracking-[0.08em] text-[var(--mu)] uppercase">
              Organization
            </div>
            <div className="truncate text-[12.5px] font-semibold text-[var(--ac-text)]">
              {tenant.name}
            </div>
          </div>
        )}

        <nav className="flex flex-row overflow-x-auto md:block md:flex-1 md:overflow-y-auto">
          <div className="hidden px-5 pt-4 pb-1 text-[10px] font-semibold tracking-[0.08em] text-[var(--mu)] uppercase md:block">
            Main
          </div>
          <Link href="/admin/dashboard" className={navLinkClass('/admin/dashboard')}>
            <i className="bi bi-speedometer2" />
            Dashboard
          </Link>

          <div className="hidden px-5 pt-4 pb-1 text-[10px] font-semibold tracking-[0.08em] text-[var(--mu)] uppercase md:block">
            Events
          </div>
          <Link href="/admin/events" className={navLinkClass('/admin/events')}>
            <i className="bi bi-calendar-event" />
            Manage Events
          </Link>

          <div className="hidden px-5 pt-4 pb-1 text-[10px] font-semibold tracking-[0.08em] text-[var(--mu)] uppercase md:block">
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

          <div className="hidden px-5 pt-4 pb-1 text-[10px] font-semibold tracking-[0.08em] text-[var(--mu)] uppercase md:block">
            Security
          </div>
          <Link href="/admin/audit-logs" className={navLinkClass('/admin/audit-logs')}>
            <i className="bi bi-journal-text" />
            Audit Logs
          </Link>

          {user.role === 'SUPER_ADMIN' && (
            <>
              <div className="hidden px-5 pt-4 pb-1 text-[10px] font-semibold tracking-[0.08em] text-[var(--mu)] uppercase md:block">
                Platform
              </div>
              <Link href="/admin/super/tenants" className={navLinkClass('/admin/super/tenants')}>
                <i className="bi bi-buildings" />
                Organizations
              </Link>
            </>
          )}
        </nav>

        <div className="border-t border-[var(--bd)] px-5 py-3 md:mt-auto">
          <button
            type="button"
            onClick={async () => {
              setIsLoggingOut(true);
              if (typeof window !== 'undefined') {
                try {
                  window.sessionStorage.removeItem(READONLY_STORAGE_KEY);
                } catch {
                  // ignore storage errors
                }
              }
              await logout();
              router.replace('/');
            }}
            className="w-full cursor-pointer rounded-[8px] border border-[var(--err-border)] bg-[var(--sf)] px-3 py-1.5 text-[13px] font-medium text-[var(--err-text)] transition-colors hover:bg-[var(--err-tint)]"
          >
            <i className="bi bi-box-arrow-left mr-1.5" />
            Logout
          </button>
          <DeveloperCredit compact className="mt-2.5 text-center md:text-left" />
        </div>
      </aside>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col md:min-h-dvh md:ml-[232px]">
        <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--bd)] bg-[var(--sf)]/90 px-6 py-3 backdrop-blur">
          <span className="text-[14px] font-semibold tracking-[-0.015em] text-[var(--tx)]">
            {title}
          </span>
          <div className="flex items-center gap-2.5">
            {user.role === 'SUPER_ADMIN' && (
              <button
                type="button"
                onClick={toggleReadOnlyMode}
                aria-pressed={readOnlyMode}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition-colors ${
                  readOnlyMode
                    ? 'border-[var(--ac)] bg-[var(--ac-tint)] text-[var(--ac-text)]'
                    : 'border-[var(--bd)] bg-[var(--sf)] text-[var(--mu)] hover:text-[var(--tx)]'
                }`}
              >
                <i className={`bi ${readOnlyMode ? 'bi-eye-fill' : 'bi-eye'}`} aria-hidden="true" />
                <span>{readOnlyMode ? 'Read-Only On' : 'Read-Only'}</span>
              </button>
            )}
            <ThemeToggle />
            <span className="text-[12px] text-[var(--mu)]">
              <i className="bi bi-shield-check mr-1 text-[var(--ac-text)]" />
              {user.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Organization Admin'}
            </span>
          </div>
        </header>

        <main className="min-w-0 flex-1 p-5 md:p-7">
          {user.role === 'SUPER_ADMIN' && readOnlyMode && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-[var(--ac)]/40 bg-[var(--ac-tint)] px-3.5 py-2 text-[12.5px] text-[var(--ac-text)]">
              <span className="flex items-center gap-2 font-medium">
                <i className="bi bi-eye-fill" aria-hidden="true" />
                Read-Only Inspection Mode is active — auditing platform views safely.
              </span>
              <button
                type="button"
                onClick={toggleReadOnlyMode}
                className="cursor-pointer text-[12px] font-semibold underline hover:opacity-80"
              >
                Disable
              </button>
            </div>
          )}
          {children}
        </main>
        <SiteFooter variant="portal" />
      </div>
    </div>
  );
}
