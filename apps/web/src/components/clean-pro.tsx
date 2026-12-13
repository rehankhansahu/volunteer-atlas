'use client';

import React, { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export interface SpotlightCardProps extends React.HTMLAttributes<HTMLDivElement> {
  spotlight?: boolean;
}

export function SpotlightCard({
  className,
  spotlight = true,
  children,
  onPointerMove,
  ...props
}: SpotlightCardProps) {
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (spotlight && e.pointerType !== 'touch') {
      const rect = e.currentTarget.getBoundingClientRect();
      e.currentTarget.style.setProperty('--x', `${e.clientX - rect.left}px`);
      e.currentTarget.style.setProperty('--y', `${e.clientY - rect.top}px`);
    }
    onPointerMove?.(e);
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      className={cn(
        spotlight ? 'spotlight' : 'no-spotlight',
        'rounded-[12px] border border-[var(--bd)] bg-[var(--sf)] p-5',
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}

export function AnimatedCounter({
  value,
  durationMs = 1300,
  className,
}: {
  value: number;
  durationMs?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [display, setDisplay] = useState<number>(value);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion || value <= 0) {
      setDisplay(value);
      return;
    }

    let rafId = 0;
    let started = false;

    const startAnimation = () => {
      if (started) return;
      started = true;
      const startTime = performance.now();
      const step = (now: number) => {
        const progress = Math.min((now - startTime) / durationMs, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplay(Math.round(value * eased));
        if (progress < 1) {
          rafId = window.requestAnimationFrame(step);
        }
      };
      rafId = window.requestAnimationFrame(step);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          startAnimation();
        }
      },
      { threshold: 0.25 }
    );

    observer.observe(el);
    return () => {
      observer.disconnect();
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [value, durationMs]);

  return (
    <span ref={ref} className={className}>
      {display.toLocaleString()}
    </span>
  );
}

export function ProgressBar({ percent, className }: { percent: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const clamped = Math.max(0, Math.min(100, percent));
  const [width, setWidth] = useState<number>(0);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setWidth(clamped);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          setWidth(clamped);
        }
      },
      { threshold: 0.2 }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [clamped]);

  return (
    <div ref={ref} className={cn('bar', className)}>
      <span className="bar-fill" style={{ width: `${width}%` }} />
    </div>
  );
}

export function LiveToast({
  message,
  onDismiss,
}: {
  message: string | null;
  onDismiss?: () => void;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('va-toast flex items-center gap-2', message ? 'show' : '')}
    >
      <span className="va-dot" aria-hidden="true" />
      <span className="flex-1">{message ?? ''}</span>
      {message && onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="cursor-pointer border-0 bg-transparent px-1 text-[12px] text-[var(--mu)] transition-opacity hover:text-[var(--tx)]"
        >
          <i className="bi bi-x-lg" />
        </button>
      )}
    </div>
  );
}

const ALERT_TONES = {
  info: 'border-[var(--ac-border)] bg-[var(--ac-tint)] text-[var(--ac-text)]',
  success: 'border-[var(--ok-border)] bg-[var(--ok-tint)] text-[var(--ok-text)]',
  warning: 'border-[var(--warn-border)] bg-[var(--warn-tint)] text-[var(--warn-text)]',
  danger: 'border-[var(--err-border)] bg-[var(--err-tint)] text-[var(--err-text)]',
} as const;

export function AlertBanner({
  tone = 'info',
  icon,
  className,
  children,
}: {
  tone?: keyof typeof ALERT_TONES;
  icon?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn('rounded-[10px] border px-4 py-3 text-[13.5px]', ALERT_TONES[tone], className)}
    >
      {icon && <i className={cn('bi mr-2', icon)} />}
      {children}
    </div>
  );
}

export function EmptyState({
  icon = 'bi-inbox',
  title,
  description,
  action,
}: {
  icon?: string;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <SpotlightCard className="p-8 text-center">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] text-[20px] text-[var(--ac)]">
        <i className={cn('bi', icon)} />
      </div>
      <h6 className="m-0 text-[15px] font-semibold text-[var(--tx)]">{title}</h6>
      {description && (
        <p className="mx-auto mt-1.5 mb-0 max-w-md text-[13.5px] text-[var(--mu)]">{description}</p>
      )}
      {action && <div className="mt-4">{action}</div>}
    </SpotlightCard>
  );
}
