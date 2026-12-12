'use client';

import { useEffect, useRef } from 'react';

/**
 * Fixed, pointer-events-none global cursor spotlight overlay.
 * Updates --mx / --my directly on <html> via requestAnimationFrame to prevent React re-renders.
 */
export function GlobalSpotlight() {
  const spotRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = spotRef.current;
    if (!el || typeof window === 'undefined') return;

    const noHover = window.matchMedia('(hover: none)').matches;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (noHover || reducedMotion) return;

    const root = document.documentElement;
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
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  return <div ref={spotRef} aria-hidden="true" className="spot" />;
}
