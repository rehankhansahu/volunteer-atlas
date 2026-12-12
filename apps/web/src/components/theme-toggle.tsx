'use client';

import { useTheme } from './providers';

export function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();
  return (
    <button
      type="button"
      onClick={toggleTheme}
      title="Toggle theme"
      className="cursor-pointer rounded-[7px] border border-[var(--border)] bg-[var(--stat-bg)] px-2.5 py-1.5 text-[14px] leading-none text-[var(--text-sub)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)]"
    >
      <i className={theme === 'dark' ? 'bi bi-sun-fill' : 'bi bi-moon-fill'} />
    </button>
  );
}
