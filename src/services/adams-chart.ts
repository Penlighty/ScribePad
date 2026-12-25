/**
 * Adams' Synchronological Chart of Universal History (1871 / 1878, Public Domain)
 *
 * Connected directly to the David Rumsey Map Collection IIIF master scan:
 *   80,890 × 8,618 px (697 megapixels, Level 2 IIIF, CORS enabled)
 *
 * Supports:
 * 1. Deep-Zoom IIIF Tile Viewer (OpenSeadragon) — streams only visible tiles on screen
 *    at razor-sharp native resolution with zero APK bloat.
 * 2. Higher-Resolution Offline 2×2 Quadrant Panels — each of the 10 panels is split
 *    into 4 IIIF crops (tl, tr, bl, br) at 1,400 px wide each = 2,800 × ~2,983 px
 *    combined panel resolution (~20–25 MB total for all 40 quadrants + overview + key),
 *    so mobile WebView stays fast and never crashes decoding huge bitmaps.
 *
 * Cached in IndexedDB (and mirrored to Documents/ScribePad/study/adams/ on Android).
 */

export type QuadrantKey = 'tl' | 'tr' | 'bl' | 'br';

export interface AdamsQuadrant {
  key: QuadrantKey;
  storageKey: string;
  filename: string;
  url: string;
}

export interface AdamsPanel {
  id: string;
  number: number;
  label: string;
  period: string;
  /** Full panel region x start in master 80,890 px scan */
  xStart: number;
  /** Full panel region width in master 80,890 px scan */
  width: number;
  /** Normalized horizontal center (0..1) for OpenSeadragon viewport jumps */
  centerFrac: number;
  /** Single-image preview URL (used for low-overhead continuous scroll strip) */
  previewUrl: string;
  /** 4 high-resolution IIIF quadrants (tl, tr, bl, br) */
  quadrants: AdamsQuadrant[];
  /** Fallback Archive.org preview URL if IIIF is unreachable */
  fallbackUrl: string;
}

export const ADAMS_IIIF_BASE =
  'https://www.davidrumsey.com/luna/servlet/iiif/RUMSEY~8~1~226099~5505934';
export const ADAMS_IIIF_INFO_URL = `${ADAMS_IIIF_BASE}/info.json`;
export const ADAMS_MASTER_W = 80890;
export const ADAMS_MASTER_H = 8618;

/** Each quadrant is served at 1,400 px wide => 2,800 px combined width per panel */
export const QUADRANT_OUTPUT_W = 1400;

export const ADAMS_COMPOSITE_URL = `${ADAMS_IIIF_BASE}/full/1920,/0/default.jpg`;
export const ADAMS_COMPOSITE_FALLBACK_URL =
  'https://archive.org/download/dr_composite-of-adams-synchronological-chart-of-universal-history-through-6000013/6000013.jpg';

export const ADAMS_KEY_URL =
  'https://archive.org/download/dr_text-page-adams-synchronological-chart-of-universal-history-through-the-6000012/6000012.jpg';

const PANEL_META: { period: string; fallbackUrl: string }[] = [
  {
    period: '4004–2348 BC · Creation & Antediluvian Age',
    fallbackUrl:
      'https://archive.org/download/dr_page-1-adams-synchronological-chart-of-universal-history-through-the-ey-6000002/6000002.jpg',
  },
  {
    period: '2348–1700 BC · Flood, Babel & Patriarchs',
    fallbackUrl:
      'https://archive.org/download/dr_page-2-adams-synchronological-chart-of-universal-history-through-the-ey-6000003/6000003.jpg',
  },
  {
    period: '1700–1100 BC · Exodus, Conquest & Judges',
    fallbackUrl:
      'https://archive.org/download/dr_page-3-adams-synchronological-chart-of-universal-history-through-the-ey-6000004/6000004.jpg',
  },
  {
    period: '1100–600 BC · United & Divided Kingdoms',
    fallbackUrl:
      'https://archive.org/download/dr_page-4-adams-synchronological-chart-of-universal-history-through-the-ey-6000005/6000005.jpg',
  },
  {
    period: '600–100 BC · Exile, Persia & Greece',
    fallbackUrl:
      'https://archive.org/download/dr_page-5-adams-synchronological-chart-of-universal-history-through-the-ey-6000006/6000006.jpg',
  },
  {
    period: '100 BC–400 AD · Rome, Christ & Early Church',
    fallbackUrl:
      'https://archive.org/download/dr_page-6-adams-synchronological-chart-of-universal-history-through-the-ey-6000007/6000007.jpg',
  },
  {
    period: '400–1000 AD · Fall of Rome & Early Middle Ages',
    fallbackUrl:
      'https://archive.org/download/dr_page-7-adams-synchronological-chart-of-universal-history-through-the-ey-6000008/6000008.jpg',
  },
  {
    period: '1000–1500 AD · High Middle Ages & Renaissance',
    fallbackUrl:
      'https://archive.org/download/dr_page-8-adams-synchronological-chart-of-universal-history-through-the-ey-6000009/6000009.jpg',
  },
  {
    period: '1500–1750 AD · Reformation & Age of Discovery',
    fallbackUrl:
      'https://archive.org/download/dr_page-9-adams-synchronological-chart-of-universal-history-through-the-ey-6000010/6000010.jpg',
  },
  {
    period: '1750–1878 AD · Modern Era & World Nations',
    fallbackUrl:
      'https://archive.org/download/dr_page-10-adams-synchronological-chart-of-universal-history-through-the-e-6000011/6000011.jpg',
  },
];

function buildQuadrants(panelNum: number, xStart: number, panelW: number): AdamsQuadrant[] {
  const halfW1 = Math.floor(panelW / 2);
  const halfW2 = panelW - halfW1;
  const halfH1 = Math.floor(ADAMS_MASTER_H / 2);
  const halfH2 = ADAMS_MASTER_H - halfH1;

  const specs: { key: QuadrantKey; x: number; y: number; w: number; h: number }[] = [
    { key: 'tl', x: xStart, y: 0, w: halfW1, h: halfH1 },
    { key: 'tr', x: xStart + halfW1, y: 0, w: halfW2, h: halfH1 },
    { key: 'bl', x: xStart, y: halfH1, w: halfW1, h: halfH2 },
    { key: 'br', x: xStart + halfW1, y: halfH1, w: halfW2, h: halfH2 },
  ];

  return specs.map((s) => ({
    key: s.key,
    storageKey: `panel-${panelNum}-${s.key}`,
    filename: `panel-${panelNum}-${s.key}.jpg`,
    url: `${ADAMS_IIIF_BASE}/${s.x},${s.y},${s.w},${s.h}/${QUADRANT_OUTPUT_W},/0/default.jpg`,
  }));
}

export const ADAMS_PANELS: AdamsPanel[] = PANEL_META.map((m, idx) => {
  const xStart = Math.floor((idx / 10) * ADAMS_MASTER_W);
  const xEnd = idx === 9 ? ADAMS_MASTER_W : Math.floor(((idx + 1) / 10) * ADAMS_MASTER_W);
  const width = xEnd - xStart;
  const number = idx + 1;
  return {
    id: `panel-${number}`,
    number,
    label: `Panel ${number}`,
    period: m.period,
    xStart,
    width,
    centerFrac: (xStart + width / 2) / ADAMS_MASTER_W,
    previewUrl: `${ADAMS_IIIF_BASE}/${xStart},0,${width},${ADAMS_MASTER_H}/1200,/0/default.jpg`,
    quadrants: buildQuadrants(number, xStart, width),
    fallbackUrl: m.fallbackUrl,
  };
});

/** Approximate download size for all 40 HD quadrants + composite + text key (~22 MB) */
export const ADAMS_ESTIMATED_OFFLINE_BYTES = 22 * 1024 * 1024;

export interface AdamsOfflineMeta {
  downloadedAt: string;
  panelCount: number;
  quadrantCount: number;
  sizeBytes: number;
  resolution: 'hd-2x2';
}

const DB_NAME = 'scribepad_adams_v2';
const STORE_NAME = 'images';
const META_KEY = 'scribepad_adams_meta_v2';
const DEVICE_DIR = 'ScribePad/study/adams-hd';

function getCapFS(): any | null {
  try {
    const cap = (window as any)?.Capacitor;
    if (cap?.isNativePlatform?.() && cap?.Plugins?.Filesystem) {
      return cap.Plugins.Filesystem;
    }
  } catch {
    // web fallback
  }
  return null;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Offline storage is unavailable on this device.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open Adams Chart DB'));
  });
}

async function idbSetBlob(key: string, blob: Blob): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function idbGetBlob(key: string): Promise<Blob | null> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => resolve((req.result as Blob) ?? null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function idbClear(): Promise<void> {
  try {
    const db = await openDB();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
}

export function getAdamsOfflineMeta(): AdamsOfflineMeta | null {
  try {
    const raw = localStorage.getItem(META_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

async function fetchWithFallback(primaryUrl: string, fallbackUrl?: string): Promise<Blob> {
  const resp = await fetch(primaryUrl);
  if (resp.ok) return resp.blob();
  if (fallbackUrl) {
    const fb = await fetch(fallbackUrl);
    if (fb.ok) return fb.blob();
  }
  throw new Error(`HTTP ${resp.status}`);
}

/**
 * Downloads all 10 panels as 4 high-resolution quadrants each (40 quadrants total)
 * plus the panoramic composite and original text key into IndexedDB and Android
 * Documents/ScribePad/study/adams-hd/.
 */
export async function downloadAdamsChartOffline(
  onProgress?: (pct: number, label: string) => void
): Promise<AdamsOfflineMeta> {
  const items: { key: string; url: string; fallbackUrl?: string; filename: string }[] = [
    {
      key: 'composite',
      url: ADAMS_COMPOSITE_URL,
      fallbackUrl: ADAMS_COMPOSITE_FALLBACK_URL,
      filename: 'composite.jpg',
    },
    { key: 'key', url: ADAMS_KEY_URL, filename: 'text-key.jpg' },
    ...ADAMS_PANELS.flatMap((p) =>
      p.quadrants.map((q) => ({
        key: q.storageKey,
        url: q.url,
        filename: q.filename,
      }))
    ),
  ];

  const fs = getCapFS();
  let totalBytes = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (onProgress) {
      onProgress(Math.round((i / items.length) * 100), `${i + 1}/${items.length}`);
    }
    const blob = await fetchWithFallback(item.url, item.fallbackUrl);
    totalBytes += blob.size;
    await idbSetBlob(item.key, blob);

    if (fs) {
      try {
        const b64 = await blobToBase64(blob);
        await fs.writeFile({
          path: `${DEVICE_DIR}/${item.filename}`,
          directory: 'DOCUMENTS',
          data: b64,
          recursive: true,
        });
      } catch {
        // ignore mirror failure; IndexedDB holds the quadrant
      }
    }
  }

  const meta: AdamsOfflineMeta = {
    downloadedAt: new Date().toISOString(),
    panelCount: ADAMS_PANELS.length,
    quadrantCount: ADAMS_PANELS.length * 4,
    sizeBytes: totalBytes,
    resolution: 'hd-2x2',
  };
  try {
    localStorage.setItem(META_KEY, JSON.stringify(meta));
  } catch {
    // ignore
  }
  if (onProgress) onProgress(100, 'Ready');
  return meta;
}

export async function removeAdamsChartOffline(): Promise<void> {
  await idbClear();
  try {
    localStorage.removeItem(META_KEY);
  } catch {
    // ignore
  }
  const fs = getCapFS();
  if (fs) {
    try {
      await fs.rmdir({ path: DEVICE_DIR, directory: 'DOCUMENTS', recursive: true });
    } catch {
      // ignore
    }
  }
}

export async function getAdamsImageSrc(key: string, fallbackUrl: string): Promise<string> {
  const blob = await idbGetBlob(key);
  if (blob) {
    return URL.createObjectURL(blob);
  }
  return fallbackUrl;
}

/** Resolves all 4 quadrant image URLs for a single panel (offline blob URLs or live IIIF crops). */
export async function getAdamsPanelQuadrants(
  panel: AdamsPanel
): Promise<{ srcs: Record<QuadrantKey, string>; createdObjectUrls: string[] }> {
  const createdObjectUrls: string[] = [];
  const srcs = {} as Record<QuadrantKey, string>;
  await Promise.all(
    panel.quadrants.map(async (q) => {
      const blob = await idbGetBlob(q.storageKey);
      if (blob) {
        const u = URL.createObjectURL(blob);
        createdObjectUrls.push(u);
        srcs[q.key] = u;
      } else {
        srcs[q.key] = q.url;
      }
    })
  );
  return { srcs, createdObjectUrls };
}
