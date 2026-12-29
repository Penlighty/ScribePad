import React, { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface AppSelectOption {
  value: string;
  label: string;
  triggerLabel?: string;
  group?: string;
  hint?: string;
  badge?: string;
}

interface AppSelectProps {
  value: string;
  options: AppSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  title?: string;
  searchable?: boolean;
  searchPlaceholder?: string;
  align?: 'auto' | 'left' | 'right';
  triggerClassName?: string;
  menuMinWidth?: number;
  menuTitle?: string;
  disabled?: boolean;
  customTrigger?: React.ReactNode;
}

interface MenuCoords {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

export function AppSelect({
  value,
  options,
  onChange,
  ariaLabel,
  title,
  searchable = false,
  searchPlaceholder = 'Filter options…',
  align = 'auto',
  triggerClassName,
  menuMinWidth = 196,
  menuTitle,
  disabled = false,
  customTrigger,
}: AppSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const [highlightedIdx, setHighlightedIdx] = useState<number>(-1);

  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const selectedOptionRef = useRef<HTMLButtonElement | null>(null);

  const selectedOption = useMemo(
    () => options.find((o) => o.value === value) || options[0],
    [options, value]
  );

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.hint && o.hint.toLowerCase().includes(q)) ||
        (o.group && o.group.toLowerCase().includes(q))
    );
  }, [options, query]);

  const computePosition = () => {
    const trigger = triggerRef.current;
    if (!trigger || typeof window === 'undefined') return;
    const rect = trigger.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const margin = 12;
    const gap = 6;

    const width = Math.min(vw - margin * 2, Math.max(menuMinWidth, rect.width));
    const spaceBelow = vh - rect.bottom - margin - gap;
    const spaceAbove = rect.top - margin - gap;
    const placeTop = spaceBelow < 240 && spaceAbove > spaceBelow;
    const availHeight = placeTop ? spaceAbove : spaceBelow;
    const maxHeight = Math.min(360, Math.max(150, availHeight));

    let left = rect.left;
    if (align === 'right' || (align === 'auto' && rect.right > vw * 0.58)) {
      left = rect.right - width;
    }
    left = Math.max(margin, Math.min(left, vw - width - margin));

    if (placeTop) {
      setCoords({
        bottom: vh - rect.top + gap,
        left,
        width,
        maxHeight,
        placement: 'top',
      });
    } else {
      setCoords({
        top: rect.bottom + gap,
        left,
        width,
        maxHeight,
        placement: 'bottom',
      });
    }
  };

  useLayoutEffect(() => {
    if (!open) return;
    computePosition();
    const selectedIdx = filteredOptions.findIndex((o) => o.value === value);
    setHighlightedIdx(selectedIdx >= 0 ? selectedIdx : 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onResizeOrScroll = () => computePosition();
    window.addEventListener('resize', onResizeOrScroll);
    window.addEventListener('scroll', onResizeOrScroll, true);
    return () => {
      window.removeEventListener('resize', onResizeOrScroll);
      window.removeEventListener('scroll', onResizeOrScroll, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, align, menuMinWidth]);

  // Focus selected option / search box cleanly when opened; close on Escape or Android back
  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }

    const raf = requestAnimationFrame(() => {
      if (searchable && searchInputRef.current) {
        searchInputRef.current.focus();
      }
      selectedOptionRef.current?.scrollIntoView({ block: 'nearest' });
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIdx((prev) =>
          filteredOptions.length === 0 ? -1 : (prev + 1) % filteredOptions.length
        );
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIdx((prev) =>
          filteredOptions.length === 0
            ? -1
            : (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
      } else if (e.key === 'Home') {
        e.preventDefault();
        setHighlightedIdx(filteredOptions.length > 0 ? 0 : -1);
      } else if (e.key === 'End') {
        e.preventDefault();
        setHighlightedIdx(filteredOptions.length > 0 ? filteredOptions.length - 1 : -1);
      } else if (e.key === 'Enter') {
        if (highlightedIdx >= 0 && filteredOptions[highlightedIdx]) {
          e.preventDefault();
          onChange(filteredOptions[highlightedIdx].value);
          setOpen(false);
          triggerRef.current?.focus();
        }
      }
    };

    const onBack = (e: Event) => {
      e.preventDefault();
      setOpen(false);
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('scribepad-back', onBack);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('scribepad-back', onBack);
    };
  }, [open, searchable, filteredOptions, highlightedIdx, onChange]);

  const handleSelect = (val: string) => {
    onChange(val);
    setOpen(false);
    triggerRef.current?.focus();
  };

  // Group filtered options cleanly when any option defines `group`
  const groupedSections = useMemo(() => {
    const sections: { group: string | null; items: { opt: AppSelectOption; flatIdx: number }[] }[] = [];
    const byName = new Map<string | null, { group: string | null; items: { opt: AppSelectOption; flatIdx: number }[] }>();
    filteredOptions.forEach((opt, idx) => {
      const g = opt.group || null;
      let sec = byName.get(g);
      if (!sec) {
        sec = { group: g, items: [] };
        byName.set(g, sec);
        sections.push(sec);
      }
      sec.items.push({ opt, flatIdx: idx });
    });
    return sections;
  }, [filteredOptions]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        title={title || ariaLabel}
        onClick={() => {
          if (disabled) return;
          setOpen((v) => !v);
        }}
        className={cn(
          'inline-flex items-center justify-between gap-1.5 rounded-full bg-surface-low hover:bg-surface-mid border border-border/50 px-3 py-1.5 text-xs font-bold text-foreground transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer',
          open && 'ring-2 ring-primary/45 border-primary/50',
          triggerClassName
        )}
      >
        {customTrigger ?? (
          <>
            <span className="truncate">{selectedOption?.triggerLabel ?? selectedOption?.label ?? ''}</span>
            <ChevronDown
              aria-hidden="true"
              className={cn(
                'w-3.5 h-3.5 text-muted-foreground shrink-0 transition-transform duration-200 motion-reduce:transition-none',
                open && 'rotate-180'
              )}
            />
          </>
        )}
      </button>

      {open &&
        typeof document !== 'undefined' &&
        coords &&
        createPortal(
          <>
            {/* Light-dismiss backdrop */}
            <div
              className="fixed inset-0 z-[109] bg-black/15 dark:bg-black/35 backdrop-blur-[1px]"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />

            {/* Anchored Viewport-Aware In-App Dropdown Panel */}
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              style={{
                position: 'fixed',
                top: coords.top,
                bottom: coords.bottom,
                left: coords.left,
                width: coords.width,
                maxHeight: coords.maxHeight,
              }}
              className={cn(
                'z-[110] rounded-2xl bg-card text-foreground border border-border/80 shadow-[0_16px_40px_rgba(40,35,31,0.18)] dark:shadow-[0_18px_44px_rgba(0,0,0,0.48)] flex flex-col overflow-hidden transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none',
                coords.placement === 'top' ? 'origin-bottom' : 'origin-top'
              )}
            >
              {(menuTitle || searchable) && (
                <div className="shrink-0 p-2 border-b border-border/50 space-y-1.5 bg-surface-low/40">
                  {menuTitle && (
                    <p className="text-[10px] font-extrabold uppercase tracking-widest text-muted-foreground px-1.5">
                      {menuTitle}
                    </p>
                  )}
                  {searchable && (
                    <div className="relative flex items-center">
                      <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 pointer-events-none" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={query}
                        onChange={(e) => {
                          setQuery(e.target.value);
                          setHighlightedIdx(0);
                        }}
                        placeholder={searchPlaceholder}
                        className="w-full pl-8 pr-7 py-1.5 rounded-xl bg-background border border-border/60 text-xs outline-none focus:ring-2 focus:ring-primary/50"
                      />
                      {query && (
                        <button
                          type="button"
                          onClick={() => setQuery('')}
                          aria-label="Clear filter"
                          className="absolute right-2 text-muted-foreground hover:text-foreground"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-1.5 space-y-0.5">
                {filteredOptions.length === 0 ? (
                  <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                    No matching option
                  </p>
                ) : (
                  groupedSections.map((section) => (
                    <div key={section.group || 'default'} className="space-y-0.5">
                      {section.group && (
                        <p className="px-2.5 pt-2 pb-1 text-[10px] font-extrabold uppercase tracking-widest text-muted-foreground">
                          {section.group}
                        </p>
                      )}
                      {section.items.map(({ opt, flatIdx }) => {
                        const isSelected = opt.value === value;
                        const isHighlighted = flatIdx === highlightedIdx;
                        return (
                          <button
                            key={opt.value}
                            ref={isSelected ? selectedOptionRef : undefined}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            onClick={() => handleSelect(opt.value)}
                            className={cn(
                              'w-full px-3 py-2.5 rounded-xl text-left flex items-center justify-between gap-2.5 transition-colors',
                              isSelected
                                ? 'bg-primary/18 text-foreground font-bold'
                                : isHighlighted
                                  ? 'bg-surface-low text-foreground font-medium'
                                  : 'hover:bg-surface-low/80 text-foreground/90 font-medium'
                            )}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start gap-2 min-w-0 flex-wrap">
                                <span className="text-xs leading-snug break-words">{opt.label}</span>
                                {opt.badge && (
                                  <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold shrink-0">
                                    {opt.badge}
                                  </span>
                                )}
                              </div>
                              {opt.hint && (
                                <p className="text-[10px] text-muted-foreground mt-0.5 font-normal leading-snug break-words">
                                  {opt.hint}
                                </p>
                              )}
                            </div>

                            <span
                              className={cn(
                                'w-4 h-4 rounded-full flex items-center justify-center shrink-0 transition-colors',
                                isSelected
                                  ? 'bg-secondary text-secondary-foreground'
                                  : 'border border-border/80'
                              )}
                            >
                              {isSelected && <Check className="w-2.5 h-2.5 stroke-[3]" />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ))
                )}
              </div>
            </div>
          </>,
          document.body
        )}
    </>
  );
}
