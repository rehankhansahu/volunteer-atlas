'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

export type AuthPanelVariant = 'volunteer' | 'admin' | 'verify' | 'callback';

interface BrandSlide {
  badge: string;
  title: string;
  description: string;
  icon: string;
}

const PANEL_CONTENT: Record<
  AuthPanelVariant,
  {
    portalLabel: string;
    slides: BrandSlide[];
  }
> = {
  volunteer: {
    portalLabel: 'Volunteer Portal',
    slides: [
      {
        badge: 'Multi-Tenant Events',
        title: 'Discover & Apply in Seconds',
        description:
          'Browse curated events isolated cleanly inside your organization workspace and apply in one click.',
        icon: 'bi-calendar2-check',
      },
      {
        badge: 'Real-Time Sync',
        title: 'Live Status & QR Check-In',
        description:
          'Track application approvals, assigned shift roles, and live attendance updates via Socket.IO.',
        icon: 'bi-qr-code-scan',
      },
      {
        badge: 'Async Credentials',
        title: 'Verifiable PDF Certificates',
        description:
          'Receive tamper-proof participation certificates with QR verification codes once marked present.',
        icon: 'bi-award',
      },
    ],
  },
  admin: {
    portalLabel: 'Organization & SuperAdmin',
    slides: [
      {
        badge: 'Tenant Operations',
        title: 'Manage Events & Volunteers',
        description:
          'Publish events, approve applications, and assign volunteer roles cleanly inside your organization.',
        icon: 'bi-kanban',
      },
      {
        badge: 'Live Attendance',
        title: 'Bulk Marking & QR Passes',
        description:
          'Run fast event QR check-ins or mark bulk attendance with real-time dashboard updates and JSON-RPC.',
        icon: 'bi-check2-circle',
      },
      {
        badge: 'SuperAdmin Governance',
        title: 'Tenants, Certificates & Audit Logs',
        description:
          'Issue Kafka PDF certificates, onboard new organizations, and export tenant-scoped security audit logs.',
        icon: 'bi-shield-check',
      },
    ],
  },
  verify: {
    portalLabel: 'Public Verification',
    slides: [
      {
        badge: 'Open Authenticity',
        title: 'Instant Zero-Login Lookup',
        description:
          'Confirm any Volunteer Atlas certificate immediately using its unique verification code.',
        icon: 'bi-patch-check',
      },
      {
        badge: 'QR Embedded PDFs',
        title: 'Direct Scan & Cross-Check',
        description:
          'Every PDF issued through our Kafka pipeline embeds a unique QR link to this verification portal.',
        icon: 'bi-qr-code',
      },
      {
        badge: 'Privacy Preserved',
        title: 'Zero PII Leakage Guarantee',
        description:
          'Public verification exposes only official organization, event, venue, department, and issue dates.',
        icon: 'bi-lock',
      },
    ],
  },
  callback: {
    portalLabel: 'OAuth 2.0 Verification',
    slides: [
      {
        badge: 'Google Identity',
        title: 'Tenant-Scoped OAuth Handshake',
        description:
          'Validating your one-time Google authorization grant within your selected organization.',
        icon: 'bi-google',
      },
      {
        badge: 'Token Rotation',
        title: 'Protected Cookie Sessions',
        description:
          'Securing short-lived access claims alongside rotating HttpOnly, SameSite=Strict refresh tokens.',
        icon: 'bi-shield-lock',
      },
      {
        badge: 'Smart Routing',
        title: 'Role-Aware Portal Redirect',
        description:
          'Routing Volunteers and Organization Admins directly to their dedicated workspace views.',
        icon: 'bi-arrow-right-circle',
      },
    ],
  },
};

export function AuthBrandPanel({ variant }: { variant: AuthPanelVariant }) {
  const { portalLabel, slides } = PANEL_CONTENT[variant];
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    setActiveIndex(0);
  }, [variant]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 4500);

    return () => window.clearInterval(timer);
  }, [slides.length]);

  const currentSlide = slides[activeIndex] ?? slides[0];

  return (
    <aside
      aria-label="Volunteer Atlas highlights"
      className="auth-brand-surface relative flex flex-col justify-between overflow-hidden border-b border-[var(--bd)] px-5 py-3.5 md:col-span-5 md:border-r md:border-b-0 md:px-7 md:py-[clamp(18px,2.8vh,32px)]"
    >
      {/* Subtle Clean Pro floating geometric accents (transform/opacity only, hidden on <=768px & reduced-motion) */}
      <div
        aria-hidden="true"
        className="auth-float-a pointer-events-none absolute top-14 -right-8 hidden h-28 w-28 rounded-[18px] border border-[var(--ac-border)] bg-[var(--sf)]/70 md:block"
      />
      <div
        aria-hidden="true"
        className="auth-float-b pointer-events-none absolute right-10 bottom-20 hidden h-14 w-14 rounded-full border border-[var(--ac-border)] bg-[var(--sf)]/80 md:block"
      />

      {/* Top brand block (also serves as compact mobile header strip) */}
      <div className="relative z-10 flex items-center justify-between gap-3 md:block">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-[var(--bd)] bg-[var(--sf)]">
            <Image
              src="/volunteer-atlas-mark.svg"
              alt="Volunteer Atlas"
              width={22}
              height={22}
              priority
            />
          </div>
          <div>
            <div className="text-[16px] leading-tight font-bold tracking-[-0.02em] text-[var(--tx)]">
              Volunteer Atlas
            </div>
            <p className="m-0 text-[11.5px] leading-snug text-[var(--mu)] md:hidden">
              A Smart Multi-Tenant Volunteer Management Platform
            </p>
          </div>
        </div>

        <span className="inline-flex shrink-0 items-center rounded-[6px] border border-[var(--ac-border)] bg-[var(--sf)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ac-text)] md:mt-3">
          {portalLabel}
        </span>

        <p className="mt-2.5 hidden text-[13px] leading-relaxed text-[var(--mu)] md:block">
          A Smart Multi-Tenant Volunteer Management Platform
        </p>
      </div>

      {/* Desktop highlight carousel inspired by Lovebirds bottom slider */}
      <div className="relative z-10 mt-5 hidden flex-col justify-end md:flex">
        <div className="rounded-[12px] border border-[var(--bd)] bg-[var(--sf)] p-4">
          <div className="mb-2 flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] border border-[var(--ac-border)] bg-[var(--ac-tint)] text-[14px] text-[var(--ac-text)]">
              <i className={`bi ${currentSlide.icon}`} />
            </span>
            <span className="text-[11px] font-semibold tracking-wider text-[var(--ac-text)] uppercase">
              {currentSlide.badge}
            </span>
          </div>
          <h2 className="mb-1 text-[16px] leading-snug font-bold tracking-[-0.02em] text-[var(--tx)]">
            {currentSlide.title}
          </h2>
          <p className="m-0 text-[12.5px] leading-relaxed text-[var(--mu)]">
            {currentSlide.description}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Platform highlights"
          className="mt-3.5 flex items-center justify-center gap-1.5"
        >
          {slides.map((slide, index) => {
            const isActive = index === activeIndex;
            return (
              <button
                key={slide.title}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-label={`Highlight ${index + 1}: ${slide.title}`}
                onClick={() => setActiveIndex(index)}
                className="flex h-5 cursor-pointer items-center justify-center border-0 bg-transparent px-0.5"
              >
                <span
                  className={cn(
                    'block h-1.5 rounded-full transition-all duration-200',
                    isActive ? 'w-6 bg-[var(--ac)]' : 'w-1.5 bg-[var(--bd)] hover:bg-[var(--mu)]'
                  )}
                />
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
