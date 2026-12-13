import { cn } from '@/lib/utils';

const PORTFOLIO_URL = 'https://rehankhansahu.github.io/muhammad-rehan-portfolio/';

export function DeveloperCredit({
  compact = false,
  className,
}: {
  compact?: boolean;
  className?: string;
}) {
  return (
    <p
      className={cn(
        'm-0 leading-snug font-medium text-[var(--mu)]',
        compact ? 'text-[13px]' : 'text-[14px] sm:text-[14.5px]',
        className
      )}
    >
      Developed by{' '}
      <a
        href={PORTFOLIO_URL}
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold text-[var(--tx)] no-underline decoration-[var(--ac)] underline-offset-4 transition-colors hover:text-[var(--ac-text)] hover:underline focus-visible:rounded-[3px] focus-visible:text-[var(--ac-text)] focus-visible:underline"
      >
        Muhamad Rehan
      </a>
    </p>
  );
}
