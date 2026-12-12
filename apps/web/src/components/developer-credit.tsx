import { cn } from '@/lib/utils';

const PORTFOLIO_URL = 'https://rehankhansahu.github.io/muhammad-rehan-portfolio/';

export function DeveloperCredit({ className }: { className?: string }) {
  return (
    <p className={cn('m-0 text-[12px] leading-snug text-[var(--mu)]', className)}>
      Developed by{' '}
      <a
        href={PORTFOLIO_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-[var(--mu)] underline decoration-[var(--bd)] underline-offset-3 transition-colors hover:text-[var(--ac)] hover:decoration-[var(--ac)] focus-visible:rounded-[3px] focus-visible:text-[var(--ac)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ac)]"
      >
        Muhamad Rehan
      </a>
    </p>
  );
}
