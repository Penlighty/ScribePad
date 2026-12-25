import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Clock,
  Download,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { getBookById } from '@/services/bible';
import {
  BIBLICAL_ERAS,
  type BiblicalEraId,
  type BiblicalEvent,
  formatPackSize,
  loadTimeline,
  STUDY_PACKS,
} from '@/services/study-data';
import { cn } from '@/lib/utils';

interface BibleTimelineTabProps {
  initialEra?: BiblicalEraId | 'all';
  isFullDownloaded: boolean;
  isDownloading: boolean;
  downloadPct: number;
  onDownloadFull: () => void;
  onOpenVerse?: (target: { bookId: number; chapter: number; verse: number }) => void;
  onInsertEvent?: (event: BiblicalEvent) => void;
}

export function BibleTimelineTab({
  initialEra = 'all',
  isFullDownloaded,
  isDownloading,
  downloadPct,
  onDownloadFull,
  onOpenVerse,
  onInsertEvent,
}: BibleTimelineTabProps) {
  const [events, setEvents] = useState<BiblicalEvent[]>([]);
  const [activeEra, setActiveEra] = useState<BiblicalEraId | 'all'>(initialEra);
  const [search, setSearch] = useState('');
  const [eventLimit, setEventLimit] = useState(150);

  useEffect(() => {
    setActiveEra(initialEra);
  }, [initialEra]);

  useEffect(() => {
    setEventLimit(150);
  }, [activeEra, search]);

  useEffect(() => {
    let cancelled = false;
    loadTimeline().then(({ events: list }) => {
      if (!cancelled) setEvents(list);
    });
    return () => {
      cancelled = true;
    };
  }, [isFullDownloaded]);

  const timelinePack = STUDY_PACKS.find((p) => p.id === 'timeline')!;

  const eraCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const ev of events) {
      counts[ev.era] = (counts[ev.era] || 0) + 1;
    }
    return counts;
  }, [events]);

  const maxEraCount = useMemo(
    () => Math.max(1, ...BIBLICAL_ERAS.map((e) => eraCounts[e.id] || 0)),
    [eraCounts]
  );

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (activeEra !== 'all' && ev.era !== activeEra) return false;
      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.yearLabel.toLowerCase().includes(q)
      );
    });
  }, [events, activeEra, search]);

  const eraById = useMemo(
    () => Object.fromEntries(BIBLICAL_ERAS.map((e) => [e.id, e])),
    []
  );

  return (
    <div className="space-y-3">
      {/* Download full chronology banner */}
      {!isFullDownloaded && (
        <div className="rounded-2xl bg-card border border-border/60 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold">Starter Timeline ({events.length} milestones)</p>
            <p className="text-[11px] text-muted-foreground">
              Get all 501 dated Bible events ({formatPackSize(timelinePack.expectedBytes)})
            </p>
          </div>
          <button
            type="button"
            disabled={isDownloading}
            onClick={onDownloadFull}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-secondary text-secondary-foreground text-[11px] font-bold shrink-0 disabled:opacity-60"
          >
            {isDownloading ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>{downloadPct}%</span>
              </>
            ) : (
              <>
                <Download className="w-3 h-3" />
                <span>Get All</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* Era Distribution SVG Chart */}
      <section className="rounded-2xl bg-card border border-border/60 p-3.5 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
            Biblical Eras Overview
          </p>
          {activeEra !== 'all' && (
            <button
              type="button"
              onClick={() => setActiveEra('all')}
              className="text-[11px] font-bold text-secondary hover:underline"
            >
              Show All
            </button>
          )}
        </div>
        <svg viewBox="0 0 400 96" className="w-full h-24 overflow-visible">
          {BIBLICAL_ERAS.map((era, idx) => {
            const count = eraCounts[era.id] || 0;
            const barW = 42;
            const gap = 8;
            const x = idx * (barW + gap) + 4;
            const maxBarH = 58;
            const h = Math.max(6, Math.round((count / maxEraCount) * maxBarH));
            const y = 66 - h;
            const selected = activeEra === era.id;
            const dimmed = activeEra !== 'all' && !selected;
            return (
              <g
                key={era.id}
                className="cursor-pointer transition-opacity"
                style={{ opacity: dimmed ? 0.35 : 1 }}
                onClick={() => setActiveEra(selected ? 'all' : era.id)}
              >
                <rect
                  x={x}
                  y={y}
                  width={barW}
                  height={h}
                  rx={6}
                  fill={era.color}
                />
                <text
                  x={x + barW / 2}
                  y={y - 4}
                  textAnchor="middle"
                  className="fill-foreground"
                  style={{ fontSize: 9, fontWeight: 700 }}
                >
                  {count}
                </text>
                <text
                  x={x + barW / 2}
                  y={82}
                  textAnchor="middle"
                  className="fill-muted-foreground"
                  style={{ fontSize: 8.5, fontWeight: selected ? 800 : 600 }}
                >
                  {era.shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </section>

      {/* Search */}
      <div className="flex items-center gap-2 rounded-full bg-card border border-border/60 px-3.5 py-2">
        <Search className="w-4 h-4 text-muted-foreground shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search events or years (Exodus, 586 BC, Paul…)"
          className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            className="p-0.5 text-muted-foreground hover:text-foreground"
            aria-label="Clear timeline search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Era Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setActiveEra('all')}
          className={cn(
            'px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors shrink-0',
            activeEra === 'all'
              ? 'bg-secondary text-secondary-foreground'
              : 'bg-surface-low text-foreground hover:bg-surface-mid'
          )}
        >
          All Eras
        </button>
        {BIBLICAL_ERAS.map((era) => (
          <button
            key={era.id}
            type="button"
            onClick={() => setActiveEra(era.id)}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors shrink-0',
              activeEra === era.id
                ? 'bg-foreground text-background'
                : 'bg-surface-low text-foreground hover:bg-surface-mid'
            )}
          >
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: era.color }}
            />
            <span>{era.shortLabel}</span>
          </button>
        ))}
      </div>

      {/* Chronological Event List */}
      <section className="rounded-2xl bg-card border border-border/60 p-4">
        {filteredEvents.length === 0 ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No timeline events match your filter.
          </div>
        ) : (
          <div className="relative space-y-3 pl-5 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-[2px] before:bg-border/70">
            {filteredEvents.slice(0, eventLimit).map((ev) => {
              const era = eraById[ev.era];
              const book = ev.bookId ? getBookById(ev.bookId) : null;
              return (
                <div key={ev.id} className="relative">
                  <span
                    className="absolute -left-[20px] top-1.5 w-3.5 h-3.5 rounded-full border-2 border-card"
                    style={{ backgroundColor: era?.color || '#b55656' }}
                  />
                  <div className="rounded-xl bg-surface-low/60 px-3 py-2.5 flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className="text-[10px] font-extrabold px-2 py-0.5 rounded-full text-white"
                          style={{ backgroundColor: era?.color || '#b55656' }}
                        >
                          {ev.yearLabel}
                        </span>
                        {ev.duration && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground font-semibold">
                            <Clock className="w-2.5 h-2.5" />
                            {ev.duration}
                          </span>
                        )}
                      </div>
                      <p className="text-xs font-bold leading-snug">{ev.title}</p>
                      {book && ev.chapter && ev.verse && (
                        <p className="text-[11px] text-muted-foreground">
                          {book.name} {ev.chapter}:{ev.verse}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {onInsertEvent && (
                        <button
                          type="button"
                          onClick={() => onInsertEvent(ev)}
                          className="px-2 py-1 rounded-full bg-background border border-border/60 hover:bg-primary/25 text-[10px] font-bold transition-colors"
                        >
                          + Note
                        </button>
                      )}
                      {ev.bookId && ev.chapter && ev.verse && onOpenVerse && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenVerse({
                              bookId: ev.bookId!,
                              chapter: ev.chapter!,
                              verse: ev.verse!,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-background border border-border/60 text-[10px] font-bold hover:bg-surface-mid transition-colors"
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>Read</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {filteredEvents.length > eventLimit && (
              <div className="flex items-center justify-center gap-2 pt-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setEventLimit((n) => n + 150)}
                  className="px-3.5 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold transition-colors"
                >
                  Show {Math.min(150, filteredEvents.length - eventLimit)} more (
                  {eventLimit} of {filteredEvents.length})
                </button>
                <button
                  type="button"
                  onClick={() => setEventLimit(filteredEvents.length)}
                  className="px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-semibold text-muted-foreground transition-colors"
                >
                  Show all
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
