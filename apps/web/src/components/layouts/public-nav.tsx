'use client';

import Image from 'next/image';
import Link from 'next/link';
import { DeveloperCredit } from '../developer-credit';
import { PlatformReadOnlyBanner } from '../platform-read-only-banner';
import { ThemeToggle } from '../theme-toggle';

export function PublicNav({
  hideAdminLink = false,
  compact = false,
}: {
  hideAdminLink?: boolean;
  compact?: boolean;
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-[var(--bd)] bg-[var(--sf)]/90 backdrop-blur transition-colors">
      <nav
        className={`mx-auto flex max-w-[1140px] flex-wrap items-center justify-between gap-2 px-4 sm:px-5 ${
          compact ? 'py-2' : 'py-3.5'
        }`}
      >
        <Link
          href="/"
          className="flex items-center gap-2 text-[15.5px] font-bold tracking-[-0.02em] text-[var(--tx)] no-underline"
        >
          <Image
            src="/volunteer-atlas-mark.svg"
            alt="Volunteer Atlas"
            width={24}
            height={24}
            priority
          />
          <span>Volunteer Atlas</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <ThemeToggle />
          <Link
            href="/verify"
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 py-1.5 text-[13px] font-medium text-[var(--mu)] no-underline transition-colors hover:border-[var(--ac)] hover:bg-[var(--ac-tint)] hover:text-[var(--ac-text)]"
          >
            <i className="bi bi-patch-check" />
            <span className="hidden sm:inline">Verify</span>
          </Link>
          <Link
            href="/volunteer/login"
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3.5 py-1.5 text-[13.5px] font-medium text-[var(--tx)] no-underline transition-colors hover:border-[var(--ac)] hover:bg-[var(--ac-tint)] hover:text-[var(--ac-text)]"
          >
            <i className="bi bi-box-arrow-in-right" />
            <span className="hidden sm:inline">Login</span>
          </Link>
          <Link
            href="/volunteer/register"
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--tx)] px-3.5 py-1.5 text-[13.5px] font-semibold text-[var(--bg)] no-underline transition-all duration-150 hover:-translate-y-px hover:opacity-85 active:scale-[0.97]"
          >
            <i className="bi bi-person-plus" />
            <span className="hidden sm:inline">Register</span>
          </Link>
          {!hideAdminLink && (
            <Link
              href="/admin/login"
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 py-1.5 text-[12.5px] font-medium text-[var(--mu)] no-underline transition-colors hover:border-[var(--ac)] hover:bg-[var(--ac-tint)] hover:text-[var(--ac-text)]"
            >
              <i className="bi bi-shield-lock" />
              <span className="hidden sm:inline">Admin</span>
            </Link>
          )}
        </div>
      </nav>
      <PlatformReadOnlyBanner className="border-x-0 border-b-0" />
    </header>
  );
}

export function SiteFooter({
  variant = 'public',
  compact = false,
}: {
  variant?: 'public' | 'portal';
  compact?: boolean;
}) {
  if (variant === 'portal') {
    return (
      <footer className="mt-auto border-t border-[var(--bd)] bg-[var(--sf)]/85 px-5 py-4 md:px-7">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-[13.5px] text-[var(--mu)]">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--tx)]">
              <Image src="/volunteer-atlas-mark.svg" alt="Volunteer Atlas" width={18} height={18} />
              Volunteer Atlas
            </span>
            <span aria-hidden="true">&middot;</span>
            <span>&copy; {new Date().getFullYear()}</span>
            <span aria-hidden="true">&middot;</span>
            <DeveloperCredit />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[13px]">
            <Link
              href="/verify"
              className="text-[var(--mu)] no-underline transition-colors hover:text-[var(--ac-text)]"
            >
              Verify Certificate
            </Link>
          </div>
        </div>
      </footer>
    );
  }

  if (compact) {
    return (
      <footer className="mt-auto border-t border-[var(--bd)] bg-[var(--sf)] py-3">
        <div className="mx-auto flex max-w-[1140px] flex-wrap items-center justify-between gap-x-5 gap-y-1.5 px-4 text-[13.5px] text-[var(--mu)] sm:px-5">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--tx)]">
              <Image src="/volunteer-atlas-mark.svg" alt="Volunteer Atlas" width={18} height={18} />
              Volunteer Atlas
            </span>
            <span aria-hidden="true">&middot;</span>
            <span>&copy; {new Date().getFullYear()}</span>
            <span aria-hidden="true">&middot;</span>
            <DeveloperCredit />
          </div>
          <div className="flex flex-wrap items-center gap-4 text-[13.5px]">
            <Link
              href="/verify"
              className="text-[var(--mu)] no-underline transition-colors hover:text-[var(--ac-text)]"
            >
              Verify Certificate
            </Link>
            <Link
              href="/volunteer/login"
              className="text-[var(--mu)] no-underline transition-colors hover:text-[var(--ac-text)]"
            >
              Volunteer Portal
            </Link>
            <Link
              href="/admin/login"
              className="text-[var(--mu)] no-underline transition-colors hover:text-[var(--ac-text)]"
            >
              Admin Console
            </Link>
          </div>
        </div>
      </footer>
    );
  }

  return (
    <footer className="mt-auto border-t border-[var(--bd)] bg-[var(--sf)]/80 py-6">
      <div className="mx-auto flex max-w-[1140px] flex-wrap items-center justify-between gap-4 px-5 text-[13.5px] text-[var(--mu)]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 font-semibold text-[var(--tx)]">
            <Image src="/volunteer-atlas-mark.svg" alt="Volunteer Atlas" width={20} height={20} />
            <span>Volunteer Atlas</span>
            <span className="font-normal text-[var(--mu)]">
              &mdash; Multi-Tenant Volunteer Management
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span>&copy; {new Date().getFullYear()} Volunteer Atlas</span>
            <span aria-hidden="true">&middot;</span>
            <DeveloperCredit />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-5 text-[13.5px]">
          <Link
            href="/verify"
            className="text-[var(--mu)] no-underline transition-colors hover:text-[var(--ac-text)]"
          >
            Verify Certificate
          </Link>
          <Link
            href="/volunteer/login"
            className="text-[var(--mu)] no-underline transition-colors hover:text-[var(--ac-text)]"
          >
            Volunteer Portal
          </Link>
          <Link
            href="/admin/login"
            className="text-[var(--mu)] no-underline transition-colors hover:text-[var(--ac-text)]"
          >
            Admin Console
          </Link>
        </div>
      </div>
    </footer>
  );
}

export function PublicFooter({ compact = false }: { compact?: boolean }) {
  return <SiteFooter variant="public" compact={compact} />;
}
