import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Loader2,
  Maximize2,
  X,
} from 'lucide-react';
import { getBookById } from '@/services/bible';
import {
  buildChapterArcData,
  type ChapterArcDataset,
} from '@/services/study-data';
import { cn } from '@/lib/utils';

interface BibleArcDiagramProps {
  bookId: number;
  chapter: number;
  onSelectChapter?: (bookId: number, chapter: number) => void;
}

type FocusMode = 'all' | 'book' | 'chapter';
type DensityMode = 'full' | 'medium' | 'strong';

/** Maps canonical distance (0..1) to the iconic BibleViz rainbow hue. */
function arcHue(distanceFrac: number): number {
  // Short: deep blue/violet (235) -> Medium: cyan/green/yellow -> Long: orange/red/magenta (0/335)
  const clamped = Math.max(0, Math.min(1, distanceFrac));
  return Math.round(240 - clamped * 240);
}

const CANVAS_W = 2400;
const CANVAS_H = 1260;
const BASELINE_Y = 1140;
const PAD_X = 48;

export function BibleArcDiagram({
  bookId,
  chapter,
}: BibleArcDiagramProps) {
  const [dataset, setDataset] = useState<ChapterArcDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [focusMode, setFocusMode] = useState<FocusMode>('all');
  const [density, setDensity] = useState<DensityMode>('full');
  const [fullscreen, setFullscreen] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fsCanvasRef = useRef<HTMLCanvasElement | null>(null);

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

  const activeBook = getBookById(bookId);

  const activeBookRange = useMemo(
    () => dataset?.bookRanges.find((r) => r.id === bookId) || null,
    [dataset, bookId]
  );

  const activeChapterIdx = useMemo(() => {
    if (!dataset) return -1;
    return dataset.chapterIndexByKey[`${bookId}:${chapter}`] ?? -1;
  }, [dataset, bookId, chapter]);

  const minCount = density === 'strong' ? 4 : density === 'medium' ? 2 : 1;

  // Count stats for the active focus
  const stats = useMemo(() => {
    if (!dataset) return { shownEdges: 0, linkedRefs: 0 };
    let shownEdges = 0;
    let linkedRefs = 0;
    for (let i = 0; i < dataset.edges.length; i++) {
      const e = dataset.edges[i];
      if (e.count < minCount) continue;
      if (focusMode === 'all') {
        shownEdges++;
        linkedRefs += e.count;
      } else if (focusMode === 'book' && activeBookRange) {
        const hit =
          (e.from >= activeBookRange.startIdx && e.from < activeBookRange.endIdx) ||
          (e.to >= activeBookRange.startIdx && e.to < activeBookRange.endIdx);
        if (hit) {
          shownEdges++;
          linkedRefs += e.count;
        }
      } else if (focusMode === 'chapter' && activeChapterIdx >= 0) {
        if (e.from === activeChapterIdx || e.to === activeChapterIdx) {
          shownEdges++;
          linkedRefs += e.count;
        }
      }
    }
    return { shownEdges, linkedRefs };
  }, [dataset, minCount, focusMode, activeBookRange, activeChapterIdx]);

  const drawToCanvas = (canvas: HTMLCanvasElement | null) => {
    if (!canvas || !dataset || dataset.edges.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const plotW = CANVAS_W - PAD_X * 2;
    const total = dataset.totalChapters;
    const xOf = (idx: number) => PAD_X + (idx / Math.max(1, total - 1)) * plotW;

    // Deep dark gallery backdrop
    ctx.fillStyle = '#0c0e13';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Subtle title watermark
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.font = '700 30px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    const heading =
      focusMode === 'book'
        ? `Bible Cross-References · ${activeBook.name}`
        : focusMode === 'chapter'
          ? `Bible Cross-References · ${activeBook.name} ${chapter}`
          : 'Bible Cross-References · Full Canon Arc Diagram';
    ctx.fillText(heading, PAD_X, 58);

    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `${stats.shownEdges.toLocaleString()} chapter links · ${stats.linkedRefs.toLocaleString()} verse refs (OpenBible.info TSK)`,
      PAD_X,
      90
    );

    const drawArc = (from: number, to: number, alpha: number, lineWidth: number, sat = 90, light = 58) => {
      const x1 = xOf(from);
      const x2 = xOf(to);
      const dist = Math.abs(x2 - x1);
      const radius = dist / 2;
      const cx = (x1 + x2) / 2;
      const distFrac = Math.abs(to - from) / total;
      const hue = arcHue(distFrac);
      ctx.strokeStyle = `hsla(${hue}, ${sat}%, ${light}%, ${alpha})`;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      ctx.arc(cx, BASELINE_Y, Math.min(radius, BASELINE_Y - 108), Math.PI, 0, false);
      ctx.stroke();
    };

    // Pass 1: background tapestry
    ctx.globalCompositeOperation = focusMode === 'all' ? 'lighter' : 'source-over';
    const step = focusMode === 'all' && density === 'full' && dataset.edges.length > 35000 ? 1 : 1;
    for (let i = 0; i < dataset.edges.length; i += step) {
      const e = dataset.edges[i];
      if (e.count < minCount) continue;

      if (focusMode === 'all') {
        const a = Math.min(0.45, 0.055 + Math.log10(e.count + 1) * 0.14);
        const lw = Math.min(2.2, 0.65 + Math.log10(e.count + 1) * 0.7);
        drawArc(e.from, e.to, a, lw, 92, 58);
      } else {
        drawArc(e.from, e.to, 0.045, 0.6, 20, 45);
      }
    }

    // Pass 2: bright highlighted arcs for selected book or chapter
    if (focusMode !== 'all') {
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < dataset.edges.length; i++) {
        const e = dataset.edges[i];
        if (e.count < minCount) continue;
        const isHit =
          focusMode === 'book' && activeBookRange
            ? (e.from >= activeBookRange.startIdx && e.from < activeBookRange.endIdx) ||
              (e.to >= activeBookRange.startIdx && e.to < activeBookRange.endIdx)
            : focusMode === 'chapter' && activeChapterIdx >= 0
              ? e.from === activeChapterIdx || e.to === activeChapterIdx
              : false;
        if (!isHit) continue;
        const a = Math.min(0.92, 0.35 + Math.log10(e.count + 1) * 0.38);
        const lw = Math.min(4.2, 1.3 + Math.log10(e.count + 1) * 1.5);
        drawArc(e.from, e.to, a, lw, 98, 65);
      }
    }

    ctx.globalCompositeOperation = 'source-over';

    // Bottom alternating book bars (BibleViz signature!)
    const barY = BASELINE_Y + 8;
    const barH = 38;
    for (let i = 0; i < dataset.bookRanges.length; i++) {
      const r = dataset.bookRanges[i];
      const x1 = xOf(r.startIdx);
      const x2 = xOf(r.endIdx - 1) + plotW / total;
      const w = Math.max(1.5, x2 - x1 - 1);
      const isActiveBook = r.id === bookId && focusMode !== 'all';
      if (isActiveBook) {
        ctx.fillStyle = '#f9bd3b';
      } else {
        ctx.fillStyle = i % 2 === 0 ? '#d8dde6' : '#525866';
      }
      ctx.fillRect(x1, barY, w, barH);
    }

    // Active chapter marker tick
    if (focusMode === 'chapter' && activeChapterIdx >= 0) {
      const x = xOf(activeChapterIdx);
      ctx.fillStyle = '#f9bd3b';
      ctx.fillRect(x - 3, BASELINE_Y - 12, 6, 62);
    }

    // OT | NT Divider (after Malachi, book 39)
    const malachi = dataset.bookRanges.find((r) => r.id === 39);
    if (malachi) {
      const dx = xOf(malachi.endIdx) - 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(dx, BASELINE_Y + 4);
      ctx.lineTo(dx, BASELINE_Y + 76);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Key landmark labels below bars
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = '600 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    const landmarks = [
      { id: 1, label: 'Gen' },
      { id: 2, label: 'Exod' },
      { id: 19, label: 'Psalms' },
      { id: 23, label: 'Isa' },
      { id: 40, label: 'Matt' },
      { id: 44, label: 'Acts' },
      { id: 45, label: 'Rom' },
      { id: 66, label: 'Rev' },
    ];
    for (const lm of landmarks) {
      const r = dataset.bookRanges.find((b) => b.id === lm.id);
      if (!r) continue;
      const cx = (xOf(r.startIdx) + xOf(r.endIdx - 1)) / 2;
      ctx.fillText(lm.label, cx, barY + barH + 34);
    }

    ctx.fillStyle = 'rgba(255,255,255,0.38)';
    ctx.font = '700 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('OLD TESTAMENT', PAD_X, BASELINE_Y + 108);
    ctx.textAlign = 'right';
    ctx.fillText('NEW TESTAMENT', CANVAS_W - PAD_X, BASELINE_Y + 108);
  };

  useEffect(() => {
    drawToCanvas(canvasRef.current);
    if (fullscreen) drawToCanvas(fsCanvasRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset, focusMode, density, bookId, chapter, fullscreen]);

  const handleSavePng = () => {
    const c = canvasRef.current;
    if (!c) return;
    try {
      const url = c.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      a.download =
        focusMode === 'all'
          ? 'scribepad-bible-arc-diagram-2400x1260.png'
          : `scribepad-arc-${activeBook.name.toLowerCase().replace(/\s+/g, '-')}.png`;
      a.click();
    } catch {
      // ignore on WebViews blocking blob downloads
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl bg-[#0c0e13] border border-border/60 px-4 py-14 flex flex-col items-center justify-center gap-2 text-white/75">
        <Loader2 className="w-6 h-6 animate-spin text-[#f9bd3b]" />
        <p className="text-xs font-semibold">Rendering Bible cross-reference arcs…</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {/* Controls Row */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'all', label: 'All Canon' },
              { id: 'book', label: activeBook.name },
              { id: 'chapter', label: `Ch ${chapter}` },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setFocusMode(m.id)}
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

        <div className="flex items-center gap-1">
          {(['full', 'medium', 'strong'] as DensityMode[]).map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDensity(d)}
              className={cn(
                'px-2 py-1 rounded-full text-[10px] font-bold capitalize transition-colors',
                density === d
                  ? 'bg-foreground text-background'
                  : 'bg-surface-low text-muted-foreground hover:text-foreground'
              )}
            >
              {d}
            </button>
          ))}
        </div>
      </div>

      {/* High-Res Canvas Arc Diagram */}
      <section className="relative rounded-2xl overflow-hidden border border-border/60 bg-[#0c0e13]">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="w-full h-auto block"
        />

        <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleSavePng}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-white text-[10px] font-bold backdrop-blur"
            title="Save 2400×1260 PNG"
          >
            <Download className="w-3 h-3" />
            <span>PNG</span>
          </button>
          <button
            type="button"
            onClick={() => setFullscreen(true)}
            className="w-7 h-7 rounded-full bg-black/65 hover:bg-black/85 border border-white/20 text-white flex items-center justify-center backdrop-blur"
            aria-label="Open arc diagram fullscreen"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      <p className="text-[10px] text-muted-foreground text-center leading-relaxed px-2">
        Generated at <strong>2400 × 1260 px</strong> from OpenBible.info TSK cross-references (CC-BY). Arc color shows canonical distance — short links in blue/violet, long links across Scripture in gold/crimson.
      </p>

      {/* Fullscreen Viewer */}
      {fullscreen && (
        <div className="fixed inset-0 z-50 bg-[#0c0e13] flex flex-col">
          <div className="px-4 h-12 flex items-center justify-between text-white border-b border-white/15 shrink-0">
            <span className="text-xs font-bold truncate">
              Bible Cross-Reference Arc Diagram · {focusMode === 'all' ? 'Full Canon' : `${activeBook.name}${focusMode === 'chapter' ? ` ${chapter}` : ''}`}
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
          <div className="flex-1 overflow-auto flex items-center justify-center p-2">
            <canvas
              ref={fsCanvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              className="w-full max-w-[1600px] h-auto block"
            />
          </div>
        </div>
      )}
    </div>
  );
}
