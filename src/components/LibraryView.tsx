import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  LayoutList,
  Loader2,
  Plus,
  Search,
  User,
  X,
} from 'lucide-react';
import {
  HIGHLIGHT_COLORS,
  HighlightColor,
  HomeViewMode,
  ScriptureAnchor,
  SermonNote,
} from '@/types';
import {
  DailyThoughtResult,
  DailyThoughtSlide,
  SCRIBERA_URL,
  getCachedDailyThought,
  syncScriberaDailyThought,
} from '@/services/daily-thoughts';
import { cn, formatRelativeDate } from '@/lib/utils';
import {
  BibleIcon,
  DailyThoughtIcon,
  HomeIcon,
  NoteIcon,
  SettingsIcon,
} from '@/components/icons/ScribeIcons';
import { DailyThoughtCarousel } from '@/components/DailyThoughtCarousel';

interface LibraryViewProps {
  notes: SermonNote[];
  userName?: string;
  homeViewMode?: HomeViewMode;
  onChangeViewMode: (mode: HomeViewMode) => void;
  onCreateNote: () => void;
  onCreateNoteFromThought: (slide: DailyThoughtSlide, date: string) => void;
  onOpenNote: (noteId: string, jumpTo?: ScriptureAnchor) => void;
  onOpenBible: () => void;
  onOpenNotes: () => void;
  onOpenProfile: () => void;
  onOpenSettings: () => void;
  onSubmitSearch: (query: string) => void;
}

const PASTEL_ICON_COLORS: HighlightColor[] = ['orange', 'green', 'pink', 'blue', 'purple', 'yellow'];

function getDelightfulGreeting(name: string): string {
  const safeName = name.trim() || 'Friend';
  const hour = new Date().getHours();
  if (hour >= 4 && hour < 7) return `Early bird, ${safeName}`;
  if (hour >= 7 && hour < 12) return `Good morning, ${safeName}`;
  if (hour >= 12 && hour < 15) return `Bright midday, ${safeName}`;
  if (hour >= 15 && hour < 18) return `Good afternoon, ${safeName}`;
  if (hour >= 18 && hour < 21) return `Golden hour, ${safeName}`;
  if (hour >= 21 || hour < 2) return `Evening calm, ${safeName}`;
  return `Night owl, ${safeName}`;
}

function getScrollableDays() {
  const now = new Date();
  const labels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const days: Array<{ label: string; monthShort: string; num: number; iso: string; isToday: boolean }> = [];
  for (let offset = -21; offset <= 7; offset++) {
    const d = new Date(now);
    d.setDate(now.getDate() + offset);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    days.push({
      label: labels[d.getDay()],
      monthShort: d.toLocaleDateString(undefined, { month: 'short' }),
      num: d.getDate(),
      iso,
      isToday: offset === 0,
    });
  }
  return days;
}

function getTodayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function LibraryView({
  notes,
  userName = 'Friend',
  homeViewMode = 'list',
  onChangeViewMode,
  onCreateNote,
  onCreateNoteFromThought,
  onOpenNote,
  onOpenBible,
  onOpenNotes,
  onOpenProfile,
  onOpenSettings,
  onSubmitSearch,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [searchSubmitted, setSearchSubmitted] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const calendarRef = useRef<HTMLDivElement | null>(null);
  const todayBtnRef = useRef<HTMLButtonElement | null>(null);
  const notesSectionRef = useRef<HTMLElement | null>(null);
  const thoughtSwipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const thoughtSwipedRef = useRef<boolean>(false);
  const thoughtDragAxisRef = useRef<'none' | 'x' | 'y'>('none');
  const [dragOffsetX, setDragOffsetX] = useState(0);
  const [isDraggingThought, setIsDraggingThought] = useState(false);

  const calendarDays = useMemo(() => getScrollableDays(), []);
  const todayISO = useMemo(() => getTodayISO(), []);

  // Live Scribera Daily Thoughts state — always locked to today only
  const [thought, setThought] = useState<DailyThoughtResult | null>(() =>
    getCachedDailyThought(todayISO)
  );
  const [thoughtLoading, setThoughtLoading] = useState<boolean>(() =>
    !getCachedDailyThought(todayISO)
  );
  const [slideIndex, setSlideIndex] = useState(0);
  const [trackIndex, setTrackIndex] = useState(1);
  const [disableTrackTransition, setDisableTrackTransition] = useState(false);
  const [carouselOpen, setCarouselOpen] = useState(false);
  const thoughtRef = useRef<DailyThoughtResult | null>(thought);
  thoughtRef.current = thought;

  // Auto-scroll calendar so Today sits comfortably near the center
  useEffect(() => {
    requestAnimationFrame(() => {
      todayBtnRef.current?.scrollIntoView({ behavior: 'auto', inline: 'center', block: 'nearest' });
    });
  }, []);

  // Stale-while-revalidate sync for TODAY only (never changes when clicking calendar dates)
  useEffect(() => {
    let cancelled = false;
    const cached = getCachedDailyThought(todayISO);
    if (cached && !thoughtRef.current) {
      setThought(cached);
      setThoughtLoading(false);
      setSlideIndex(0);
    } else if (!thoughtRef.current) {
      setThoughtLoading(true);
    }

    syncScriberaDailyThought(todayISO, thoughtRef.current)
      .then(({ result, changed }) => {
        if (cancelled) return;
        if (result && changed) {
          setThought(result);
          setSlideIndex(0);
        }
        setThoughtLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setThoughtLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [todayISO]);

  const formattedHeaderDate = useMemo(() => {
    const base = selectedDay ? new Date(`${selectedDay}T12:00:00`) : new Date();
    return base.toLocaleDateString(undefined, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }, [selectedDay]);

  const noteDatesSet = useMemo(() => new Set(notes.map((n) => n.date)), [notes]);

  const sortedNotes = useMemo(
    () =>
      [...notes].sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }),
    [notes]
  );

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedNotes.filter((n) => {
      if (selectedDay && n.date !== selectedDay) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.speaker.toLowerCase().includes(q) ||
        n.series.toLowerCase().includes(q) ||
        n.body.toLowerCase().includes(q) ||
        n.anchors.some(
          (a) => a.reference.toLowerCase().includes(q) || a.version.toLowerCase().includes(q)
        )
      );
    });
  }, [sortedNotes, query, selectedDay]);

  const latestNote = sortedNotes[0];
  const slides = thought?.slides || [];
  const activeSlide = slides[slideIndex] || slides[0];

  return (
    <div className="min-h-full bg-background flex flex-col">
      <main className="w-full max-w-xl mx-auto px-5 pt-7 pb-28 space-y-6 flex-1">
        {/* Personalized Delightful Greeting Header */}
        <header className="flex items-start justify-between gap-3">
          <button
            onClick={onOpenSettings}
            className="text-left group focus:outline-none min-w-0"
            title="Tap to customize your name"
          >
            <h1 className="text-[26px] sm:text-[30px] font-extrabold tracking-tight leading-tight truncate group-hover:opacity-80 transition-opacity">
              {getDelightfulGreeting(userName)}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">{formattedHeaderDate}</p>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowSearch((v) => !v)}
              className={cn(
                'w-10 h-10 rounded-full flex items-center justify-center transition-colors',
                showSearch
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-card shadow-sm border border-border/50 text-foreground hover:bg-surface-low'
              )}
              title="Search notes"
            >
              {showSearch ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>
            <button
              onClick={onOpenProfile}
              className="w-10 h-10 rounded-full bg-card shadow-sm border border-border/50 flex items-center justify-center text-foreground hover:bg-surface-low transition-colors"
              title="Edit Profile"
              aria-label="Edit Profile"
            >
              <User className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Intelligent Live Search with Instant Results Dropdown & Search Submit Button */}
        {showSearch && (
          <div className="relative z-30 space-y-2">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = query.trim();
                if (!cleaned) return;
                setSearchSubmitted(true);
                (document.activeElement as HTMLElement | null)?.blur?.();
                onSubmitSearch(cleaned);
              }}
              className="flex items-center gap-2 rounded-2xl bg-card border border-border/70 shadow-sm pl-4 pr-1.5 py-1.5 focus-within:ring-2 focus-within:ring-primary/60"
            >
              <input
                type="search"
                enterKeyHint="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchSubmitted(false);
                }}
                placeholder="Search notes, tags, or verses…"
                autoFocus
                className="flex-1 min-w-0 bg-transparent py-1.5 text-sm outline-none placeholder:text-muted-foreground/60 [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSearchSubmitted(false);
                  }}
                  className="p-1.5 rounded-full hover:bg-surface-low text-muted-foreground shrink-0"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                aria-label="Search notes"
                title="Search"
                className="w-9 h-9 rounded-xl btn-honey flex items-center justify-center shrink-0 active:scale-95 transition-transform"
              >
                <Search className="w-4 h-4 stroke-[2.5]" />
              </button>
            </form>

            {/* Instant matching results right under the bar so they stay visible above the mobile keyboard */}
            {query.trim().length > 0 && !searchSubmitted && (() => {
              const q = query.trim().toLowerCase();
              const matches = sortedNotes.filter(
                (n) =>
                  (n.title || '').toLowerCase().includes(q) ||
                  (n.speaker || '').toLowerCase().includes(q) ||
                  (n.series || '').toLowerCase().includes(q) ||
                  (n.body || '').toLowerCase().includes(q) ||
                  (n.tags || []).some((t) => t.toLowerCase().includes(q)) ||
                  n.anchors.some(
                    (a) =>
                      a.reference.toLowerCase().includes(q) ||
                      a.version.toLowerCase().includes(q) ||
                      (a.textSnapshot || '').toLowerCase().includes(q)
                  )
              );

              const renderHighlight = (text: string) => {
                const idx = text.toLowerCase().indexOf(q);
                if (idx === -1) return text;
                return (
                  <>
                    {text.slice(0, idx)}
                    <mark className="bg-primary/45 text-foreground rounded px-0.5 font-semibold">
                      {text.slice(idx, idx + q.length)}
                    </mark>
                    {text.slice(idx + q.length)}
                  </>
                );
              };

              return (
                <div className="rounded-2xl bg-card border border-border/70 shadow-[0_14px_34px_rgba(40,35,31,0.14)] overflow-hidden max-h-[260px] overflow-y-auto sheet-enter">
                  <div className="px-3.5 py-2 border-b border-border/40 flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                    <span>
                      {matches.length} {matches.length === 1 ? 'result' : 'results'} for &ldquo;{query.trim()}&rdquo;
                    </span>
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      className="text-foreground/70 hover:text-foreground font-bold"
                    >
                      Clear
                    </button>
                  </div>

                  {matches.length === 0 ? (
                    <div className="px-4 py-5 text-center text-xs text-muted-foreground">
                      No notes match &ldquo;{query.trim()}&rdquo;
                    </div>
                  ) : (
                    <div className="divide-y divide-border/40">
                      {matches.slice(0, 8).map((n) => {
                        const plain = (n.body || '').replace(/\s+/g, ' ').trim();
                        const matchIdx = plain.toLowerCase().indexOf(q);
                        const snippet =
                          matchIdx >= 0
                            ? `${matchIdx > 24 ? '…' : ''}${plain.slice(Math.max(0, matchIdx - 24), matchIdx + q.length + 56)}${matchIdx + q.length + 56 < plain.length ? '…' : ''}`
                            : plain || (n.anchors[0]?.reference ?? '');

                        return (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => {
                              setShowSearch(false);
                              setQuery('');
                              onOpenNote(n.id);
                            }}
                            className="w-full px-4 py-3 text-left hover:bg-surface-low transition-colors flex flex-col gap-0.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold truncate">
                                {renderHighlight(n.title || 'Untitled Note')}
                              </span>
                              <span className="text-[10px] text-muted-foreground shrink-0">
                                {formatRelativeDate(n.updatedAt)}
                              </span>
                            </div>
                            {snippet && (
                              <p className="text-[11px] text-muted-foreground line-clamp-1">
                                {renderHighlight(snippet)}
                              </p>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        )}

        {/* Horizontally Scrollable Daily Calendar Strip */}
        <section className="space-y-1.5">
          <div
            ref={calendarRef}
            className="flex items-center gap-2 overflow-x-auto hide-scrollbar -mx-5 px-5 py-1 scroll-smooth"
          >
            {calendarDays.map((d) => {
              const isSelected = selectedDay ? selectedDay === d.iso : d.isToday;
              const hasNote = noteDatesSet.has(d.iso);
              return (
                <button
                  key={d.iso}
                  ref={d.isToday ? todayBtnRef : null}
                  onClick={() => setSelectedDay((prev) => (prev === d.iso ? null : d.iso))}
                  className="flex flex-col items-center gap-1 shrink-0 w-11 group"
                  title={hasNote ? `View notes from ${d.iso}` : d.iso}
                >
                  <span
                    className={cn(
                      'text-[10px] font-semibold transition-colors',
                      isSelected ? 'text-foreground' : 'text-muted-foreground'
                    )}
                  >
                    {d.label}
                  </span>
                  <span
                    className={cn(
                      'w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold transition-all',
                      isSelected
                        ? 'bg-secondary text-secondary-foreground shadow-sm scale-105'
                        : d.isToday
                          ? 'bg-primary/25 text-foreground'
                          : 'bg-card text-foreground/85 group-hover:bg-surface-mid'
                    )}
                  >
                    {d.num}
                  </span>
                  <span
                    className={cn(
                      'w-1.5 h-1.5 rounded-full transition-opacity',
                      hasNote ? 'bg-[#e68a5c] opacity-100' : 'opacity-0'
                    )}
                  />
                </button>
              );
            })}
          </div>
        </section>

        {/* Live Synchronized Scribera Daily Thoughts Card */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-extrabold tracking-tight flex items-center gap-1.5">
              <DailyThoughtIcon className="w-[18px] h-[18px] text-[#e0a82e]" />
              Daily Thoughts
            </h2>
            <span className="text-[10px] font-semibold text-muted-foreground">
              Powered by{' '}
              <a
                href={SCRIBERA_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-foreground underline underline-offset-2 decoration-border hover:decoration-foreground transition-colors"
              >
                Scribera
              </a>
            </span>
          </div>

          {thoughtLoading ? (
            <div className="rounded-[26px] bg-card border border-border/50 p-6 flex items-center justify-center gap-2 text-xs text-muted-foreground min-h-[144px]">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Syncing daily thoughts from Scribera…</span>
            </div>
          ) : slides.length > 0 ? (() => {
            const hasLoop = slides.length > 1;
            const loopSlides = hasLoop
              ? [slides[slides.length - 1], ...slides, slides[0]]
              : slides;
            const activeTrackIdx = hasLoop ? trackIndex : 0;
            const activeDotIdx = hasLoop
              ? ((trackIndex - 1) % slides.length + slides.length) % slides.length
              : 0;

            const goNext = () => {
              if (!hasLoop) return;
              setDisableTrackTransition(false);
              setTrackIndex((t) => Math.min(t + 1, slides.length + 1));
              setSlideIndex((i) => (i + 1) % slides.length);
            };
            const goPrev = () => {
              if (!hasLoop) return;
              setDisableTrackTransition(false);
              setTrackIndex((t) => Math.max(t - 1, 0));
              setSlideIndex((i) => (i - 1 + slides.length) % slides.length);
            };
            const goToDot = (idx: number) => {
              setDisableTrackTransition(false);
              setSlideIndex(idx);
              setTrackIndex(hasLoop ? idx + 1 : 0);
            };

            return (
              <div
                role="button"
                tabIndex={0}
                onTouchStart={(e) => {
                  if (!hasLoop) return;
                  const t = e.touches[0];
                  thoughtSwipeStartRef.current = { x: t.clientX, y: t.clientY };
                  thoughtSwipedRef.current = false;
                  thoughtDragAxisRef.current = 'none';
                }}
                onTouchMove={(e) => {
                  if (!thoughtSwipeStartRef.current || !hasLoop) return;
                  const t = e.touches[0];
                  const dx = t.clientX - thoughtSwipeStartRef.current.x;
                  const dy = t.clientY - thoughtSwipeStartRef.current.y;

                  if (thoughtDragAxisRef.current === 'none') {
                    if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
                    thoughtDragAxisRef.current = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
                  }

                  if (thoughtDragAxisRef.current !== 'x') return;

                  setIsDraggingThought(true);
                  setDisableTrackTransition(false);
                  thoughtSwipedRef.current = true;
                  setDragOffsetX(dx);
                }}
                onTouchEnd={(e) => {
                  if (!thoughtSwipeStartRef.current) return;
                  const t = e.changedTouches[0];
                  const dx = t.clientX - thoughtSwipeStartRef.current.x;
                  const axis = thoughtDragAxisRef.current;
                  thoughtSwipeStartRef.current = null;
                  thoughtDragAxisRef.current = 'none';
                  setIsDraggingThought(false);
                  setDragOffsetX(0);

                  if (axis !== 'x' || !hasLoop) return;

                  const threshold = 48;
                  if (dx <= -threshold) {
                    goNext();
                  } else if (dx >= threshold) {
                    goPrev();
                  }
                }}
                onTouchCancel={() => {
                  thoughtSwipeStartRef.current = null;
                  thoughtDragAxisRef.current = 'none';
                  setIsDraggingThought(false);
                  setDragOffsetX(0);
                }}
                onClick={() => {
                  if (thoughtSwipedRef.current) {
                    thoughtSwipedRef.current = false;
                    return;
                  }
                  setSlideIndex(activeDotIdx);
                  setCarouselOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSlideIndex(activeDotIdx);
                    setCarouselOpen(true);
                  }
                }}
                className="rounded-[26px] shadow-[0_12px_30px_rgba(40,35,31,0.14)] relative overflow-hidden cursor-pointer touch-pan-y select-none"
              >
                <div
                  className="flex w-full will-change-transform"
                  onTransitionEnd={() => {
                    if (!hasLoop) return;
                    if (trackIndex === slides.length + 1) {
                      setDisableTrackTransition(true);
                      setTrackIndex(1);
                      requestAnimationFrame(() => {
                        requestAnimationFrame(() => setDisableTrackTransition(false));
                      });
                    } else if (trackIndex === 0) {
                      setDisableTrackTransition(true);
                      setTrackIndex(slides.length);
                      requestAnimationFrame(() => {
                        requestAnimationFrame(() => setDisableTrackTransition(false));
                      });
                    }
                  }}
                  style={{
                    transform: `translate3d(calc(-${activeTrackIdx * 100}% + ${dragOffsetX}px), 0, 0)`,
                    transition:
                      isDraggingThought || disableTrackTransition
                        ? 'none'
                        : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                >
                  {loopSlides.map((slide, lIdx) => (
                    <div
                      key={`${slide.id}-${lIdx}`}
                      className="w-full shrink-0 p-5 text-white flex flex-col justify-between min-h-[168px]"
                      style={{ background: slide.bgGradient }}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-2.5">
                          <span className="px-2.5 py-0.5 rounded-full bg-white/20 backdrop-blur-sm text-[10px] font-extrabold uppercase tracking-wider">
                            {slide.category}
                          </span>

                          {hasLoop && (
                            <div className="flex items-center gap-1">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  goPrev();
                                }}
                                className="w-6 h-6 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition-colors"
                                aria-label="Previous thought"
                              >
                                <ChevronLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  goNext();
                                }}
                                className="w-6 h-6 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition-colors"
                                aria-label="Next thought"
                              >
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {slide.title && (
                          <h3 className="text-base font-extrabold leading-snug mb-1">
                            {slide.title}
                          </h3>
                        )}
                        <p className="text-[13px] leading-relaxed text-white/95 line-clamp-4 font-serif italic">
                          &ldquo;{slide.text}&rdquo;
                        </p>
                      </div>

                      <div className="mt-4 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          {slides.map((dot, idx) => (
                            <button
                              key={dot.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                goToDot(idx);
                              }}
                              className={cn(
                                'h-1.5 rounded-full transition-all duration-300',
                                idx === activeDotIdx ? 'w-5 bg-white' : 'w-1.5 bg-white/45 hover:bg-white/70'
                              )}
                              aria-label={dot.category}
                            />
                          ))}
                        </div>

                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onCreateNoteFromThought(slide, thought?.date || todayISO);
                          }}
                          className="px-3.5 py-1.5 rounded-full bg-white/20 hover:bg-white/30 backdrop-blur-sm text-[11px] font-bold transition-colors"
                        >
                          Write note →
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })() : (
            <div className="rounded-[26px] bg-card border border-border/50 p-6 text-center space-y-1.5">
              <p className="text-sm font-bold">No Daily Thought loaded</p>
              <p className="text-xs text-muted-foreground">
                Check your connection to sync with Scribera&apos;s Daily Thoughts.
              </p>
            </div>
          )}
        </section>

        {/* Clean Notes Section with List / 2-Column Grid Toggle */}
        <section ref={notesSectionRef} className="space-y-3 scroll-mt-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="text-[15px] font-extrabold tracking-tight truncate">
                {selectedDay ? `Notes · ${selectedDay}` : 'Your Notes'}
              </h2>
              {selectedDay && (
                <button
                  onClick={() => setSelectedDay(null)}
                  className="px-2 py-0.5 rounded-full bg-surface-low hover:bg-surface-mid text-[10px] font-bold text-muted-foreground shrink-0"
                >
                  Show all
                </button>
              )}
              {query.trim() && (
                <button
                  onClick={() => {
                    setQuery('');
                    setSearchSubmitted(false);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/25 text-[10px] font-bold text-foreground shrink-0"
                  title="Clear search filter"
                >
                  <span className="truncate max-w-[90px]">&ldquo;{query.trim()}&rdquo;</span>
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 bg-surface-low p-0.5 rounded-full shrink-0">
              <button
                onClick={() => onChangeViewMode('list')}
                className={cn(
                  'p-1.5 rounded-full transition-colors',
                  homeViewMode === 'list'
                    ? 'bg-card shadow-sm text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                title="List view"
                aria-label="List view"
              >
                <LayoutList className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => onChangeViewMode('grid')}
                className={cn(
                  'p-1.5 rounded-full transition-colors',
                  homeViewMode === 'grid'
                    ? 'bg-card shadow-sm text-foreground'
                    : 'text-muted-foreground hover:text-foreground'
                )}
                title="Grid view (2-column)"
                aria-label="Grid view"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {filteredNotes.length === 0 ? (
            <div className="rounded-3xl bg-card p-8 text-center space-y-2 border border-border/50">
              <p className="text-sm font-bold">
                {selectedDay ? 'No notes on this day' : 'No notes yet'}
              </p>
              <p className="text-xs text-muted-foreground">
                Tap <span className="font-bold">+</span> below to start a new note.
              </p>
            </div>
          ) : homeViewMode === 'list' ? (
            /* Clean Timeline List View */
            <div className="relative space-y-3">
              <div className="absolute left-[10px] top-5 bottom-5 border-l border-dashed border-border pointer-events-none" />

              {filteredNotes.map((note, idx) => {
                const tintKey = PASTEL_ICON_COLORS[idx % PASTEL_ICON_COLORS.length];
                const tint = HIGHLIGHT_COLORS[tintKey];
                return (
                  <div key={note.id} className="flex items-center gap-3 relative">
                    <span
                      className={cn(
                        'w-5 h-5 rounded-full flex items-center justify-center shrink-0 z-10 border-2',
                        note.anchors.length > 0
                          ? 'bg-[#e68a5c] border-[#e68a5c] text-white'
                          : 'bg-background border-border'
                      )}
                    >
                      {note.anchors.length > 0 && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>

                    <button
                      onClick={() => onOpenNote(note.id)}
                      className="flex-1 min-w-0 rounded-[22px] bg-card p-3.5 shadow-[0_4px_18px_rgba(40,35,31,0.04)] hover:shadow-[0_8px_24px_rgba(40,35,31,0.08)] flex items-center justify-between gap-3 text-left transition-all border border-border/40"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            'w-10 h-10 rounded-2xl flex items-center justify-center shrink-0',
                            tint.cardTint,
                            tint.text
                          )}
                        >
                          <BibleIcon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">
                            {note.title || 'Untitled Note'}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                            {note.speaker || note.series || formatRelativeDate(note.updatedAt)}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right pl-2">
                        <p className="text-[11px] font-bold text-foreground/80">
                          {note.anchors.length} {note.anchors.length === 1 ? 'verse' : 'verses'}
                        </p>
                        <p className="text-[10px] text-muted-foreground">{note.defaultVersion}</p>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Clean 2-Column Grid View */
            <div className="grid grid-cols-2 gap-3">
              {filteredNotes.map((note, idx) => {
                const tintKey = PASTEL_ICON_COLORS[idx % PASTEL_ICON_COLORS.length];
                const tint = HIGHLIGHT_COLORS[tintKey];
                const previewText = (note.body || '').replace(/\s+/g, ' ').trim();
                return (
                  <button
                    key={note.id}
                    onClick={() => onOpenNote(note.id)}
                    className="min-h-[144px] rounded-2xl bg-card border border-border/60 shadow-[0_4px_14px_rgba(40,35,31,0.04)] hover:border-primary/60 p-3.5 flex flex-col justify-between text-left transition-all active:scale-[0.98]"
                  >
                    <div className="space-y-2 w-full">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className={cn('w-2 h-2 rounded-full shrink-0', tint.dot)} />
                        <span className="text-[10px] font-bold text-muted-foreground truncate">
                          {note.defaultVersion}
                        </span>
                      </div>

                      <p className="text-[13px] font-bold leading-snug line-clamp-2">
                        {note.title || 'Untitled Note'}
                      </p>

                      {previewText && (
                        <p className="text-[11px] leading-relaxed text-muted-foreground line-clamp-2">
                          {previewText}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-1 pt-2.5 mt-2 border-t border-border/40 text-[10px] font-semibold text-muted-foreground w-full">
                      <span className="truncate">{formatRelativeDate(note.updatedAt)}</span>
                      <span className="shrink-0">{note.anchors.length}v</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Clean 5-Slot Bottom Navigation Bar: Home | Bible | + | Notes | Settings */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-card/90 backdrop-blur-md border-t border-border/50">
        <div className="max-w-xl mx-auto px-5 min-h-[66px] py-1.5 flex items-center justify-between">
          <button
            onClick={() => {
              setSelectedDay(null);
              setQuery('');
              setShowSearch(false);
            }}
            className="flex flex-col items-center gap-0.5 text-foreground min-w-[48px]"
          >
            <HomeIcon className="w-5 h-5" />
            <span className="text-[10px] font-bold">Home</span>
          </button>

          <button
            onClick={onOpenBible}
            className="flex flex-col items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors min-w-[48px]"
          >
            <BibleIcon className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Bible</span>
          </button>

          <button
            onClick={onCreateNote}
            className="w-12 h-12 -mt-4 rounded-full btn-honey shadow-[0_8px_20px_rgba(249,189,59,0.42)] flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shrink-0"
            title="New note"
            aria-label="New note"
          >
            <Plus className="w-6 h-6 stroke-[2.5]" />
          </button>

          <button
            onClick={onOpenNotes}
            className="flex flex-col items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors min-w-[48px]"
          >
            <NoteIcon className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Notes</span>
          </button>

          <button
            onClick={onOpenSettings}
            className="flex flex-col items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors min-w-[48px]"
          >
            <SettingsIcon className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Settings</span>
          </button>
        </div>
      </nav>

      <DailyThoughtCarousel
        open={carouselOpen}
        slides={slides}
        initialIndex={slideIndex}
        date={thought?.date || todayISO}
        onClose={() => setCarouselOpen(false)}
        onWriteNote={onCreateNoteFromThought}
      />
    </div>
  );
}
