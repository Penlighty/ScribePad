import React, { useCallback, useEffect, useRef, useState } from 'react';
import OpenSeadragon from 'openseadragon';
import {
  ChevronLeft,
  ChevronRight,
  Compass,
  Download,
  FileText,
  Grid2x2,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  ScrollText,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  ADAMS_COMPOSITE_FALLBACK_URL,
  ADAMS_COMPOSITE_URL,
  ADAMS_ESTIMATED_OFFLINE_BYTES,
  ADAMS_IIIF_INFO_URL,
  ADAMS_KEY_URL,
  ADAMS_MASTER_H,
  ADAMS_MASTER_W,
  ADAMS_PANELS,
  type AdamsOfflineMeta,
  downloadAdamsChartOffline,
  getAdamsImageSrc,
  getAdamsOfflineMeta,
  getAdamsPanelQuadrants,
  type QuadrantKey,
  removeAdamsChartOffline,
} from '@/services/adams-chart';
import { formatPackSize } from '@/services/study-data';
import { cn } from '@/lib/utils';

type ViewMode = 'deepzoom' | 'panel' | 'scroll' | 'key';

export function AdamsChartTab() {
  const isOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
  const [viewMode, setViewMode] = useState<ViewMode>(() => (isOnline ? 'deepzoom' : 'panel'));
  const [panelIdx, setPanelIdx] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);

  // Offline 2x2 HD download state
  const [meta, setMeta] = useState<AdamsOfflineMeta | null>(() => getAdamsOfflineMeta());
  const [downloading, setDownloading] = useState(false);
  const [dlPct, setDlPct] = useState(0);
  const [dlLabel, setDlLabel] = useState('');
  const [dlError, setDlError] = useState('');

  // Overview & Key image sources (blob URL if offline cached, else remote)
  const [compositeSrc, setCompositeSrc] = useState(ADAMS_COMPOSITE_URL);
  const [keySrc, setKeySrc] = useState(ADAMS_KEY_URL);
  const staticUrlsRef = useRef<string[]>([]);

  // Active 2x2 HD quadrants for Panel Mode
  const [quadrantSrcs, setQuadrantSrcs] = useState<Record<QuadrantKey, string> | null>(null);
  const [quadLoading, setQuadLoading] = useState(true);
  const quadUrlsRef = useRef<string[]>([]);

  // Pan/zoom state for 2x2 Panel Mode & Key Mode
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<{ x: number; y: number } | null>(null);

  // OpenSeadragon refs for Deep-Zoom IIIF Mode
  const osdContainerRef = useRef<HTMLDivElement | null>(null);
  const osdViewerRef = useRef<OpenSeadragon.Viewer | null>(null);
  const [osdReady, setOsdReady] = useState(false);
  const [osdError, setOsdError] = useState(false);

  const activePanel = ADAMS_PANELS[panelIdx];

  // Resolve composite overview & key URLs
  useEffect(() => {
    let cancelled = false;
    const revoke = () => {
      for (const u of staticUrlsRef.current) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      }
      staticUrlsRef.current = [];
    };

    const loadStatic = async () => {
      revoke();
      const created: string[] = [];
      const track = (u: string) => {
        if (u.startsWith('blob:')) created.push(u);
        return u;
      };
      const comp = track(await getAdamsImageSrc('composite', ADAMS_COMPOSITE_URL));
      const key = track(await getAdamsImageSrc('key', ADAMS_KEY_URL));
      if (cancelled) {
        created.forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      staticUrlsRef.current = created;
      setCompositeSrc(comp);
      setKeySrc(key);
    };
    void loadStatic();
    return () => {
      cancelled = true;
      revoke();
    };
  }, [meta]);

  // Resolve 2x2 high-resolution quadrants for the selected panel
  useEffect(() => {
    if (viewMode !== 'panel') return;
    let cancelled = false;
    setQuadLoading(true);
    const revokeOld = () => {
      for (const u of quadUrlsRef.current) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          // ignore
        }
      }
      quadUrlsRef.current = [];
    };

    getAdamsPanelQuadrants(activePanel).then(({ srcs, createdObjectUrls }) => {
      if (cancelled) {
        createdObjectUrls.forEach((u) => URL.revokeObjectURL(u));
        return;
      }
      revokeOld();
      quadUrlsRef.current = createdObjectUrls;
      setQuadrantSrcs(srcs);
      setQuadLoading(false);
    });

    return () => {
      cancelled = true;
      revokeOld();
    };
  }, [activePanel, viewMode, meta]);

  // Reset zoom/pan when changing panel or switching to key/panel mode
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [panelIdx, viewMode]);

  // Smoothly fly OpenSeadragon viewport to a specific panel (1..10)
  const flyToPanel = useCallback((idx: number, immediate = false) => {
    const viewer = osdViewerRef.current;
    const panel = ADAMS_PANELS[idx];
    if (!viewer || !panel) return;
    const aspect = ADAMS_MASTER_H / ADAMS_MASTER_W;
    const rect = new OpenSeadragon.Rect(
      panel.xStart / ADAMS_MASTER_W,
      0,
      panel.width / ADAMS_MASTER_W,
      aspect
    );
    viewer.viewport.fitBounds(rect, immediate);
  }, []);

  // Initialize OpenSeadragon for Deep-Zoom IIIF Mode
  useEffect(() => {
    if (viewMode !== 'deepzoom' || !osdContainerRef.current) return;
    setOsdReady(false);
    setOsdError(false);

    const viewer = OpenSeadragon({
      element: osdContainerRef.current,
      tileSources: ADAMS_IIIF_INFO_URL,
      crossOriginPolicy: 'Anonymous',
      showNavigationControl: false,
      showNavigator: false,
      animationTime: 0.75,
      blendTime: 0.15,
      constrainDuringPan: true,
      maxZoomPixelRatio: 2.0,
      minZoomImageRatio: 0.9,
      visibilityRatio: 0.4,
      gestureSettingsTouch: {
        pinchToZoom: true,
        scrollToZoom: true,
        clickToZoom: false,
        dblClickToZoom: true,
      },
      gestureSettingsMouse: {
        clickToZoom: false,
        dblClickToZoom: true,
        scrollToZoom: true,
      },
    });

    osdViewerRef.current = viewer;

    viewer.addHandler('open', () => {
      setOsdReady(true);
      flyToPanel(panelIdx, true);
    });

    viewer.addHandler('open-failed', () => {
      setOsdError(true);
      setOsdReady(false);
    });

    return () => {
      osdViewerRef.current = null;
      viewer.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode, fullscreen]);

  const handleSelectPanel = (idx: number) => {
    setPanelIdx(idx);
    if (viewMode === 'deepzoom') {
      flyToPanel(idx, false);
    } else if (viewMode !== 'panel') {
      setViewMode('panel');
    }
  };

  const handleDownload = async () => {
    setDownloading(true);
    setDlError('');
    setDlPct(0);
    setDlLabel('0/42');
    try {
      const m = await downloadAdamsChartOffline((pct, label) => {
        setDlPct(pct);
        setDlLabel(label);
      });
      setMeta(m);
    } catch (err: any) {
      setDlError(err?.message || 'Could not download HD offline panels.');
    } finally {
      setDownloading(false);
    }
  };

  const handleRemove = async () => {
    await removeAdamsChartOffline();
    setMeta(null);
  };

  const handleZoomIn = () => {
    if (viewMode === 'deepzoom' && osdViewerRef.current) {
      osdViewerRef.current.viewport.zoomBy(1.6);
      osdViewerRef.current.viewport.applyConstraints();
    } else {
      setZoom((z) => Math.min(5, +(z * 1.45).toFixed(2)));
    }
  };

  const handleZoomOut = () => {
    if (viewMode === 'deepzoom' && osdViewerRef.current) {
      osdViewerRef.current.viewport.zoomBy(1 / 1.6);
      osdViewerRef.current.viewport.applyConstraints();
    } else {
      const next = Math.max(1, +(zoom / 1.45).toFixed(2));
      setZoom(next);
      if (next === 1) setPan({ x: 0, y: 0 });
    }
  };

  const handleResetZoom = () => {
    if (viewMode === 'deepzoom' && osdViewerRef.current) {
      flyToPanel(panelIdx, false);
    } else {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    }
  };

  return (
    <div className="space-y-3">
      {/* Header / HD Offline 2x2 Download Banner */}
      <section className="rounded-2xl bg-card border border-border/60 px-3.5 py-2.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-extrabold tracking-tight truncate">
            Bible History Chart (Adams, 1871)
          </p>
          <p className="text-[11px] text-muted-foreground truncate">
            {meta
              ? `HD offline ready · 40 quadrants (2,800px/panel) · ${formatPackSize(meta.sizeBytes)}`
              : `Deep-zoom historical panorama · Offline 2×2 HD (~${formatPackSize(ADAMS_ESTIMATED_OFFLINE_BYTES)})`}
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
            title="Delete offline HD chart"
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
            <span>HD Offline</span>
          </button>
        )}
      </section>

      {downloading && (
        <div className="space-y-1">
          <div className="w-full h-1.5 rounded-full bg-surface-low overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-150"
              style={{ width: `${Math.max(4, dlPct)}%` }}
            />
          </div>
          <p className="text-[10px] text-muted-foreground text-right tabular-nums">
            Downloading 2×2 HD quadrants ({dlLabel} · {dlPct}%)
          </p>
        </div>
      )}
      {dlError && <p className="text-[11px] text-destructive px-1">{dlError}</p>}

      {/* Mode Switcher */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'deepzoom', label: 'Deep Zoom', Icon: Sparkles },
            { id: 'panel', label: '2×2 HD Panel', Icon: Grid2x2 },
            { id: 'scroll', label: '23-ft Scroll', Icon: ScrollText },
            { id: 'key', label: 'Chart Key', Icon: FileText },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setViewMode(id)}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors shrink-0',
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
            onError={(e) => {
              const img = e.currentTarget;
              if (img.src !== ADAMS_COMPOSITE_FALLBACK_URL) {
                img.src = ADAMS_COMPOSITE_FALLBACK_URL;
              }
            }}
            alt="Adams Synchronological Chart overview panorama"
            className="w-full h-12 object-cover block"
          />
          <div className="absolute inset-0 grid grid-cols-10">
            {ADAMS_PANELS.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => handleSelectPanel(idx)}
                aria-label={`Jump to ${p.label}`}
                className={cn(
                  'h-full border-r border-black/15 last:border-r-0 transition-colors',
                  idx === panelIdx && (viewMode === 'deepzoom' || viewMode === 'panel')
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

      {/* Main Viewer Card */}
      {viewMode === 'scroll' ? (
        <section className="rounded-2xl bg-card border border-border/60 p-2 space-y-2">
          <div className="overflow-x-auto rounded-xl bg-[#efe7d8] dark:bg-[#2c2824]">
            <div className="flex flex-nowrap h-[380px]">
              {ADAMS_PANELS.map((p, idx) => (
                <img
                  key={p.id}
                  src={p.previewUrl}
                  onError={(e) => {
                    const img = e.currentTarget;
                    if (img.src !== p.fallbackUrl) img.src = p.fallbackUrl;
                  }}
                  alt={`${p.label}: ${p.period}`}
                  loading="lazy"
                  onClick={() => {
                    setPanelIdx(idx);
                    setViewMode(isOnline ? 'deepzoom' : 'panel');
                  }}
                  className="h-full w-auto max-w-none shrink-0 block cursor-pointer"
                />
              ))}
            </div>
          </div>
          <p className="text-[11px] text-muted-foreground text-center">
            Swipe horizontally through all 10 panels · Tap any panel to open in Deep Zoom
          </p>
        </section>
      ) : (
        <section className="rounded-2xl bg-card border border-border/60 overflow-hidden">
          {/* Caption + Prev/Next */}
          {viewMode !== 'key' && (
            <div className="px-3.5 py-2.5 border-b border-border/50 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={panelIdx === 0}
                onClick={() => handleSelectPanel(Math.max(0, panelIdx - 1))}
                className="w-7 h-7 rounded-full bg-surface-low flex items-center justify-center disabled:opacity-35 shrink-0"
                aria-label="Previous panel"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <div className="text-center min-w-0">
                <p className="text-xs font-extrabold truncate">
                  {activePanel.label}
                  {viewMode === 'deepzoom' ? ' · IIIF Deep Zoom' : ' · 2×2 HD'}
                </p>
                <p className="text-[10px] text-muted-foreground truncate">{activePanel.period}</p>
              </div>
              <button
                type="button"
                disabled={panelIdx === ADAMS_PANELS.length - 1}
                onClick={() => handleSelectPanel(Math.min(ADAMS_PANELS.length - 1, panelIdx + 1))}
                className="w-7 h-7 rounded-full bg-surface-low flex items-center justify-center disabled:opacity-35 shrink-0"
                aria-label="Next panel"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Viewport */}
          {viewMode === 'deepzoom' && !fullscreen ? (
            <div
              data-no-tab-swipe="true"
              className="relative h-[400px] bg-[#efe7d8] dark:bg-[#2c2824] overflow-hidden"
            >
              <div ref={osdContainerRef} className="w-full h-full" />

              {!osdReady && !osdError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#efe7d8]/80 dark:bg-[#2c2824]/80 z-10 pointer-events-none">
                  <Loader2 className="w-6 h-6 animate-spin text-secondary" />
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    Connecting to 697 MP IIIF master tiles…
                  </span>
                </div>
              )}

              {osdError && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-card z-10">
                  <WifiOff className="w-7 h-7 text-muted-foreground" />
                  <div className="space-y-1">
                    <p className="text-xs font-bold">Live IIIF tiles unavailable</p>
                    <p className="text-[11px] text-muted-foreground">
                      Switch to Offline 2×2 HD Panels to keep studying without a live tile connection.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setViewMode('panel')}
                    className="px-4 py-2 rounded-full bg-secondary text-secondary-foreground text-xs font-bold"
                  >
                    Open 2×2 HD Panels
                  </button>
                </div>
              )}

              {/* Floating Controls */}
              <div className="absolute top-2.5 right-2.5 flex flex-col gap-1 z-20">
                <button
                  type="button"
                  onClick={handleZoomIn}
                  className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
                  aria-label="Zoom in"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleZoomOut}
                  className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
                  aria-label="Zoom out"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleResetZoom}
                  className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
                  aria-label="Reset panel view"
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
          ) : (
            <div
              data-no-tab-swipe="true"
              className="relative h-[400px] bg-[#efe7d8] dark:bg-[#2c2824] overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing flex items-center justify-center"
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
                if (zoom > 1) handleResetZoom();
                else setZoom(2.6);
              }}
            >
              {viewMode === 'key' ? (
                <img
                  src={keySrc}
                  alt="Adams Chart explanatory key"
                  draggable={false}
                  className="max-h-full max-w-full object-contain transition-transform duration-100"
                  style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
                />
              ) : quadLoading || !quadrantSrcs ? (
                <Loader2 className="w-6 h-6 animate-spin text-secondary" />
              ) : (
                /* Seamless 2x2 HD quadrant grid (4 × 1,400px images => 2,800px crisp panel, low memory) */
                <div
                  className="grid grid-cols-2 gap-0 max-h-full max-w-full aspect-[8089/8618] transition-transform duration-100"
                  style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
                >
                  {(['tl', 'tr', 'bl', 'br'] as QuadrantKey[]).map((qk) => (
                    <img
                      key={qk}
                      src={quadrantSrcs[qk]}
                      alt={`${activePanel.label} ${qk.toUpperCase()}`}
                      draggable={false}
                      className="w-full h-full object-cover block"
                    />
                  ))}
                </div>
              )}

              {/* Floating Controls */}
              <div className="absolute top-2.5 right-2.5 flex flex-col gap-1 z-20">
                <button
                  type="button"
                  onClick={handleZoomIn}
                  className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
                  aria-label="Zoom in"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleZoomOut}
                  className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
                  aria-label="Zoom out"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleResetZoom}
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
          )}

          {/* Panel 1..10 Pills */}
          {viewMode !== 'key' && (
            <div className="px-3 py-2 border-t border-border/50 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {ADAMS_PANELS.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPanel(idx)}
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
        Sebastian C. Adams, <em>Synchronological Chart of Universal History</em> (1871/1878).
        80,890 × 8,618 px public domain IIIF master via David Rumsey Map Collection.
      </p>

      {/* Fullscreen Lightbox */}
      {fullscreen && (
        <div data-no-tab-swipe="true" className="fixed inset-0 z-50 bg-black flex flex-col">
          <div className="px-4 h-12 flex items-center justify-between text-white border-b border-white/15 shrink-0">
            <span className="text-xs font-bold truncate">
              {viewMode === 'key'
                ? 'Adams Chart Key'
                : `${activePanel.label} · ${activePanel.period}`}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleZoomIn}
                className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center"
                aria-label="Zoom in"
              >
                <Plus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleZoomOut}
                className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center"
                aria-label="Zoom out"
              >
                <Minus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setFullscreen(false)}
                className="w-8 h-8 rounded-full bg-white/15 flex items-center justify-center"
                aria-label="Close fullscreen"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
          {viewMode === 'deepzoom' ? (
            <div ref={osdContainerRef} className="flex-1 w-full bg-[#1a1816]" />
          ) : viewMode === 'key' ? (
            <div className="flex-1 overflow-auto flex items-center justify-center p-2">
              <img
                src={keySrc}
                alt="Adams Chart Key"
                className="max-w-none h-auto w-[1400px] sm:w-[1800px] object-contain"
              />
            </div>
          ) : (
            <div className="flex-1 overflow-auto p-2 flex items-start justify-start">
              {quadrantSrcs && (
                <div className="grid grid-cols-2 gap-0 w-[1800px] sm:w-[2400px] shrink-0 aspect-[8089/8618]">
                  {(['tl', 'tr', 'bl', 'br'] as QuadrantKey[]).map((qk) => (
                    <img
                      key={qk}
                      src={quadrantSrcs[qk]}
                      alt={`${activePanel.label} ${qk.toUpperCase()}`}
                      className="w-full h-full object-cover block"
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
