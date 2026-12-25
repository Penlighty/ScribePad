import React, { useEffect, useMemo, useState } from 'react';
import {
  Compass,
  Download,
  Loader2,
  MapPin,
  Minus,
  Plus,
  Route,
  Search,
  X,
} from 'lucide-react';
import {
  type BiblicalPlace,
  formatPackSize,
  loadPlaces,
  PAUL_JOURNEYS,
  STUDY_PACKS,
} from '@/services/study-data';
import { cn } from '@/lib/utils';

interface BibleMapsTabProps {
  hasActiveNote?: boolean;
  isFullDownloaded: boolean;
  isDownloading: boolean;
  downloadPct: number;
  onDownloadFull: () => void;
  onInsertPlace?: (place: BiblicalPlace) => void;
}

// Equirectangular bounding box covering Rome -> Babylon / Susa and Egypt -> Macedonia
const MAP_MIN_LON = 11.0;
const MAP_MAX_LON = 50.0;
const MAP_MIN_LAT = 26.5;
const MAP_MAX_LAT = 43.0;
const SVG_W = 800;
const SVG_H = 420;

function project(lat: number, lon: number): [number, number] {
  const x = ((lon - MAP_MIN_LON) / (MAP_MAX_LON - MAP_MIN_LON)) * SVG_W;
  const y = ((MAP_MAX_LAT - lat) / (MAP_MAX_LAT - MAP_MIN_LAT)) * SVG_H;
  return [x, y];
}

function toPolyline(coords: [number, number][]): string {
  return coords.map(([lat, lon]) => project(lat, lon).join(',')).join(' ');
}

// Stylized offline SVG coastlines of the Biblical World (no tile server needed)
const LAND_PATHS: { id: string; d: string }[] = [
  // Italy + Balkans + Greece + Asia Minor + Levant + Egypt + Mesopotamia
  {
    id: 'italy',
    d: 'M 0,0 L 85,0 L 100,45 L 125,85 L 108,110 L 88,92 L 60,55 L 35,35 L 0,22 Z',
  },
  {
    id: 'sicily',
    d: 'M 65,135 L 92,130 L 84,158 L 62,150 Z',
  },
  {
    id: 'greece',
    d: 'M 145,0 L 310,0 L 320,42 L 295,62 L 272,72 L 250,115 L 238,142 L 222,126 L 235,98 L 210,88 L 195,55 L 175,32 Z',
  },
  {
    id: 'anatolia',
    d: 'M 332,35 L 440,28 L 520,25 L 625,28 L 635,105 L 555,148 L 495,165 L 435,162 L 385,152 L 340,145 L 326,95 Z',
  },
  {
    id: 'cyprus',
    d: 'M 432,195 L 468,186 L 478,196 L 448,208 L 428,204 Z',
  },
  {
    id: 'crete',
    d: 'M 252,194 L 308,198 L 304,209 L 250,206 Z',
  },
  {
    id: 'levant_arabia_mesopotamia',
    d: 'M 515,160 L 635,105 L 800,0 L 800,420 L 475,420 L 485,350 L 502,305 L 492,265 L 505,215 Z',
  },
  {
    id: 'sinai',
    d: 'M 442,315 L 495,305 L 478,370 L 456,375 L 440,340 Z',
  },
  {
    id: 'egypt_north_africa',
    d: 'M 0,195 L 40,208 L 115,238 L 210,275 L 305,292 L 390,305 L 438,312 L 452,375 L 468,420 L 0,420 Z',
  },
];

// Major rivers (Nile, Jordan, Euphrates, Tigris)
const RIVER_PATHS: { id: string; points: [number, number][] }[] = [
  { id: 'nile', points: [[26.5, 32.5], [29.0, 31.2], [30.1, 31.2], [31.2, 30.1]] },
  { id: 'nile2', points: [[30.1, 31.2], [31.5, 31.8]] },
  { id: 'jordan', points: [[33.4, 35.65], [32.82, 35.58], [32.2, 35.55], [31.56, 35.47]] },
  { id: 'euphrates', points: [[38.5, 38.8], [36.8, 38.1], [35.2, 40.3], [33.4, 43.2], [31.0, 46.1], [29.9, 48.5]] },
  { id: 'tigris', points: [[37.9, 40.2], [36.36, 43.15], [34.2, 43.8], [32.5, 45.6], [30.5, 47.8], [29.9, 48.5]] },
];

type PlaceTypeFilter = 'All' | 'City' | 'Water' | 'Mountain' | 'Region' | 'Island';

const TYPE_COLOR: Record<string, string> = {
  City: '#b55656',
  Water: '#3b82f6',
  Mountain: '#7c6a46',
  Region: '#7a8f52',
  Island: '#5a7f78',
};

export function BibleMapsTab({
  hasActiveNote = false,
  isFullDownloaded,
  isDownloading,
  downloadPct,
  onDownloadFull,
  onInsertPlace,
}: BibleMapsTabProps) {
  const [places, setPlaces] = useState<BiblicalPlace[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<PlaceTypeFilter>('All');
  const [selectedPlace, setSelectedPlace] = useState<BiblicalPlace | null>(null);
  const [showRoutes, setShowRoutes] = useState(true);
  const [activeRouteId, setActiveRouteId] = useState<string>('all');

  // Zoom / Pan state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadPlaces().then(({ places: list }) => {
      if (cancelled) return;
      setPlaces(list);
      if (!selectedPlace && list.length > 0) {
        const jerusalem = list.find((p) => p.name.toLowerCase() === 'jerusalem') || list[0];
        setSelectedPlace(jerusalem);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFullDownloaded]);

  const placesPack = STUDY_PACKS.find((p) => p.id === 'places')!;

  const filteredPlaces = useMemo(() => {
    const q = search.trim().toLowerCase();
    return places.filter((p) => {
      if (typeFilter !== 'All' && !p.type.toLowerCase().includes(typeFilter.toLowerCase())) {
        return false;
      }
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.comment.toLowerCase().includes(q) ||
        p.type.toLowerCase().includes(q)
      );
    });
  }, [places, search, typeFilter]);

  // Limit pins plotted on SVG at once for crisp performance
  const mapPins = useMemo(() => {
    const inBounds = filteredPlaces.filter(
      (p) =>
        p.lon >= MAP_MIN_LON &&
        p.lon <= MAP_MAX_LON &&
        p.lat >= MAP_MIN_LAT &&
        p.lat <= MAP_MAX_LAT
    );
    const maxPins = search.trim() ? 120 : zoom >= 2.2 ? 95 : 42;
    const top = inBounds.slice(0, maxPins);
    if (selectedPlace && !top.some((p) => p.id === selectedPlace.id)) {
      if (
        selectedPlace.lon >= MAP_MIN_LON &&
        selectedPlace.lon <= MAP_MAX_LON &&
        selectedPlace.lat >= MAP_MIN_LAT &&
        selectedPlace.lat <= MAP_MAX_LAT
      ) {
        top.unshift(selectedPlace);
      }
    }
    return top;
  }, [filteredPlaces, zoom, search, selectedPlace]);

  const focusPlace = (p: BiblicalPlace) => {
    setSelectedPlace(p);
    const [px, py] = project(p.lat, p.lon);
    const targetZoom = Math.max(zoom, 2.2);
    setZoom(targetZoom);
    const cx = SVG_W / 2;
    const cy = SVG_H / 2;
    setPan({
      x: (cx - px) * targetZoom * 0.45,
      y: (cy - py) * targetZoom * 0.45,
    });
  };

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const zoomToLevant = () => {
    setZoom(4.2);
    const [px, py] = project(32.0, 35.25);
    setPan({ x: (SVG_W / 2 - px) * 0.95, y: (SVG_H / 2 - py) * 0.95 });
  };

  const visibleRoutes = showRoutes
    ? activeRouteId === 'all'
      ? PAUL_JOURNEYS
      : PAUL_JOURNEYS.filter((r) => r.id === activeRouteId)
    : [];

  return (
    <div className="space-y-3">
      {/* Download full atlas banner */}
      {!isFullDownloaded && (
        <div className="rounded-2xl bg-card border border-border/60 px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold">Starter Atlas ({places.length} key places)</p>
            <p className="text-[11px] text-muted-foreground">
              Download all 1,296 places + Easton notes ({formatPackSize(placesPack.expectedBytes)})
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

      {/* Search bar */}
      <div className="flex items-center gap-2 rounded-full bg-card border border-border/60 px-3.5 py-2">
        <Search className="w-4 h-4 text-muted-foreground shrink-0" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search places (Jerusalem, Sinai, Corinth…)"
          className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch('')}
            className="p-0.5 text-muted-foreground hover:text-foreground"
            aria-label="Clear place search"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Type filter pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {(['All', 'City', 'Water', 'Mountain', 'Region', 'Island'] as PlaceTypeFilter[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTypeFilter(t)}
            className={cn(
              'px-3 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors',
              typeFilter === t
                ? 'bg-secondary text-secondary-foreground'
                : 'bg-surface-low text-foreground hover:bg-surface-mid'
            )}
          >
            {t}
          </button>
        ))}
      </div>

      {/* Interactive SVG Map */}
      <div className="relative rounded-2xl border border-border/60 overflow-hidden bg-[#d8e6ef] dark:bg-[#232f38] select-none">
        <div
          className="w-full h-[250px] touch-none cursor-grab active:cursor-grabbing"
          onPointerDown={(e) => {
            setDragging({ x: e.clientX - pan.x, y: e.clientY - pan.y });
          }}
          onPointerMove={(e) => {
            if (!dragging) return;
            setPan({ x: e.clientX - dragging.x, y: e.clientY - dragging.y });
          }}
          onPointerUp={() => setDragging(null)}
          onPointerLeave={() => setDragging(null)}
        >
          <svg
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="w-full h-full"
            preserveAspectRatio="xMidYMid slice"
          >
            <g
              transform={`translate(${SVG_W / 2 + pan.x}, ${SVG_H / 2 + pan.y}) scale(${zoom}) translate(${-SVG_W / 2}, ${-SVG_H / 2})`}
            >
              {/* Landmasses */}
              {LAND_PATHS.map((land) => (
                <path
                  key={land.id}
                  d={land.d}
                  className="fill-[#efe7d8] dark:fill-[#38342f] stroke-[#bfb4a1] dark:stroke-[#524c45]"
                  strokeWidth={1 / Math.sqrt(zoom)}
                />
              ))}

              {/* Rivers */}
              {RIVER_PATHS.map((river) => (
                <polyline
                  key={river.id}
                  points={toPolyline(river.points)}
                  fill="none"
                  className="stroke-[#7db2d1] dark:stroke-[#4c7288]"
                  strokeWidth={1.6 / Math.sqrt(zoom)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

              {/* Region Labels */}
              <g className="fill-[#7c7263] dark:fill-[#9c9489]" style={{ fontSize: 11 / Math.sqrt(zoom), fontWeight: 700, letterSpacing: '0.14em' }}>
                <text x={225} y={175} textAnchor="middle" className="fill-[#4e7794] dark:fill-[#7ca4bf]" style={{ fontSize: 9.5 / Math.sqrt(zoom) }}>
                  MEDITERRANEAN SEA
                </text>
                <text x={455} y={108} textAnchor="middle">ASIA MINOR</text>
                <text x={155} y={345} textAnchor="middle">EGYPT / AFRICA</text>
                <text x={695} y={240} textAnchor="middle">MESOPOTAMIA</text>
              </g>

              {/* Journeys / Routes */}
              {visibleRoutes.map((route) => (
                <polyline
                  key={route.id}
                  points={toPolyline(route.points)}
                  fill="none"
                  stroke={route.color}
                  strokeWidth={2 / Math.sqrt(zoom)}
                  strokeDasharray={`${5 / Math.sqrt(zoom)} ${3 / Math.sqrt(zoom)}`}
                  strokeOpacity={0.85}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

              {/* Place Pins */}
              {mapPins.map((p) => {
                const [x, y] = project(p.lat, p.lon);
                const isSelected = selectedPlace?.id === p.id;
                const fill = TYPE_COLOR[p.type] || '#b55656';
                const r = (isSelected ? 6.5 : 3.8) / Math.sqrt(zoom);
                return (
                  <g
                    key={p.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPlace(p);
                    }}
                    className="cursor-pointer"
                  >
                    {isSelected && (
                      <circle cx={x} cy={y} r={r * 1.9} fill={fill} opacity={0.22} />
                    )}
                    <circle
                      cx={x}
                      cy={y}
                      r={r}
                      fill={fill}
                      stroke="#ffffff"
                      strokeWidth={1.2 / Math.sqrt(zoom)}
                    />
                    {(isSelected || p.verseCount >= 55 || zoom >= 2.2) && (
                      <text
                        x={x + r + 2.5 / Math.sqrt(zoom)}
                        y={y + 3 / Math.sqrt(zoom)}
                        className="fill-[#2f2923] dark:fill-[#f0eae1]"
                        style={{
                          fontSize: (isSelected ? 10 : 7.5) / Math.sqrt(zoom),
                          fontWeight: isSelected ? 800 : 600,
                          paintOrder: 'stroke',
                          stroke: 'rgba(255,255,255,0.65)',
                          strokeWidth: 2 / Math.sqrt(zoom),
                        }}
                      >
                        {p.name}
                      </text>
                    )}
                  </g>
                );
              })}
            </g>
          </svg>
        </div>

        {/* Map controls */}
        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(6, +(z * 1.35).toFixed(2)))}
            className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
            aria-label="Zoom in"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(1, +(z / 1.35).toFixed(2)))}
            className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
            aria-label="Zoom out"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={resetView}
            className="w-7 h-7 rounded-full bg-background/90 backdrop-blur border border-border/60 flex items-center justify-center shadow-sm"
            aria-label="Reset map view"
          >
            <Compass className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Quick focus buttons */}
        <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={zoomToLevant}
            className="px-2.5 py-1 rounded-full bg-background/90 backdrop-blur border border-border/60 text-[10px] font-bold shadow-sm"
          >
            Israel / Judea
          </button>
          <button
            type="button"
            onClick={() => setShowRoutes((v) => !v)}
            className={cn(
              'inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[10px] font-bold shadow-sm backdrop-blur',
              showRoutes
                ? 'bg-secondary text-secondary-foreground border-transparent'
                : 'bg-background/90 text-foreground border-border/60'
            )}
          >
            <Route className="w-3 h-3" />
            <span>Routes</span>
          </button>
        </div>
      </div>

      {/* Route legend selector */}
      {showRoutes && (
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveRouteId('all')}
            className={cn(
              'px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap border',
              activeRouteId === 'all'
                ? 'bg-foreground text-background border-transparent'
                : 'bg-card border-border/60 text-foreground'
            )}
          >
            All Routes
          </button>
          {PAUL_JOURNEYS.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => setActiveRouteId(r.id)}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold whitespace-nowrap border',
                activeRouteId === r.id
                  ? 'bg-foreground text-background border-transparent'
                  : 'bg-card border-border/60 text-foreground'
              )}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: r.color }}
              />
              <span>{r.label}</span>
            </button>
          ))}
        </div>
      )}

      {/* Selected place detail card */}
      {selectedPlace && (
        <section className="rounded-2xl bg-card border border-border/60 p-4 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: TYPE_COLOR[selectedPlace.type] || '#b55656' }}
                />
                <h2 className="text-sm font-extrabold tracking-tight truncate">
                  {selectedPlace.name}
                </h2>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {selectedPlace.type}
                {selectedPlace.verseCount > 0 ? ` · ${selectedPlace.verseCount} verses` : ''}
                {` · ${selectedPlace.lat.toFixed(2)}°N, ${selectedPlace.lon.toFixed(2)}°E`}
              </p>
            </div>
            {hasActiveNote && onInsertPlace && (
              <button
                type="button"
                onClick={() => onInsertPlace(selectedPlace)}
                className="px-2.5 py-1 rounded-full bg-secondary text-secondary-foreground text-[11px] font-bold shrink-0"
              >
                Insert
              </button>
            )}
          </div>
          {selectedPlace.comment && (
            <p className="text-xs font-medium text-foreground/90">{selectedPlace.comment}</p>
          )}
          {selectedPlace.summary && (
            <p className="text-xs text-muted-foreground leading-relaxed">{selectedPlace.summary}</p>
          )}
        </section>
      )}

      {/* Places list */}
      <section className="rounded-2xl bg-card border border-border/60 divide-y divide-border/50 overflow-hidden">
        <div className="px-3.5 py-2 flex items-center justify-between">
          <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
            Places ({filteredPlaces.length})
          </p>
          <span className="text-[10px] text-muted-foreground">Tap to locate on map</span>
        </div>
        <div className="max-h-60 overflow-y-auto divide-y divide-border/40">
          {filteredPlaces.slice(0, 60).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => focusPlace(p)}
              className={cn(
                'w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-3 hover:bg-surface-low transition-colors',
                selectedPlace?.id === p.id && 'bg-secondary/10'
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <MapPin
                  className="w-3.5 h-3.5 shrink-0"
                  style={{ color: TYPE_COLOR[p.type] || '#b55656' }}
                />
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{p.name}</p>
                  {p.comment && (
                    <p className="text-[11px] text-muted-foreground truncate">{p.comment}</p>
                  )}
                </div>
              </div>
              <span className="text-[10px] font-semibold text-muted-foreground shrink-0">
                {p.verseCount > 0 ? `${p.verseCount}v` : p.type}
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
