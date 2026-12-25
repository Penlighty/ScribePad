import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  Maximize2,
  X,
} from 'lucide-react';
import { getBookById } from '@/services/bible';
import {
  buildChapterArcData,
  type ChapterArcDataset,
  type ChapterArcEdge,
} from '@/services/study-data';
import { cn } from '@/lib/utils';

interface BibleArcDiagramProps {
  bookId: number;
  chapter: number;
  onJumpToBook?: (bookId: number) => void;
}

type FocusMode = 'all' | 'book' | 'chapter';

/** Maps canonical distance (0..1) to a vibrant spectrum hue. */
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
  onJumpToBook,
}: BibleArcDiagramProps) {
  const [dataset, setDataset] = useState<ChapterArcDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [focusMode, setFocusMode] = useState<FocusMode>('book');
  const [selectedBookId, setSelectedBookId] = useState<number>(bookId);
  const [selectedEdge, setSelectedEdge] = useState<ChapterArcEdge | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    setSelectedBookId(bookId);
  }, [bookId]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    buildChapterArcData()
      .then((data) => {
        if (!cancelled) setDataset(data);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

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
    return dataset.chapterIndexByKey[`${bookId}:${chapter}`] ?? -1;
  }, [dataset, bookId, chapter]);

  /**
   * Select a crisp, capped set of the strongest arcs (<= 110 vector paths)
   * so rendering & touch interaction stay buttery-smooth 60fps on every phone.
   */
  const plottedArcs = useMemo(() => {
    if (!dataset || dataset.edges.length === 0) return [];
    let filtered: ChapterArcEdge[];
    if (focusMode === 'all') {
      filtered = dataset.edges.slice();
    } else if (focusMode === 'book' && activeBookRange) {
      filtered = dataset.edges.filter(
        (e) =>
          (e.from >= activeBookRange.startIdx && e.from < activeBookRange.endIdx) ||
          (e.to >= activeBookRange.startIdx && e.to < activeBookRange.endIdx)
      );
    } else if (focusMode === 'chapter' && activeChapterIdx >= 0) {
      filtered = dataset.edges.filter(
        (e) => e.from === activeChapterIdx || e.to === activeChapterIdx
      );
    } else {
      filtered = dataset.edges.slice();
    }
    filtered.sort((a, b) => b.count - a.count || b.maxVotes - a.maxVotes);
    return filtered.slice(0, focusMode === 'all' ? 120 : 90);
  }, [dataset, focusMode, activeBookRange, activeChapterIdx]);

  const totalMatching = useMemo(() => {
    if (!dataset) return 0;
    if (focusMode === 'all') return dataset.totalVerseRefs;
    return plottedArcs.reduce((sum, e) => sum + e.count, 0);
  }, [dataset, focusMode, plottedArcs]);

  const maxEdgeCount = useMemo(
    () => Math.max(1, ...plottedArcs.map((e) => e.count)),
    [plottedArcs]
  );

  // Top connected books for quick interactive chips below the chart
  const connectedBooks = useMemo(() => {
    if (!dataset || plottedArcs.length === 0 || focusMode === 'all') return [];
    const counts = new Map<number, { id: number; name: string; count: number }>();
    for (const e of plottedArcs) {
      const a = chapterToBookMap[e.from];
      const b = chapterToBookMap[e.to];
      if (!a || !b) continue;
      const other = a.id === selectedBookId ? b : a;
      if (other.id === selectedBookId) continue;
      const prev = counts.get(other.id);
      if (prev) prev.count += e.count;
      else counts.set(other.id, { id: other.id, name: other.name, count: e.count });
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [dataset, plottedArcs, focusMode, chapterToBookMap, selectedBookId]);

  const renderSvg = (isFs: boolean) => {
    if (!dataset) return null;
    const plotW = SVG_W - PAD_X * 2;
    const total = Math.max(1, dataset.totalChapters - 1);
    const xOf = (idx: number) => PAD_X + (idx / total) * plotW;

    const malachi = dataset.bookRanges.find((r) => r.id === 39);
    const otNtX = malachi ? xOf(malachi.endIdx) - 1 : SVG_W / 2;

    const landmarks = [
      { id: 1, label: 'Gen' },
      { id: 2, label: 'Exod' },
      { id: 19, label: 'Ps' },
      { id: 23, label: 'Isa' },
      { id: 40, label: 'Matt' },
      { id: 44, label: 'Acts' },
      { id: 45, label: 'Rom' },
      { id: 66, label: 'Rev' },
    ];

    return (
      <svg
        viewBox={`0 0 ${SVG_W} ${SVG_H}`}
        className={cn('w-full block select-none', isFs ? 'max-w-4xl h-auto' : 'h-auto')}
        role="img"
        aria-label="Interactive Bible cross-reference arc chart"
      >
        <rect width={SVG_W} height={SVG_H} fill="#161513" />

        {/* Subtle arcs (capped for instant 60fps mobile rendering) */}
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
            const opacity = isSel ? 1 : selectedEdge ? 0.2 : 0.32 + strength * 0.52;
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

        {/* OT | NT Divider */}
        <line
          x1={otNtX}
          y1={BASELINE_Y - 4}
          x2={otNtX}
          y2={BASELINE_Y + 34}
          stroke="rgba(255,255,255,0.45)"
          strokeWidth={1.2}
          strokeDasharray="3 3"
        />

        {/* Interactive Book Bars along the bottom */}
        <g>
          {dataset.bookRanges.map((b, i) => {
            const x1 = xOf(b.startIdx);
            const x2 = xOf(b.endIdx - 1) + plotW / total;
            const w = Math.max(2, x2 - x1 - 0.6);
            const isActive = b.id === selectedBookId && focusMode !== 'all';
            return (
              <rect
                key={b.id}
                x={x1}
                y={BASELINE_Y + 4}
                width={w}
                height={isActive ? 22 : 16}
                rx={1.5}
                fill={isActive ? '#f9bd3b' : i % 2 === 0 ? '#d8d3cb' : '#57534e'}
                className="cursor-pointer transition-colors duration-150"
                onClick={() => {
                  setSelectedBookId(b.id);
                  setFocusMode('book');
                  setSelectedEdge(null);
                }}
              >
                <title>{b.name}</title>
              </rect>
            );
          })}
        </g>

        {/* Active Chapter Tick */}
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

        {/* Landmark Labels */}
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
                  setFocusMode('book');
                  setSelectedEdge(null);
                }}
              >
                {lm.label}
              </text>
            );
          })}
        </g>

        {/* OT / NT captions */}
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
        <p className="text-xs font-semibold">Building interactive arc chart…</p>
      </div>
    );
  }

  const selFrom = selectedEdge ? chapterToBookMap[selectedEdge.from] : null;
  const selTo = selectedEdge ? chapterToBookMap[selectedEdge.to] : null;

  return (
    <div className="space-y-3">
      {/* Focus Controls */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'book', label: activeBook.name },
              { id: 'chapter', label: `Ch ${chapter}` },
              { id: 'all', label: 'Top Canon' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                setFocusMode(m.id);
                setSelectedEdge(null);
              }}
              className={cn(
                'px-3 py-1 rounded-full text-[11px] font-bold transition-colors whitespace-nowrap',
                focusMode === m.id
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-surface-low text-foreground hover:bg-surface-mid'
              )}
            >
              {m.label}
            </button>
          ))}
        </div>
        <span className="text-[10px] font-semibold text-muted-foreground">
          {plottedArcs.length} top arcs · {totalMatching.toLocaleString()} links
        </span>
      </div>

      {/* Smooth Vector SVG Chart */}
      <section className="relative rounded-2xl overflow-hidden border border-border/60 bg-[#161513]">
        {renderSvg(false)}
        <button
          type="button"
          onClick={() => setFullscreen(true)}
          className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-black/60 hover:bg-black/85 border border-white/20 text-white flex items-center justify-center backdrop-blur"
          aria-label="Open arc chart fullscreen"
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
              {selectedEdge.count} cross-reference{selectedEdge.count === 1 ? '' : 's'} · peak{' '}
              {selectedEdge.maxVotes} votes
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

      {/* Interactive Connected Book Chips (tap to filter quoted verse list!) */}
      {connectedBooks.length > 0 && (
        <section className="rounded-2xl bg-card border border-border/60 p-3 space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Tap a book bar above or chip below to see quoted links
          </p>
          <div className="flex flex-wrap gap-1.5">
            {connectedBooks.map((cb) => (
              <button
                key={cb.id}
                type="button"
                onClick={() => {
                  if (onJumpToBook) {
                    onJumpToBook(cb.id);
                  } else {
                    setSelectedBookId(cb.id);
                    setFocusMode('book');
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-low hover:bg-secondary/15 text-[11px] font-bold transition-colors"
              >
                <span>{cb.name}</span>
                <span className="text-[10px] text-muted-foreground">{cb.count}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Fullscreen Lightbox */}
      {fullscreen && (
        <div className="fixed inset-0 z-50 bg-[#161513] flex flex-col">
          <div className="px-4 h-12 flex items-center justify-between text-white border-b border-white/15 shrink-0">
            <span className="text-xs font-bold truncate">
              Interactive Arc Chart · {focusMode === 'all' ? 'Top Canon' : activeBook.name}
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
