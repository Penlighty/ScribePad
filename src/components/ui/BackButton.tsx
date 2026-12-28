import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

interface CircleBackButtonProps {
  onClick: () => void;
  ariaLabel?: string;
  title?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export function CircleBackButton({
  onClick,
  ariaLabel = 'Back',
  title,
  size = 'md',
  className,
}: CircleBackButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      title={title ?? ariaLabel}
      className={cn(
        'rounded-full bg-surface-low hover:bg-surface-mid active:scale-95 text-foreground flex items-center justify-center transition-all shrink-0',
        size === 'sm' ? 'w-8 h-8' : 'w-9 h-9',
        className
      )}
    >
      <ChevronLeft
        className={cn(
          '-translate-x-[0.5px] stroke-[2.25]',
          size === 'sm' ? 'w-4 h-4' : 'w-[18px] h-[18px]'
        )}
      />
    </button>
  );
}
