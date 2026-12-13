'use client';

import * as React from 'react';
import { cn } from '@/lib/utils';

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  spotlight?: boolean;
}

export function Card({ className, spotlight = true, onPointerMove, ...props }: CardProps) {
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
        'rounded-[12px] border border-[var(--bd)] bg-[var(--sf)] transition-colors',
        className
      )}
      {...props}
    />
  );
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)} {...props} />;
}
