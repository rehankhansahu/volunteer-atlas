'use client';

import Image from 'next/image';
import type React from 'react';
import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils';

export type AuthPanelVariant = 'volunteer' | 'admin' | 'superadmin' | 'verify' | 'callback';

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
    portalLabel: 'Organization Portal',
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
        badge: 'Audit & Certificates',
        title: 'Certificates & Security Logs',
        description:
          'Issue Kafka PDF certificates, automate Telegram alerts, and review tenant-scoped security audit logs.',
        icon: 'bi-shield-check',
      },
    ],
  },
  superadmin: {
    portalLabel: 'Platform SuperAdmin',
    slides: [
      {
        badge: 'Multi-Tenant Control',
        title: 'Approve & Govern Organizations',
        description:
          'Review new organization onboarding requests, activate verified tenants, and manage platform access.',
        icon: 'bi-buildings',
      },
      {
        badge: 'Platform Safety',
        title: 'Read-Only Mode & Audit Trail',
        description:
          'Toggle global Read-Only maintenance mode and inspect cross-tenant security audit logs anytime.',
        icon: 'bi-shield-lock',
      },
      {
        badge: 'Zero-Trust Access',
        title: 'Isolated Governance Console',
        description:
          'Protected by Redis rate limiting, account lockout, and strict single-account platform isolation.',
        icon: 'bi-key',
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
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    setActiveIndex(0);
  }, [variant]);

  useEffect(() => {
    if (typeof window === 'undefined' || isPaused) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 5000);

    return () => window.clearInterval(timer);
  }, [slides.length, isPaused]);

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (e.pointerType === 'touch') return;
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty('--x', `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty('--y', `${e.clientY - rect.top}px`);
  };

  const currentSlide = slides[activeIndex] ?? slides[0];
  const slideCounter = `${String(activeIndex + 1).padStart(2, '0')} / ${String(slides.length).padStart(2, '0')}`;

  return (
    <aside
      aria-label="Volunteer Atlas highlights"
      onPointerMove={handlePointerMove}
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          setIsPaused(false);
        }
      }}
      className="spotlight auth-brand-surface relative flex flex-col rounded-t-[12px] border-b border-[var(--bd)] px-5 py-5 md:col-span-5 md:rounded-l-[12px] md:rounded-tr-none md:border-r md:border-b-0 md:px-7 md:py-7"
    >
      {/* Soft radial ambient gradient orbs strictly inside panel bounds */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden rounded-t-[12px] md:rounded-l-[12px] md:rounded-tr-none"
      >
        <div className="auth-orb auth-orb-a absolute top-6 right-4 hidden h-40 w-40 md:block" />
        <div className="auth-orb auth-orb-b absolute bottom-8 left-4 hidden h-32 w-32 md:block" />
      </div>

      {/* Sticky inner wrapper keeps branding visible when tall forms scroll */}
      <div className="relative z-10 flex h-full flex-col justify-center gap-6 md:sticky md:top-6 md:h-auto md:my-auto">
        {/* Brand identity block (doubles as sleek compact mobile header strip) */}
        <div className="flex items-center justify-between gap-3 md:block">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[11px] border border-[var(--ac-border)] bg-[var(--sf)] shadow-xs">
              <Image
                src="/volunteer-atlas-mark.svg"
                alt="Volunteer Atlas"
                width={24}
                height={24}
                priority
              />
            </div>
            <div>
              <div className="text-[18px] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
                Volunteer Atlas
              </div>
              <p className="m-0 text-[12px] leading-snug text-[var(--mu)] md:hidden">
                A Smart Multi-Tenant Volunteer Management Platform
              </p>
            </div>
          </div>

          <span className="inline-flex shrink-0 items-center rounded-[7px] border border-[var(--ac-border)] bg-[var(--sf)] px-2.5 py-1 text-[11.5px] font-semibold text-[var(--ac-text)] md:mt-3.5">
            {portalLabel}
          </span>

          <p className="mt-2.5 hidden max-w-[300px] text-[13.5px] leading-relaxed text-[var(--mu)] md:block">
            A Smart Multi-Tenant Volunteer Management Platform
          </p>
        </div>

        {/* Interactive Highlight Slide Carousel */}
        <div className="hidden flex-col md:flex">
          <div
            key={currentSlide.title}
            className="auth-slide-enter rounded-[12px] border border-[var(--ac-border)] bg-[var(--sf)] p-4.5 shadow-[0_8px_24px_-14px_rgba(15,23,42,0.18)]"
          >
            <div className="mb-2.5 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-[14px] text-white shadow-xs"
                  style={{
                    background: 'linear-gradient(135deg, var(--ac), var(--ac-hover))',
                  }}
                >
                  <i className={`bi ${currentSlide.icon}`} aria-hidden="true" />
                </span>
                <span className="text-[11px] font-semibold tracking-wider text-[var(--ac-text)] uppercase">
                  {currentSlide.badge}
                </span>
              </div>
              <span className="font-mono text-[11px] font-semibold text-[var(--mu)]">
                {slideCounter}
              </span>
            </div>

            <h2 className="mb-1 text-[16px] leading-snug font-bold tracking-[-0.02em] text-[var(--tx)]">
              {currentSlide.title}
            </h2>
            <p className="mb-3 text-[13px] leading-relaxed text-[var(--mu)]">
              {currentSlide.description}
            </p>

            <div className="auth-slide-progress-track" aria-hidden="true">
              <span
                className={cn('auth-slide-progress-fill', isPaused && 'auth-slide-progress-paused')}
              />
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Platform highlights"
            className="mt-3.5 flex items-center justify-center gap-2"
          >
            {slides.map((slide, index) => {
              const isActive = index === activeIndex;
              return (
                <button
                  key={slide.title}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={`Slide ${index + 1} of ${slides.length}`}
                  onClick={() => setActiveIndex(index)}
                  className="flex h-6 cursor-pointer items-center justify-center border-0 bg-transparent px-0.5"
                >
                  <span
                    className={cn(
                      'block h-2 rounded-full transition-[width,background-color] duration-200',
                      isActive
                        ? 'w-[26px] bg-[var(--ac)]'
                        : 'w-2 bg-[color-mix(in_srgb,var(--mu)_45%,var(--bd))] hover:bg-[var(--mu)]'
                    )}
                  />
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
