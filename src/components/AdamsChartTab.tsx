import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  FileText,
  Layers,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  ScrollText,
  Trash2,
  X,
} from 'lucide-react';
import {
  ADAMS_COMPOSITE_URL,
  ADAMS_KEY_URL,
  ADAMS_PANELS,
  ADAMS_TOTAL_BYTES,
  type AdamsOfflineMeta,
  downloadAdamsChartOffline,
  getAdamsImageSrc,
  getAdamsOfflineMeta,
  removeAdamsChartOffline,
} from '@/services/adams-chart';
import { formatPackSize } from '@/services/study-data';
import { cn } from '@/lib/utils';

type ViewMode = 'panel' | 'scroll' | 'key';

export function AdamsChartTab() {
  const [viewMode, setViewMode] = useState<ViewMode>('panel');
  const [panelIdx, setPanelIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<{ x: number; y: number } | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

  // Offline download state
  const [meta, setMeta] = useState<AdamsOfflineMeta | null>(() => getAdamsOfflineMeta());
  const [downloading, setDownloading] = useState(false);
  const [dlPct, setDlPct] = useState(0);
  const [dlLabel, setDlLabel] = useState('');
  const [dlError, setDlError] = useState('');

  // Resolved image URLs (blob object URL if downloaded offline, else Archive.org direct URL)
  const [compositeSrc, setCompositeSrc] = useState(ADAMS_COMPOSITE_URL);
  const [keySrc, setKeySrc] = useState(ADAMS_KEY_URL);
  const [panelSrcs, setPanelSrcs] = useState<string[]>(() => ADAMS_PANELS.map((p) => p.url));
  const [imgLoading, setImgLoading] = useState(true);
  const objectUrlsRef = useRef<string[]>([]);

  const activePanel = ADAMS_PANELS[panelIdx];

  useEffect(() => {
    let cancelled = false;
    const revokePrevious = () => {
      for (const u of objectUrlsRef.current) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      }
      objectUrlsRef.current = [];
    };

    const resolveAll = async () => {
      revokePrevious();
      const created: string[] = [];
      const track = (u: string) => {
        if (u.startsWith('blob:')) created.push(u);
        return u;
      };
      const comp = track(await getAdamsImageSrc('composite', ADAMS_COMPOSITE_URL));
      const key = track(await getAdamsImageSrc('key', ADAMS_KEY_URL));
      const list = await Promise.all(
        ADAMS_PANELS.map(async (p) => track(await getAdamsImageSrc(p.id, p.url)))
      );
      if (cancelled) {
        created.forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      objectUrlsRef.current = created;
      setCompositeSrc(comp);
      setKeySrc(key);
      setPanelSrcs(list);
    };

    void resolveAll();
    return () => {
      cancelled = true;
      revokePrevious();
    };
  }, [meta]);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setImgLoading(true);
  }, [panelIdx, viewMode]);

  const handleDownload = async () => {
    setDownloading(true);
    setDlError('');
    setDlPct(0);
    try {
      const m = await downloadAdamsChartOffline((pct, label) => {
        setDlPct(pct);
        setDlLabel(label);
      });
      setMeta(m);
    } catch (err: any) {
      setDlError(err?.message || 'Could not download Adams Chart.');
    } finally {
      setDownloading(false);
    }
  };

  const handleRemove = async () => {
    await removeAdamsChartOffline();
    setMeta(null);
  };

  const resetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const currentSrc = viewMode === 'key' ? keySrc : panelSrcs[panelIdx];

  return (
    <div className="space-y-3">
      {/* Header / Offline Banner */}
      <section className="rounded-2xl bg-card border border-border/60 px-3.5 py-2.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-extrabold tracking-tight truncate">
            Adams’ Synchronological Chart (1878)
          </p>
          <p className="text-[11px] text-muted-foreground truncate">
            {meta
              ? `Saved offline · ${meta.panelCount} panels · ${formatPackSize(meta.sizeBytes)}`
              : `Public domain · 4004 BC–1878 AD · ~${formatPackSize(ADAMS_TOTAL_BYTES)} offline`}
          </p>
        </div>
        {downloading ? (
          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground shrink-0 tabular-nums">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>{dlLabel || `${dlPct}%`}</span>
          </span>
        ) : meta ? (
          <button
            type="button"
            onClick={() => void handleRemove()}
            className="w-7 h-7 rounded-full bg-surface-low hover:bg-destructive/15 text-muted-foreground hover:text-destructive flex items-center justify-center shrink-0 transition-colors"
            title="Delete offline chart"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void handleDownload()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full btn-honey text-[11px] font-bold shrink-0"
          >
            <Download className="w-3 h-3" />
            <span>Offline</span>
          </button>
        )}
      </section>
      {downloading && (
        <div className="w-full h-1.5 rounded-full bg-surface-low overflow-hidden">
          <div
            className="h-full bg-primary transition-all duration-150"
            style={{ width: `${Math.max(4, dlPct)}%` }}
          />
        </div>
      )}
      {dlError && (
        <p className="text-[11px] text-destructive px-1">{dlError}</p>
      )}

      {/* Mode Switcher */}
      <div className="flex items-center gap-1.5">
        {(
          [
            { id: 'panel', label: 'Panel View', Icon: Layers },
            { id: 'scroll', label: '23-ft Scroll', Icon: ScrollText },
            { id: 'key', label: 'Chart Key', Icon: FileText },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setViewMode(id)}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors',
              viewMode === id
                ? 'bg-secondary text-secondary-foreground'
                : 'bg-surface-low text-foreground hover:bg-surface-mid'
            )}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* Overview Mini-Map Strip (tap any slice to jump straight to that panel) */}
      <section className="rounded-2xl bg-card border border-border/60 p-2 space-y-1.5">
        <div className="relative rounded-xl overflow-hidden bg-[#efe7d8] dark:bg-[#2f2b27]">
          <img
            src={compositeSrc}
            alt="Adams Synchronological Chart overview panorama"
            className="w-full h-12 object-cover block"
          />
          <div className="absolute inset-0 grid grid-cols-10">
            {ADAMS_PANELS.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setViewMode('panel');
                  setPanelIdx(idx);
                }}
                aria-label={`Jump to ${p.label}`}
                className={cn(
                  'h-full border-r border-black/15 last:border-r-0 transition-colors',
                  viewMode === 'panel' && idx === panelIdx
                    ? 'bg-primary/25 ring-2 ring-inset ring-primary'
                    : 'hover:bg-white/20'
                )}
              />
            ))}
          </div>
        </div>
        <div className="flex items-center justify-between text-[10px] font-semibold text-muted-foreground px-1">
          <span>4004 BC</span>
          <span>Tap overview to jump · {activePanel.label} of 10</span>
          <span>1878 AD</span>
        </div>
      </section>

      {/* Main Viewer Area */}
      {viewMode === 'scroll' ? (
        <section className="rounded-2xl bg-card border border-border/60 p-2 space-y-2">
          <div className="overflow-x-auto rounded-xl bg-[#efe7d8] dark:bg-[#2c2824]">
            <div className="flex flex-nowrap h-[380px]">
              {ADAMS_PANELS.map((p, idx) => (
                <img
                  key={p.id}
                  src={panelSrcs[idx]}
                  alt={`${p.label}: ${p.period}`}
                  loading="lazy"
                  onClick={() => {
                    setViewMode('panel');
                    setPanelIdx(idx);
                  }}
                  className="h-full w-auto max-w-none shrink-0 block cursor-pointer"
                />
              ))}
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground text-center">
            Swipe horizontally through all 10 panels · Tap any panel to zoom
          </p>
        </section>
      ) : (
        <section className="rounded-2xl bg-card border border-border/60 overflow-hidden">
          {/* Caption + Prev/Next */}
          {viewMode === 'panel' && (
            <div className="px-3.5 py-2.5 border-b border-border/50 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={panelIdx === 0}
                onClick={() => setPanelIdx((i) => Math.max(0, i - 1))}
                className="w-7 h-7 rounded-full bg-surface-low flex items-center justify-center disabled:opacity-35 shrink-0"
                aria-label="Previous panel"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="text-center min-w-0">
                <p className="text-xs font-extrabold truncate">{activePanel.label}</p>
                <p className="text-[10px] text-muted-foreground truncate">{activePanel.period}</p>
              </div>
              <button
                type="button"
                disabled={panelIdx === ADAMS_PANELS.length - 1}
                onClick={() => setPanelIdx((i) => Math.min(ADAMS_PANELS.length - 1, i + 1))}
                className="w-7 h-7 rounded-full bg-surface-low flex items-center justify-center disabled:opacity-35 shrink-0"
                aria-label="Next panel"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Zoom/Pan Viewport */}
          <div
            className="relative h-[380px] bg-[#efe7d8] dark:bg-[#2c2824] overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing flex items-center justify-center"
            onPointerDown={(e) => {
              if (zoom <= 1) return;
              setDragging({ x: e.clientX - pan.x, y: e.clientY - pan.y });
            }}
            onPointerMove={(e) => {
              if (!dragging) return;
              setPan({ x: e.clientX - dragging.x, y: e.clientY - dragging.y });
            }}
            onPointerUp={() => setDragging(null)}
            onPointerLeave={() => setDragging(null)}
            onDoubleClick={() => {
              if (zoom > 1) {
                resetZoom();
              } else {
                setZoom(2.4);
              }
            }}
          >
            {imgLoading && (
              <div className="absolute inset-0 flex items-center justify-center bg-background/40 z-10 pointer-events-none">
                <Loader2 className="w-6 h-6 animate-spin text-secondary" />
              </div>
            )}
            <img
              src={currentSrc}
              alt={viewMode === 'key' ? 'Adams Chart explanatory key' : `${activePanel.label}: ${activePanel.period}`}
              onLoad={() => setImgLoading(false)}
              onError={() => setImgLoading(false)}
              draggable={false}
              className="max-h-full max-w-full object-contain transition-transform duration-100"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              }}
            />

            {/* Floating zoom controls */}
            <div className="absolute top-2.5 right-2.5 flex flex-col gap-1 z-20">
              <button
                type="button"
                onClick={() => setZoom((z) => Math.min(5, +(z * 1.4).toFixed(2)))}
                className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
                aria-label="Zoom in"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = Math.max(1, +(zoom / 1.4).toFixed(2));
                  setZoom(next);
                  if (next === 1) setPan({ x: 0, y: 0 });
                }}
                className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
                aria-label="Zoom out"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={resetZoom}
                className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
                aria-label="Reset zoom"
              >
                <Compass className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setFullscreen(true)}
                className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
                aria-label="Open fullscreen"
              >
                <Maximize2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Panel Pills */}
          {viewMode === 'panel' && (
            <div className="px-3 py-2 border-t border-border/50 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {ADAMS_PANELS.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPanelIdx(idx)}
                  className={cn(
                    'w-7 h-7 rounded-full text-[11px] font-bold shrink-0 transition-colors',
                    idx === panelIdx
                      ? 'bg-foreground text-background'
                      : 'bg-surface-low text-foreground hover:bg-surface-mid'
                  )}
                >
                  {p.number}
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Attribution */}
      <p className="text-[10px] text-muted-foreground text-center leading-relaxed px-2">
        Sebastian C. Adams, <em>Synchronological Chart of Universal History</em> (1871/1878). Public domain scan via David Rumsey Map Collection / Archive.org.
      </p>

      {/* Fullscreen Lightbox */}
      {fullscreen && (
        <div className="fixed inset-0 z-50 bg-black/95 flex flex-col">
          <div className="px-4 h-12 flex items-center justify-between text-white border-b border-white/15 shrink-0">
            <span className="text-xs font-bold truncate">
              {viewMode === 'key' ? 'Adams Chart Key' : `${activePanel.label} · ${activePanel.period}`}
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
            <img
              src={currentSrc}
              alt={activePanel.label}
              className="max-w-none h-auto w-[1400px] sm:w-[1800px] object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
