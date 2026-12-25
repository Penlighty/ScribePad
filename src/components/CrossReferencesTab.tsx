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
  hasActiveNote?: boolean;
  onDownload: () => void;
  onOpenPicker: () => void;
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
  hasActiveNote = false,
  onDownload,
  onOpenPicker,
  onOpenVerse,
  onInsertCrossRef,
}: CrossReferencesTabProps) {
  const [items, setItems] = useState<CrossRefItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [viewMode, setViewMode] = useState<'list' | 'arc'>('list');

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
    if (!isDownloaded) {
      setItems([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    lookupCrossReferences(bookId, chapter, verse)
      .then((res) => {
        if (!cancelled) setItems(res.items);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookId, chapter, verse, isDownloaded]);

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

  // When a user clicks a connected book, auto-load quotes for its connected verses
  useEffect(() => {
    if (selectedBookFilter === null) return;
    const bookItems = items.filter((i) => i.bookId === selectedBookFilter).slice(0, 20);
    for (const it of bookItems) {
      if (!quotes[it.toRef] && !quoteLoading[it.toRef]) {
        void loadQuoteForItem(it);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBookFilter, items]);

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
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [items]);

  const maxBookCount = Math.max(1, ...bookDistribution.map((b) => b.count));

  const visibleItems = useMemo(() => {
    if (selectedBookFilter === null) return items;
    return items.filter((i) => i.bookId === selectedBookFilter);
  }, [items, selectedBookFilter]);

  const activeBookFilterName =
    selectedBookFilter !== null ? getBookById(selectedBookFilter).name : null;

  return (
    <div className="space-y-3">
      {/* Selected verse trigger (uses shared stepped BibleReferencePicker) */}
      <button
        type="button"
        onClick={onOpenPicker}
        className="w-full rounded-2xl bg-card border border-border/60 px-4 py-3 flex items-center justify-between gap-2 hover:bg-surface-low transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GitFork className="w-4 h-4 text-secondary shrink-0" />
          <div className="text-left min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Cross-References For
            </p>
            <p className="text-sm font-extrabold tracking-tight truncate">
              {book.name} {chapter}:{verse}
            </p>
          </div>
        </div>
        <ChevronDown className="w-4 h-4 text-muted-foreground shrink-0" />
      </button>

      {isDownloaded && (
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
            <span>Arc Chart</span>
          </button>
        </div>
      )}

      {!isDownloaded ? (
        <section className="rounded-2xl bg-card border border-border/60 px-5 py-8 text-center space-y-3">
          <GitFork className="w-8 h-8 mx-auto text-secondary/80" />
          <div className="space-y-1">
            <p className="text-sm font-extrabold">Treasury of Scripture Knowledge</p>
            <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
              Download 340,000+ community-ranked cross-references from OpenBible.info (CC-BY) for
              instant offline lookup &amp; the interactive Arc Chart ({formatPackSize(packInfo.expectedBytes)}).
            </p>
          </div>
          <button
            type="button"
            disabled={isDownloading}
            onClick={onDownload}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-secondary text-secondary-foreground text-xs font-bold disabled:opacity-60"
          >
            {isDownloading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Downloading {downloadPct}%…</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>Download Cross-Refs ({formatPackSize(packInfo.expectedBytes)})</span>
              </>
            )}
          </button>
        </section>
      ) : viewMode === 'arc' ? (
        <BibleArcDiagram
          bookId={bookId}
          chapter={chapter}
          version={version}
          onOpenVerse={onOpenVerse}
          onJumpToBook={(targetBookId) => {
            setSelectedBookFilter(targetBookId);
            setViewMode('list');
          }}
        />
      ) : loading ? (
        <div className="rounded-2xl bg-card border border-border/60 px-4 py-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Finding connections…</span>
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl bg-card border border-border/60 px-4 py-8 text-center text-xs text-muted-foreground">
          No cross-references found for {book.name} {chapter}:{verse}.
        </div>
      ) : (
        <>
          {/* Clickable Most Connected Books Distribution Chart */}
          {bookDistribution.length > 0 && (
            <section className="rounded-2xl bg-card border border-border/60 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  Most Connected Books ({items.length} links)
                </p>
                <span className="text-[10px] text-muted-foreground">Tap book to quote</span>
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
                          : 'hover:bg-surface-low'
                      )}
                    >
                      <span
                        className={cn(
                          'text-[11px] w-24 truncate',
                          isActive ? 'font-extrabold text-secondary' : 'font-semibold'
                        )}
                      >
                        {b.name}
                      </span>
                      <div className="flex-1 h-2.5 rounded-full bg-surface-low overflow-hidden">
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
                {activeBookFilterName} · {visibleItems.length} connected{' '}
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

          {/* Clickable Ranked Cross-References List with Quoted Verses */}
          <section className="rounded-2xl bg-card border border-border/60 divide-y divide-border/50 overflow-hidden">
            {visibleItems.slice(0, 60).map((item) => {
              const showQuote =
                selectedBookFilter !== null || Boolean(expandedRefs[item.toRef]);
              const qText = quotes[item.toRef];
              const qBusy = Boolean(quoteLoading[item.toRef]);

              return (
                <div key={item.toRef} className="px-4 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleVerseExpand(item)}
                      className="min-w-0 flex-1 text-left space-y-1 group"
                    >
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-extrabold truncate group-hover:text-secondary transition-colors">
                          {item.displayRef}
                        </p>
                        <span className="text-[10px] font-semibold text-muted-foreground">
                          {item.votes} votes
                        </span>
                        {selectedBookFilter === null &&
                          (showQuote ? (
                            <ChevronUp className="w-3 h-3 text-muted-foreground shrink-0" />
                          ) : (
                            <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
                          ))}
                      </div>
                      <div className="h-1.5 w-32 max-w-full rounded-full bg-surface-low overflow-hidden">
                        <div
                          className="h-full rounded-full bg-secondary/75"
                          style={{ width: `${Math.max(8, (item.votes / topVotes) * 100)}%` }}
                        />
                      </div>
                    </button>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {hasActiveNote && onInsertCrossRef && (
                        <button
                          type="button"
                          onClick={() => onInsertCrossRef(item.displayRef, qText)}
                          className="px-2.5 py-1 rounded-full bg-secondary/15 text-secondary text-[10px] font-bold hover:bg-secondary/25 transition-colors"
                        >
                          Insert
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

                  {showQuote && (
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
          </section>
        </>
      )}
    </div>
  );
}
