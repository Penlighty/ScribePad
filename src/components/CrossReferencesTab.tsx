import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  GitFork,
  List,
  Loader2,
  X,
} from 'lucide-react';
import { fetchChapter, getBookById } from '@/services/bible';
import { BibleArcDiagram } from '@/components/BibleArcDiagram';
import {
  type CrossRefItem,
  formatPackSize,
  lookupCrossReferences,
  STUDY_PACKS,
} from '@/services/study-data';
import { cn } from '@/lib/utils';

interface CrossReferencesTabProps {
  bookId: number;
  chapter: number;
  verse: number;
  version?: string;
  isDownloaded: boolean;
  isDownloading: boolean;
  downloadPct: number;
  compact?: boolean;
  onDownload: () => void;
  onOpenPicker?: () => void;
  onOpenVerse?: (target: { bookId: number; chapter: number; verse: number }) => void;
  onInsertCrossRef?: (refText: string, quoteText?: string) => void;
}

export function CrossReferencesTab({
  bookId,
  chapter,
  verse,
  version = 'NKJV',
  isDownloaded,
  isDownloading,
  downloadPct,
  compact = false,
  onDownload,
  onOpenPicker,
  onOpenVerse,
  onInsertCrossRef,
}: CrossReferencesTabProps) {
  const [items, setItems] = useState<CrossRefItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [fromOnline, setFromOnline] = useState(false);
  const [needsDownload, setNeedsDownload] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'arc'>('list');
  const [showAll, setShowAll] = useState(!compact);
  const [expandedLimit, setExpandedLimit] = useState(60);

  // Filter by clicked connected book (shows all quoted verses for that book)
  const [selectedBookFilter, setSelectedBookFilter] = useState<number | null>(null);
  // Expanded individual verse quotes
  const [expandedRefs, setExpandedRefs] = useState<Record<string, boolean>>({});
  // Cached fetched quote text per cross-reference key
  const [quotes, setQuotes] = useState<Record<string, string>>({});
  const [quoteLoading, setQuoteLoading] = useState<Record<string, boolean>>({});
  const chapterCacheRef = useRef<Map<string, Record<number, string>>>(new Map());
  const listTopRef = useRef<HTMLDivElement | null>(null);

  const packInfo = STUDY_PACKS.find((p) => p.id === 'crossrefs')!;
  const book = getBookById(bookId);

  useEffect(() => {
    setSelectedBookFilter(null);
    setExpandedRefs({});
    setShowAll(!compact);
    let cancelled = false;
    setLoading(true);
    setNeedsDownload(false);
    lookupCrossReferences(bookId, chapter, verse)
      .then((res) => {
        if (cancelled) return;
        setItems(res.items);
        setFromOnline(Boolean(res.fromOnline));
        setNeedsDownload(res.needsDownload);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookId, chapter, verse, isDownloaded, compact]);

  const loadQuoteForItem = useCallback(
    async (item: CrossRefItem) => {
      if (!item.bookId || !item.chapter || !item.verse) return;
      if (quotes[item.toRef]) return;
      const chKey = `${version}_${item.bookId}_${item.chapter}`;
      setQuoteLoading((prev) => ({ ...prev, [item.toRef]: true }));
      try {
        let verseMap = chapterCacheRef.current.get(chKey);
        if (!verseMap) {
          const verses = await fetchChapter(version, item.bookId, item.chapter);
          verseMap = {};
          for (const v of verses) {
            verseMap[v.verse] = v.text.replace(/\s+/g, ' ').trim();
          }
          chapterCacheRef.current.set(chKey, verseMap);
        }
        const start = item.verse;
        const end = item.endVerse && item.endVerse >= start ? Math.min(item.endVerse, start + 5) : start;
        const parts: string[] = [];
        for (let vn = start; vn <= end; vn++) {
          if (verseMap[vn]) parts.push(end > start ? `${vn} ${verseMap[vn]}` : verseMap[vn]);
        }
        const text = parts.join(' ').trim();
        setQuotes((prev) => ({
          ...prev,
          [item.toRef]: text || 'Verse text unavailable offline for this version.',
        }));
      } catch {
        setQuotes((prev) => ({
          ...prev,
          [item.toRef]: 'Could not load verse text. Check your connection or download this version offline.',
        }));
      } finally {
        setQuoteLoading((prev) => ({ ...prev, [item.toRef]: false }));
      }
    },
    [quotes, version]
  );

  // Auto-load top 5 quotes right away so related verses are immediately readable
  useEffect(() => {
    if (viewMode !== 'list' || items.length === 0) return;
    const autoQuoteTargets =
      selectedBookFilter !== null
        ? items.filter((i) => i.bookId === selectedBookFilter).slice(0, 12)
        : items.slice(0, 5);
    for (const it of autoQuoteTargets) {
      if (!quotes[it.toRef] && !quoteLoading[it.toRef]) {
        void loadQuoteForItem(it);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBookFilter, items, viewMode]);

  const toggleVerseExpand = (item: CrossRefItem) => {
    const next = !expandedRefs[item.toRef];
    setExpandedRefs((prev) => ({ ...prev, [item.toRef]: next }));
    if (next) void loadQuoteForItem(item);
  };

  const topVotes = useMemo(() => Math.max(1, ...items.map((i) => i.votes)), [items]);

  // Aggregate top connected books (with bookId so each row is clickable)
  const bookDistribution = useMemo(() => {
    const counts = new Map<number, { bookId: number; name: string; count: number }>();
    for (const item of items) {
      if (!item.bookId) continue;
      const existing = counts.get(item.bookId);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(item.bookId, {
          bookId: item.bookId,
          name: getBookById(item.bookId).name,
          count: 1,
        });
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count);
  }, [items]);

  const maxBookCount = Math.max(1, ...bookDistribution.map((b) => b.count));

  const filteredItems = useMemo(() => {
    return selectedBookFilter === null
      ? items
      : items.filter((i) => i.bookId === selectedBookFilter);
  }, [items, selectedBookFilter]);

  const visibleItems = useMemo(() => {
    return showAll ? filteredItems.slice(0, expandedLimit) : filteredItems.slice(0, 5);
  }, [filteredItems, showAll, expandedLimit]);

  useEffect(() => {
    setExpandedLimit(60);
  }, [filteredItems]);

  const activeBookFilterName =
    selectedBookFilter !== null ? getBookById(selectedBookFilter).name : null;

  return (
    <div className="space-y-3">
      {/* Optional standalone verse picker trigger when not embedded in Passage Hub */}
      {!compact && onOpenPicker && (
        <button
          type="button"
          onClick={onOpenPicker}
          className="w-full rounded-2xl bg-card border border-border/60 px-4 py-3 flex items-center justify-between gap-2 hover:bg-surface-low transition-colors"
        >
          <div className="flex items-center gap-2 min-w-0">
            <GitFork className="w-4 h-4 text-secondary shrink-0" />
            <div className="text-left min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Related Verses For
              </p>
              <p className="text-sm font-extrabold tracking-tight truncate">
                {book.name} {chapter}:{verse}
              </p>
            </div>
          </div>
          <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
        </button>
      )}

      {/* List vs Connection Map toggle */}
      {!needsDownload && (
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors',
                viewMode === 'list'
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-surface-low text-foreground hover:bg-surface-mid'
              )}
            >
              <List className="w-3.5 h-3.5" />
              <span>Verse List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('arc')}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors',
                viewMode === 'arc'
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-surface-low text-foreground hover:bg-surface-mid'
              )}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>Connection Map</span>
            </button>
          </div>
          {fromOnline && !isDownloaded && (
            <button
              type="button"
              disabled={isDownloading}
              onClick={onDownload}
              className="text-[10px] font-bold text-secondary hover:underline shrink-0"
            >
              {isDownloading ? `Saving ${downloadPct}%…` : 'Save offline'}
            </button>
          )}
        </div>
      )}

      {needsDownload ? (
        <section className="rounded-2xl bg-surface-low/60 border border-border/50 px-5 py-6 text-center space-y-3">
          <GitFork className="w-7 h-7 mx-auto text-secondary/80" />
          <div className="space-y-1">
            <p className="text-sm font-extrabold">Related Verses Offline</p>
            <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
              Connect to the internet to browse related verses live, or download the full offline index ({formatPackSize(packInfo.expectedBytes)}).
            </p>
          </div>
          <button
            type="button"
            disabled={isDownloading}
            onClick={onDownload}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full btn-honey text-xs font-bold disabled:opacity-60"
          >
            {isDownloading ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Downloading {downloadPct}%…</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Download Offline ({formatPackSize(packInfo.expectedBytes)})</span>
              </>
            )}
          </button>
        </section>
      ) : viewMode === 'arc' ? (
        <BibleArcDiagram
          bookId={bookId}
          chapter={chapter}
          version={version}
          isFullDownloaded={isDownloaded}
          isDownloading={isDownloading}
          downloadPct={downloadPct}
          onDownloadFull={onDownload}
          onOpenVerse={onOpenVerse}
          onInsertConnection={
            onInsertCrossRef
              ? (conn, pq) =>
                  onInsertCrossRef(
                    `${conn.fromDisplay} → ${conn.toDisplay}`,
                    pq ? `${pq.from} — ${pq.to}` : undefined
                  )
              : undefined
          }
        />
      ) : loading ? (
        <div className="rounded-2xl bg-surface-low/50 px-4 py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Finding related verses…</span>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-surface-low/50 px-4 py-6 text-center text-xs text-muted-foreground">
          No related verses listed for {book.name} {chapter}:{verse}.
        </div>
      ) : (
        <>
          {/* Clickable Connected Books Pills / Distribution */}
          {bookDistribution.length > 0 && showAll && (
            <section className="rounded-2xl bg-surface-low/60 border border-border/50 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  Most Connected Books ({items.length})
                </p>
                <span className="text-[10px] text-muted-foreground">Tap book to filter</span>
              </div>
              <div className="space-y-1">
                {bookDistribution.map((b) => {
                  const isActive = selectedBookFilter === b.bookId;
                  return (
                    <button
                      key={b.bookId}
                      type="button"
                      onClick={() => {
                        setSelectedBookFilter(isActive ? null : b.bookId);
                        if (!isActive) {
                          setTimeout(() => {
                            listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                          }, 40);
                        }
                      }}
                      className={cn(
                        'w-full flex items-center gap-2.5 px-2 py-1.5 rounded-xl transition-colors text-left',
                        isActive
                          ? 'bg-secondary/15 ring-1 ring-secondary/40'
                          : 'hover:bg-background/70'
                      )}
                    >
                      <span
                        className={cn(
                          'text-[11px] w-24 leading-tight break-words shrink-0',
                          isActive ? 'font-extrabold text-secondary' : 'font-semibold'
                        )}
                      >
                        {b.name}
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-background overflow-hidden">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all',
                            isActive ? 'bg-secondary' : 'bg-secondary/70'
                          )}
                          style={{ width: `${Math.max(8, (b.count / maxBookCount) * 100)}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-muted-foreground w-6 text-right">
                        {b.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <div ref={listTopRef} />

          {/* Active book filter chip */}
          {activeBookFilterName && (
            <div className="flex items-center justify-between gap-2 px-1">
              <p className="text-xs font-extrabold">
                {activeBookFilterName} · {visibleItems.length} related{' '}
                {visibleItems.length === 1 ? 'verse' : 'verses'}
              </p>
              <button
                type="button"
                onClick={() => setSelectedBookFilter(null)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-low text-[10px] font-bold hover:bg-surface-mid transition-colors"
              >
                <X className="w-3 h-3" />
                <span>Show all</span>
              </button>
            </div>
          )}

          {/* Related Verses List — top 5 auto-quoted right away, clean relevance meter without "votes" jargon */}
          <div className="rounded-2xl border border-border/50 divide-y divide-border/40 overflow-hidden bg-background/50">
            {visibleItems.map((item, idx) => {
              const autoShowTopFive = selectedBookFilter === null && idx < 5;
              const isExpanded =
                selectedBookFilter !== null ||
                autoShowTopFive ||
                Boolean(expandedRefs[item.toRef]);
              const qText = quotes[item.toRef];
              const qBusy = Boolean(quoteLoading[item.toRef]);
              const pctStrength = Math.max(18, Math.round((item.votes / topVotes) * 100));

              return (
                <div key={item.toRef} className="px-3.5 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleVerseExpand(item)}
                      className="min-w-0 flex-1 text-left space-y-1 group"
                    >
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-extrabold group-hover:text-secondary transition-colors">
                          {item.displayRef}
                        </p>
                        {!autoShowTopFive && selectedBookFilter === null && (
                          isExpanded ? (
                            <ChevronUp className="w-3 h-3 text-muted-foreground shrink-0" />
                          ) : (
                            <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
                          )
                        )}
                      </div>
                      <div
                        className="h-1 w-20 max-w-full rounded-full bg-surface-low overflow-hidden"
                        aria-hidden="true"
                      >
                        <div
                          className="h-full rounded-full bg-secondary/75"
                          style={{ width: `${pctStrength}%` }}
                        />
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {onInsertCrossRef && (
                        <button
                          type="button"
                          onClick={() => onInsertCrossRef(item.displayRef, qText)}
                          className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold transition-colors"
                        >
                          + Note
                        </button>
                      )}
                      {item.bookId && item.chapter && item.verse && onOpenVerse && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenVerse({
                              bookId: item.bookId!,
                              chapter: item.chapter!,
                              verse: item.verse!,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-low text-foreground text-[10px] font-bold hover:bg-surface-mid transition-colors"
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>Read</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="rounded-xl bg-surface-low/70 px-3 py-2">
                      {qBusy && !qText ? (
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Loading quote ({version})…</span>
                        </div>
                      ) : (
                        <p className="text-xs leading-relaxed text-foreground/90">
                          {qText ? `“${qText}”` : 'Tap to load verse text.'}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Expand to show all links + book breakdown */}
          {items.length > 5 && !showAll && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="w-full py-2 rounded-xl bg-surface-low hover:bg-surface-mid text-xs font-bold text-foreground transition-colors"
            >
              Show all {items.length} related verses &amp; book breakdown
            </button>
          )}
          {showAll && filteredItems.length > expandedLimit && (
            <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
              <button
                type="button"
                onClick={() => setExpandedLimit((n) => n + 60)}
                className="px-3.5 py-2 rounded-xl bg-surface-low hover:bg-surface-mid text-xs font-bold text-foreground transition-colors"
              >
                Show {Math.min(60, filteredItems.length - expandedLimit)} more ({expandedLimit} of{' '}
                {filteredItems.length})
              </button>
              <button
                type="button"
                onClick={() => setExpandedLimit(filteredItems.length)}
                className="px-3 py-2 rounded-xl bg-surface-low hover:bg-surface-mid text-xs font-semibold text-muted-foreground transition-colors"
              >
                Show all
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
