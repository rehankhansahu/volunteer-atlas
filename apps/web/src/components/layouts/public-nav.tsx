'use client';

import Image from 'next/image';
import Link from 'next/link';
import { ThemeToggle } from '../theme-toggle';

export function PublicNav({ hideAdminLink = false }: { hideAdminLink?: boolean }) {
  return (
    <nav className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg-nav)] py-3.5 transition-colors">
      <div className="mx-auto flex max-w-[1140px] flex-wrap items-center justify-between gap-2 px-4">
        <Link
          href="/"
          className="flex items-center gap-2 text-[16px] font-bold text-[var(--text-primary)] no-underline"
        >
          <Image
            src="/volunteer-atlas-mark.svg"
            alt="Volunteer Atlas"
            width={26}
            height={26}
            priority
          />
          <span>Volunteer Atlas</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <ThemeToggle />
          <Link
            href="/verify"
            className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--border)] bg-transparent px-3 py-1.5 text-[13px] font-medium text-[var(--text-sub)] no-underline transition-all hover:border-[var(--accent)] hover:bg-[var(--accent-light)] hover:text-[var(--accent)]"
          >
            <i className="bi bi-patch-check" />
            <span className="hidden sm:inline">Verify</span>
          </Link>
          <Link
            href="/volunteer/login"
            className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--btn-outline-border)] bg-transparent px-3.5 py-1.5 text-[13.5px] font-medium text-[var(--btn-outline-color)] no-underline transition-all hover:border-[var(--accent)] hover:bg-[var(--accent-light)] hover:text-[var(--accent)]"
          >
            <i className="bi bi-box-arrow-in-right" />
            <span className="hidden sm:inline">Login</span>
          </Link>
          <Link
            href="/volunteer/register"
            className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--accent)] bg-[var(--accent)] px-3.5 py-1.5 text-[13.5px] font-medium text-white no-underline transition-all hover:border-[var(--accent-hover)] hover:bg-[var(--accent-hover)]"
          >
            <i className="bi bi-person-plus" />
            <span className="hidden sm:inline">Register</span>
          </Link>
          {!hideAdminLink && (
            <Link
              href="/admin/login"
              className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--border)] bg-transparent px-3 py-1.5 text-[12.5px] font-medium text-[var(--text-muted)] no-underline transition-all hover:border-[var(--accent)] hover:bg-[var(--accent-light)] hover:text-[var(--accent)]"
            >
              <i className="bi bi-shield-lock" />
              <span className="hidden sm:inline">Admin</span>
            </Link>
          )}
        </div>
      </div>
    </nav>
  );
}
