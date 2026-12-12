'use client';

import { useEffect, useState } from 'react';
import { useTheme } from './providers';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const iconClass = !mounted ? 'bi bi-circle-half' : theme === 'dark' ? 'bi bi-sun' : 'bi bi-moon';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Toggle theme"
      title={mounted ? `Switch to ${theme === 'dark' ? 'light' : 'dark'} mode` : 'Toggle theme'}
      className="inline-flex cursor-pointer items-center justify-center rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-2.5 py-1.5 text-[14px] leading-none text-[var(--tx)] transition-colors hover:border-[var(--ac)] hover:text-[var(--ac)]"
    >
      <i className={iconClass} />
    </button>
  );
}
