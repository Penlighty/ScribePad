import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BookOpen,
  ChevronDown,
  Download,
  GitFork,
  List,
  Loader2,
} from 'lucide-react';
import { getBookById } from '@/services/bible';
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
  isDownloaded: boolean;
  isDownloading: boolean;
  downloadPct: number;
  hasActiveNote?: boolean;
  onDownload: () => void;
  onOpenPicker: () => void;
  onOpenVerse?: (target: { bookId: number; chapter: number; verse: number }) => void;
  onInsertCrossRef?: (refText: string) => void;
}

export function CrossReferencesTab({
  bookId,
  chapter,
  verse,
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

  const packInfo = STUDY_PACKS.find((p) => p.id === 'crossrefs')!;
  const book = getBookById(bookId);

  useEffect(() => {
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

  const topVotes = useMemo(() => Math.max(1, ...items.map((i) => i.votes)), [items]);

  // Aggregate top connected books for the chart
  const bookDistribution = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of items) {
      if (!item.bookId) continue;
      const name = getBookById(item.bookId).name;
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6);
  }, [items]);

  const maxBookCount = Math.max(1, ...bookDistribution.map(([, c]) => c));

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
            <span>Arc Diagram</span>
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
              instant offline lookup &amp; the interactive Rainbow Arc Diagram ({formatPackSize(packInfo.expectedBytes)}).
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
        <BibleArcDiagram bookId={bookId} chapter={chapter} />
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
          {/* Book Connection Distribution Chart */}
          {bookDistribution.length > 0 && (
            <section className="rounded-2xl bg-card border border-border/60 p-3.5 space-y-2.5">
              <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                Most Connected Books ({items.length} links)
              </p>
              <div className="space-y-1.5">
                {bookDistribution.map(([name, count]) => (
                  <div key={name} className="flex items-center gap-2.5">
                    <span className="text-[11px] font-semibold w-24 truncate">{name}</span>
                    <div className="flex-1 h-2.5 rounded-full bg-surface-low overflow-hidden">
                      <div
                        className="h-full rounded-full bg-secondary transition-all"
                        style={{ width: `${Math.max(8, (count / maxBookCount) * 100)}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-bold text-muted-foreground w-6 text-right">
                      {count}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Ranked Cross-References List */}
          <section className="rounded-2xl bg-card border border-border/60 divide-y divide-border/50 overflow-hidden">
            {items.slice(0, 60).map((item) => (
              <div
                key={item.toRef}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center gap-2">
                    <p className="text-xs font-extrabold truncate">{item.displayRef}</p>
                    <span className="text-[10px] font-semibold text-muted-foreground">
                      {item.votes} votes
                    </span>
                  </div>
                  <div className="h-1.5 w-32 max-w-full rounded-full bg-surface-low overflow-hidden">
                    <div
                      className="h-full rounded-full bg-secondary/75"
                      style={{ width: `${Math.max(8, (item.votes / topVotes) * 100)}%` }}
                    />
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {hasActiveNote && onInsertCrossRef && (
                    <button
                      type="button"
                      onClick={() => onInsertCrossRef(item.displayRef)}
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
            ))}
          </section>
        </>
      )}
    </div>
  );
}
