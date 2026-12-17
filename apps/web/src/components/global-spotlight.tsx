'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

export const SPOTLIGHT_DISABLED_ROUTES = [
  '/volunteer/login',
  '/volunteer/register',
  '/volunteer/complete-profile',
  '/admin/login',
  '/admin/register',
  '/superadmin/login',
  '/auth/callback',
  '/verify',
] as const;

function isSpotlightDisabledRoute(pathname: string | null): boolean {
  if (!pathname) return false;
  return SPOTLIGHT_DISABLED_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(`${route}/`)
  );
}

/**
 * Fixed, pointer-events-none global cursor spotlight overlay.
 * Automatically disabled on auth routes, touch-only devices, and prefers-reduced-motion.
 * Updates --mx / --my directly on <html> via requestAnimationFrame to prevent React re-renders.
 */
export function GlobalSpotlight() {
  const pathname = usePathname();
  const disabled = isSpotlightDisabledRoute(pathname);
  const spotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const root = document.documentElement;
    root.dataset.spotlight = disabled ? 'off' : 'on';

    const el = spotRef.current;
    if (disabled || !el) return;

    const noHover = window.matchMedia('(hover: none)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (noHover || reducedMotion) return;

    let rafId = 0;
    let latestX = 0;
    let latestY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      latestX = e.clientX;
      latestY = e.clientY;
      el.classList.add('on');
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        root.style.setProperty('--mx', `${latestX}px`);
        root.style.setProperty('--my', `${latestY}px`);
        rafId = 0;
      });
    };

    const handlePointerLeave = () => {
      el.classList.remove('on');
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerleave', handlePointerLeave);
      el.classList.remove('on');
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [disabled]);

  if (disabled) {
    return null;
  }

  return <div ref={spotRef} aria-hidden="true" className="spot" />;
}
