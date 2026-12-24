import React from 'react';
import { cn } from '@/lib/utils';

interface M3SliderProps {
  min: number;
  max: number;
  step?: number;
  value: number;
  onChange: (value: number) => void;
  ariaLabel: string;
  className?: string;
}

/**
 * Material 3 expressive slider with thick pill track, crisp vertical handle,
 * active gap styling, and full native range accessibility.
 */
export function M3Slider({
  min,
  max,
  step = 1,
  value,
  onChange,
  ariaLabel,
  className,
}: M3SliderProps) {
  const clamped = Math.min(Math.max(value, min), max);
  const pct = max > min ? ((clamped - min) / (max - min)) * 100 : 0;

  return (
    <div className={cn('relative h-10 flex items-center select-none group', className)}>
      {/* Inactive track (full pill) */}
      <div className="w-full h-4 rounded-full bg-surface-high/85 dark:bg-white/10 overflow-hidden relative">
        {/* Active track (thick Material 3 fill) */}
        <div
          className="h-full bg-primary rounded-l-full transition-[width] duration-75 ease-out"
          style={{ width: `calc(${pct}% - 5px)` }}
        />
      </div>

      {/* Expressive M3 vertical pill handle */}
      <div
        className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 flex items-center justify-center"
        style={{ left: `${pct}%` }}
      >
        <div className="w-[6px] h-8 rounded-full bg-secondary dark:bg-primary shadow-sm ring-[3px] ring-card transition-transform duration-100 group-active:scale-x-75 group-active:scale-y-105 group-focus-within:ring-primary/50" />
      </div>

      {/* End dot indicator (subtle M3 touch) */}
      <div
        className={cn(
          'pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 w-1.5 h-1.5 rounded-full bg-foreground/30 transition-opacity',
          pct > 94 ? 'opacity-0' : 'opacity-100'
        )}
      />

      {/* Native accessible range overlay for keyboard, mouse, and touch */}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={clamped}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label={ariaLabel}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer m-0"
      />
    </div>
  );
}
