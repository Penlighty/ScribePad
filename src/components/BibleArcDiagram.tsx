import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Download,
  Loader2,
  Maximize2,
  X,
} from 'lucide-react';
import { BIBLE_BOOKS, fetchChapter, getBookById } from '@/services/bible';
import {
  type BookVerseConnection,
  buildChapterArcData,
  type ChapterArcDataset,
  type ChapterArcEdge,
  lookupBookVerseConnections,
} from '@/services/study-data';
import { cn } from '@/lib/utils';

interface BibleArcDiagramProps {
  bookId: number;
  chapter: number;
  version?: string;
  isFullDownloaded?: boolean;
  isDownloading?: boolean;
  downloadPct?: number;
  onDownloadFull?: () => void;
  onOpenVerse?: (target: { bookId: number; chapter: number; verse: number }) => void;
  onInsertConnection?: (conn: BookVerseConnection, quotes?: { from: string; to: string }) => void;
}

type FocusMode = 'book' | 'chapter' | 'all';

function arcHue(distanceFrac: number): number {
  const clamped = Math.max(0, Math.min(1, distanceFrac));
  return Math.round(235 - clamped * 235);
}

const SVG_W = 720;
const SVG_H = 380;
const BASELINE_Y = 312;
const PAD_X = 20;

export function BibleArcDiagram({
  bookId,
  chapter,
  version = 'NKJV',
  isFullDownloaded = false,
  isDownloading = false,
  downloadPct = 0,
  onDownloadFull,
  onOpenVerse,
  onInsertConnection,
}: BibleArcDiagramProps) {
  const [dataset, setDataset] = useState<ChapterArcDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [focusMode, setFocusMode] = useState<FocusMode>('book');
  const [selectedBookId, setSelectedBookId] = useState<number>(bookId);
  const [targetBookFilter, setTargetBookFilter] = useState<number | null>(null);
  const [selectedEdge, setSelectedEdge] = useState<ChapterArcEdge | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  // Verse-to-verse connections for the selected book
  const [verseLinks, setVerseLinks] = useState<BookVerseConnection[]>([]);
  const [linksLoading, setLinksLoading] = useState(false);
  const [expandedLinkId, setExpandedLinkId] = useState<string | null>(null);
  const [pairQuotes, setPairQuotes] = useState<Record<string, { from: string; to: string }>>({});
  const [pairBusy, setPairBusy] = useState<Record<string, boolean>>({});
  const chapterCacheRef = useRef<Map<string, Record<number, string>>>(new Map());

  useEffect(() => {
    setSelectedBookId(bookId);
    setTargetBookFilter(null);
  }, [bookId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    buildChapterArcData(selectedBookId)
      .then((data) => {
        if (!cancelled) setDataset(data);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedBookId, isFullDownloaded]);

  // Load exact verse-to-verse links for the selected book (optionally filtered to targetBookFilter)
  useEffect(() => {
    let cancelled = false;
    setLinksLoading(true);
    setExpandedLinkId(null);
    lookupBookVerseConnections(selectedBookId, targetBookFilter, 50)
      .then((list) => {
        if (!cancelled) setVerseLinks(list);
      })
      .finally(() => {
        if (!cancelled) setLinksLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedBookId, targetBookFilter, isFullDownloaded]);

  const getVerseText = useCallback(
    async (bId: number, ch: number, vStart: number, vEnd?: number): Promise<string> => {
      const chKey = `${version}_${bId}_${ch}`;
      let verseMap = chapterCacheRef.current.get(chKey);
      if (!verseMap) {
        const list = await fetchChapter(version, bId, ch);
        verseMap = {};
        for (const v of list) {
          verseMap[v.verse] = v.text.replace(/\s+/g, ' ').trim();
        }
        chapterCacheRef.current.set(chKey, verseMap);
      }
      const end = vEnd && vEnd >= vStart ? Math.min(vEnd, vStart + 3) : vStart;
      const parts: string[] = [];
      for (let vn = vStart; vn <= end; vn++) {
        if (verseMap[vn]) parts.push(end > vStart ? `${vn} ${verseMap[vn]}` : verseMap[vn]);
      }
      return parts.join(' ').trim() || 'Verse text unavailable offline.';
    },
    [version]
  );

  const toggleLinkExpand = async (conn: BookVerseConnection) => {
    if (expandedLinkId === conn.id) {
      setExpandedLinkId(null);
      return;
    }
    setExpandedLinkId(conn.id);
    if (pairQuotes[conn.id]) return;
    setPairBusy((p) => ({ ...p, [conn.id]: true }));
    try {
      const [fromTxt, toTxt] = await Promise.all([
        getVerseText(conn.fromBookId, conn.fromChapter, conn.fromVerse),
        conn.toBookId && conn.toChapter && conn.toVerse
          ? getVerseText(conn.toBookId, conn.toChapter, conn.toVerse, conn.toEndVerse)
          : Promise.resolve('Verse text unavailable.'),
      ]);
      setPairQuotes((p) => ({ ...p, [conn.id]: { from: fromTxt, to: toTxt } }));
    } catch {
      setPairQuotes((p) => ({
        ...p,
        [conn.id]: { from: 'Could not load quote.', to: 'Could not load quote.' },
      }));
    } finally {
      setPairBusy((p) => ({ ...p, [conn.id]: false }));
    }
  };

  const activeBook = getBookById(selectedBookId);

  const chapterToBookMap = useMemo(() => {
    const arr: { id: number; name: string; ch: number }[] = [];
    if (!dataset) return arr;
    for (const r of dataset.bookRanges) {
      for (let ch = 1; ch <= r.chapters; ch++) {
        arr.push({ id: r.id, name: r.name, ch });
      }
    }
    return arr;
  }, [dataset]);

  const activeBookRange = useMemo(
    () => dataset?.bookRanges.find((r) => r.id === selectedBookId) || null,
    [dataset, selectedBookId]
  );

  const activeChapterIdx = useMemo(() => {
    if (!dataset) return -1;
    const ch = selectedBookId === bookId ? chapter : 1;
    return dataset.chapterIndexByKey[`${selectedBookId}:${ch}`] ?? -1;
  }, [dataset, selectedBookId, bookId, chapter]);

  const plottedArcs = useMemo(() => {
    if (!dataset || dataset.edges.length === 0) return [];
    let filtered: ChapterArcEdge[];
    if (focusMode === 'all') {
      filtered = dataset.edges.slice();
    } else if (focusMode === 'book' && activeBookRange) {
      filtered = dataset.edges.filter((e) => {
        const hitFrom = e.from >= activeBookRange.startIdx && e.from < activeBookRange.endIdx;
        const hitTo = e.to >= activeBookRange.startIdx && e.to < activeBookRange.endIdx;
        if (!hitFrom && !hitTo) return false;
        if (targetBookFilter !== null) {
          const otherIdx = hitFrom ? e.to : e.from;
          const otherRange = dataset.bookRanges.find((r) => r.id === targetBookFilter);
          if (!otherRange) return false;
          return otherIdx >= otherRange.startIdx && otherIdx < otherRange.endIdx;
        }
        return true;
      });
    } else if (focusMode === 'chapter' && activeChapterIdx >= 0) {
      filtered = dataset.edges.filter(
        (e) => e.from === activeChapterIdx || e.to === activeChapterIdx
      );
    } else {
      filtered = dataset.edges.slice();
    }
    filtered.sort((a, b) => b.count - a.count || b.maxVotes - a.maxVotes);
    return filtered.slice(0, focusMode === 'all' ? 120 : 90);
  }, [dataset, focusMode, activeBookRange, activeChapterIdx, targetBookFilter]);

  const maxEdgeCount = useMemo(
    () => Math.max(1, ...plottedArcs.map((e) => e.count)),
    [plottedArcs]
  );

  // Connected books summary chips (for selectedBookId)
  const connectedBooks = useMemo(() => {
    if (!dataset || !activeBookRange) return [];
    const counts = new Map<number, { id: number; name: string; count: number }>();
    for (const e of dataset.edges) {
      const hitFrom = e.from >= activeBookRange.startIdx && e.from < activeBookRange.endIdx;
      const hitTo = e.to >= activeBookRange.startIdx && e.to < activeBookRange.endIdx;
      if (!hitFrom && !hitTo) continue;
      const otherIdx = hitFrom ? e.to : e.from;
      const other = chapterToBookMap[otherIdx];
      if (!other || other.id === selectedBookId) continue;
      const prev = counts.get(other.id);
      if (prev) prev.count += e.count;
      else counts.set(other.id, { id: other.id, name: other.name, count: e.count });
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);
  }, [dataset, activeBookRange, chapterToBookMap, selectedBookId]);

  const renderSvg = (isFs: boolean) => {
    if (!dataset) return null;
    const plotW = SVG_W - PAD_X * 2;
    const total = Math.max(1, dataset.totalChapters - 1);
    const xOf = (idx: number) => PAD_X + (idx / total) * plotW;

    const malachi = dataset.bookRanges.find((r) => r.id === 39);
    const otNtX = malachi ? xOf(malachi.endIdx) - 1 : SVG_W / 2;

    const landmarks = [
      { id: 1, label: 'Gen' },
      { id: 19, label: 'Ps' },
      { id: 23, label: 'Isa' },
      { id: 40, label: 'Matt' },
      { id: 45, label: 'Rom' },
      { id: 66, label: 'Rev' },
    ];

    return (
      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className={cn('w-full block select-none', isFs ? 'max-w-4xl h-auto' : 'h-auto')}
        role="img"
        aria-label="Interactive Bible connection arc map"
      >
        <rect width={SVG_W} height={SVG_H} fill="#161513" />

        <g>
          {plottedArcs.map((e, idx) => {
            const x1 = xOf(e.from);
            const x2 = xOf(e.to);
            const r = Math.min((x2 - x1) / 2, BASELINE_Y - 26);
            const distFrac = Math.abs(e.to - e.from) / total;
            const hue = arcHue(distFrac);
            const isSel =
              selectedEdge && selectedEdge.from === e.from && selectedEdge.to === e.to;
            const strength = e.count / maxEdgeCount;
            const strokeW = isSel ? 3.2 : 0.8 + strength * 2.2;
            const opacity = isSel ? 1 : selectedEdge ? 0.2 : 0.35 + strength * 0.5;
            const d = `M ${x1.toFixed(1)} ${BASELINE_Y} A ${r.toFixed(1)} ${r.toFixed(1)} 0 0 1 ${x2.toFixed(1)} ${BASELINE_Y}`;
            return (
              <path
                key={`${e.from}-${e.to}-${idx}`}
                d={d}
                fill="none"
                stroke={`hsl(${hue}, 88%, ${isSel ? 70 : 60}%)`}
                strokeWidth={strokeW}
                strokeOpacity={opacity}
                strokeLinecap="round"
                className="cursor-pointer transition-opacity duration-150"
                onClick={() => setSelectedEdge(isSel ? null : e)}
              />
            );
          })}
        </g>

        <line
          x1={otNtX}
          y1={BASELINE_Y - 4}
          x2={otNtX}
          y2={BASELINE_Y + 34}
          stroke="rgba(255,255,255,0.45)"
          strokeWidth={1.2}
          strokeDasharray="3 3"
        />

        <g>
          {dataset.bookRanges.map((b, i) => {
            const x1 = xOf(b.startIdx);
            const x2 = xOf(b.endIdx - 1) + plotW / total;
            const w = Math.max(2, x2 - x1 - 0.6);
            const isActive = b.id === selectedBookId && focusMode !== 'all';
            const isTarget = targetBookFilter !== null && b.id === targetBookFilter;
            return (
              <rect
                key={b.id}
                x={x1}
                y={BASELINE_Y + 4}
                width={w}
                height={isActive || isTarget ? 22 : 16}
                rx={1.5}
                fill={
                  isActive
                    ? '#f9bd3b'
                    : isTarget
                      ? '#38bdf8'
                      : i % 2 === 0
                        ? '#d8d3cb'
                        : '#57534e'
                }
                className="cursor-pointer transition-colors duration-150"
                onClick={() => {
                  setSelectedBookId(b.id);
                  setTargetBookFilter(null);
                  setFocusMode('book');
                  setSelectedEdge(null);
                }}
              >
                <title>{b.name}</title>
              </rect>
            );
          })}
        </g>

        {focusMode === 'chapter' && activeChapterIdx >= 0 && (
          <rect
            x={xOf(activeChapterIdx) - 2}
            y={BASELINE_Y - 6}
            width={4}
            height={34}
            rx={1}
            fill="#f9bd3b"
          />
        )}

        <g fill="rgba(255,255,255,0.62)" fontSize={11} fontWeight={600} textAnchor="middle">
          {landmarks.map((lm) => {
            const r = dataset.bookRanges.find((b) => b.id === lm.id);
            if (!r) return null;
            const cx = (xOf(r.startIdx) + xOf(r.endIdx - 1)) / 2;
            return (
              <text
                key={lm.id}
                x={cx}
                y={BASELINE_Y + 42}
                className="cursor-pointer hover:fill-[#f9bd3b]"
                onClick={() => {
                  setSelectedBookId(lm.id);
                  setTargetBookFilter(null);
                  setFocusMode('book');
                  setSelectedEdge(null);
                }}
              >
                {lm.label}
              </text>
            );
          })}
        </g>

        <text x={PAD_X} y={SVG_H - 10} fill="rgba(255,255,255,0.38)" fontSize={10} fontWeight={700}>
          OLD TESTAMENT
        </text>
        <text
          x={SVG_W - PAD_X}
          y={SVG_H - 10}
          fill="rgba(255,255,255,0.38)"
          fontSize={10}
          fontWeight={700}
          textAnchor="end"
        >
          NEW TESTAMENT
        </text>
      </svg>
    );
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-[#161513] border border-border/60 px-4 py-12 flex flex-col items-center justify-center gap-2 text-white/75">
        <Loader2 className="w-6 h-6 animate-spin text-[#f9bd3b]" />
        <p className="text-xs font-semibold">Building interactive Connection Map…</p>
      </div>
    );
  }

  if (dataset?.needsDownload) {
    return (
      <div className="rounded-2xl bg-card border border-border/60 p-6 text-center space-y-3">
        <p className="text-sm font-bold">Offline Connection Map</p>
        <p className="text-xs text-muted-foreground max-w-xs mx-auto leading-relaxed">
          Connect online to view any book’s connection map live, or download the full Related Verses offline pack in Library.
        </p>
        {onDownloadFull && (
          <button
            type="button"
            disabled={isDownloading}
            onClick={onDownloadFull}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full btn-honey text-xs font-bold disabled:opacity-60"
          >
            {isDownloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span>{isDownloading ? `${downloadPct}%` : 'Download Offline Pack (7.9 MB)'}</span>
          </button>
        )}
      </div>
    );
  }

  const selFrom = selectedEdge ? chapterToBookMap[selectedEdge.from] : null;
  const selTo = selectedEdge ? chapterToBookMap[selectedEdge.to] : null;
  const otBooks = BIBLE_BOOKS.filter((b) => b.id <= 39);
  const ntBooks = BIBLE_BOOKS.filter((b) => b.id >= 40);
  const shownCh = selectedBookId === bookId ? chapter : 1;

  return (
    <div className="space-y-3">
      {/* Book Selector + Focus Pills */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="relative inline-flex items-center">
          <select
            value={selectedBookId}
            onChange={(e) => {
              const id = Number(e.target.value);
              setSelectedBookId(id);
              setTargetBookFilter(null);
              if (focusMode === 'all') setFocusMode('book');
              setSelectedEdge(null);
            }}
            aria-label="Select book for connection map"
            className="appearance-none pl-3.5 pr-8 py-1.5 rounded-full bg-card border border-border/70 text-xs font-extrabold tracking-tight text-foreground outline-none focus:ring-2 focus:ring-secondary/40 cursor-pointer"
          >
            <optgroup label="Old Testament">
              {otBooks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="New Testament">
              {ntBooks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </optgroup>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-muted-foreground pointer-events-none absolute right-2.5" />
        </div>

        <div className="flex items-center gap-1">
          {(
            [
              { id: 'book', label: 'Book' },
              { id: 'chapter', label: `Ch ${shownCh}` },
              { id: 'all', label: 'All Canon' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setFocusMode(m.id);
                setTargetBookFilter(null);
                setSelectedEdge(null);
              }}
              className={cn(
                'px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors whitespace-nowrap',
                focusMode === m.id
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-surface-low text-foreground hover:bg-surface-mid'
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Gentle prompt if user picks All Canon before downloading full 7.9 MB dataset */}
      {focusMode === 'all' && dataset?.isBookOnlyOnline && (
        <div className="rounded-2xl bg-card border border-border/60 px-3.5 py-2.5 flex items-center justify-between gap-2">
          <p className="text-[11px] text-muted-foreground">
            Currently showing <strong className="text-foreground">{activeBook.name}</strong> links. Download full index for all 66 books at once.
          </p>
          {onDownloadFull && (
            <button
              type="button"
              disabled={isDownloading}
              onClick={onDownloadFull}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full btn-honey text-[10px] font-bold shrink-0"
            >
              <Download className="w-3 h-3" />
              <span>{isDownloading ? `${downloadPct}%` : 'Get All'}</span>
            </button>
          )}
        </div>
      )}

      {/* Smooth Vector SVG Arc Chart */}
      <section className="relative rounded-2xl overflow-hidden border border-border/60 bg-[#161513]">
        {renderSvg(false)}
        <button
          type="button"
          onClick={() => setFullscreen(true)}
          className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/60 hover:bg-black/85 border border-white/20 text-white flex items-center justify-center backdrop-blur"
          aria-label="Open connection map fullscreen"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </section>

      {/* Selected Arc Detail Card */}
      {selectedEdge && selFrom && selTo && (
        <div className="rounded-2xl bg-card border border-border/60 px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-extrabold">
              <span className="truncate">
                {selFrom.name} {selFrom.ch}
              </span>
              <ArrowRight className="w-3.5 h-3.5 text-secondary shrink-0" />
              <span className="truncate">
                {selTo.name} {selTo.ch}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {selectedEdge.count} verse connection{selectedEdge.count === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSelectedEdge(null)}
            className="w-7 h-7 rounded-full bg-surface-low flex items-center justify-center shrink-0"
            aria-label="Clear selection"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filter by Connected Book */}
      {connectedBooks.length > 0 && (
        <section className="rounded-2xl bg-card border border-border/60 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              {activeBook.name} connects most with
            </p>
            {targetBookFilter !== null && (
              <button
                type="button"
                onClick={() => setTargetBookFilter(null)}
                className="text-[10px] font-bold text-secondary hover:underline"
              >
                All books
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {connectedBooks.map((cb) => {
              const active = targetBookFilter === cb.id;
              return (
                <button
                  key={cb.id}
                  type="button"
                  onClick={() => setTargetBookFilter(active ? null : cb.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors',
                    active
                      ? 'bg-secondary text-secondary-foreground'
                      : 'bg-surface-low hover:bg-secondary/15 text-foreground'
                  )}
                >
                  <span>{cb.name}</span>
                  <span
                    className={cn(
                      'text-[10px]',
                      active ? 'text-secondary-foreground/80' : 'text-muted-foreground'
                    )}
                  >
                    {cb.count}
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Exact Verse-to-Verse Connections inside Selected Book */}
      <section className="rounded-2xl bg-card border border-border/60 divide-y divide-border/50 overflow-hidden">
        <div className="px-4 py-2.5 flex items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            {targetBookFilter
              ? `${activeBook.name} ↔ ${getBookById(targetBookFilter).name} Verses`
              : `${activeBook.name} Verse Connections`}
          </p>
          <span className="text-[10px] text-muted-foreground">Tap to quote both</span>
        </div>

        {linksLoading ? (
          <div className="px-4 py-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Loading connected verses…</span>
          </div>
        ) : verseLinks.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-muted-foreground">
            No verse connections found for this selection.
          </p>
        ) : (
          verseLinks.map((conn) => {
            const isOpen = expandedLinkId === conn.id;
            const pq = pairQuotes[conn.id];
            const busy = Boolean(pairBusy[conn.id]);
            return (
              <div key={conn.id} className="px-4 py-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void toggleLinkExpand(conn)}
                    className="flex-1 min-w-0 flex items-center flex-wrap gap-x-1.5 gap-y-0.5 text-left group"
                  >
                    <span className="text-xs font-extrabold group-hover:text-secondary transition-colors">
                      {conn.fromDisplay}
                    </span>
                    <ArrowRight className="w-3 h-3 text-muted-foreground shrink-0" />
                    <span className="text-xs font-bold text-foreground/85 group-hover:text-secondary transition-colors">
                      {conn.toDisplay}
                    </span>
                    {isOpen ? (
                      <ChevronUp className="w-3.5 h-3.5 text-muted-foreground shrink-0 ml-auto" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0 ml-auto" />
                    )}
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {onInsertConnection && (
                      <button
                        type="button"
                        onClick={() => onInsertConnection(conn, pq)}
                        className="px-2 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold transition-colors"
                      >
                        + Note
                      </button>
                    )}
                    {onOpenVerse && conn.toBookId && conn.toChapter && conn.toVerse && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenVerse({
                            bookId: conn.toBookId!,
                            chapter: conn.toChapter!,
                            verse: conn.toVerse!,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-low text-[10px] font-bold hover:bg-surface-mid shrink-0"
                      >
                        <BookOpen className="w-3 h-3" />
                        <span>Read</span>
                      </button>
                    )}
                  </div>
                </div>

                {isOpen && (
                  <div className="space-y-1.5 rounded-xl bg-surface-low/70 p-3">
                    {busy && !pq ? (
                      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>Loading verses ({version})…</span>
                      </div>
                    ) : pq ? (
                      <>
                        <div className="space-y-0.5">
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                            {conn.fromDisplay}
                          </p>
                          <p className="text-xs leading-relaxed text-foreground/90">“{pq.from}”</p>
                        </div>
                        <div className="pt-1.5 border-t border-border/50 space-y-0.5">
                          <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                            {conn.toDisplay}
                          </p>
                          <p className="text-xs leading-relaxed text-foreground/90">“{pq.to}”</p>
                        </div>
                      </>
                    ) : null}
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* Fullscreen Lightbox */}
      {fullscreen && (
        <div className="fixed inset-0 z-50 bg-[#161513] flex flex-col">
          <div className="px-4 h-12 flex items-center justify-between text-white border-b border-white/15 shrink-0">
            <span className="text-xs font-bold truncate">
              Connection Map · {focusMode === 'all' ? 'All Canon' : activeBook.name}
            </span>
            <button
              type="button"
              onClick={() => setFullscreen(false)}
              className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center"
              aria-label="Close fullscreen"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex-1 overflow-auto flex items-center justify-center p-3">
            {renderSvg(true)}
          </div>
        </div>
      )}
    </div>
  );
}
