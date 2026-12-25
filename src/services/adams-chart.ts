/**
 * Adams' Synchronological Chart of Universal History (1871 / 1878, Public Domain)
 *
 * Digitized by the David Rumsey Map Collection & hosted on Archive.org as 10
 * high-resolution panels spanning 4004 BC to 1878 AD (~11 MB total), plus a
 * panoramic composite strip and original explanatory text key.
 *
 * Zero APK bloat: streams online immediately and supports one-tap offline
 * caching in IndexedDB (and mirroring to Documents/ScribePad/study/adams/).
 */

export interface AdamsPanel {
  id: string;
  number: number;
  label: string;
  period: string;
  url: string;
  sizeBytes: number;
}

export const ADAMS_COMPOSITE_URL =
  'https://archive.org/download/dr_composite-of-adams-synchronological-chart-of-universal-history-through-6000013/6000013.jpg';

export const ADAMS_KEY_URL =
  'https://archive.org/download/dr_text-page-adams-synchronological-chart-of-universal-history-through-the-6000012/6000012.jpg';

export const ADAMS_PANELS: AdamsPanel[] = [
  {
    id: 'panel-1',
    number: 1,
    label: 'Panel 1',
    period: '4004–2348 BC · Creation & Antediluvian Age',
    url: 'https://archive.org/download/dr_page-1-adams-synchronological-chart-of-universal-history-through-the-ey-6000002/6000002.jpg',
    sizeBytes: 792206,
  },
  {
    id: 'panel-2',
    number: 2,
    label: 'Panel 2',
    period: '2348–1700 BC · Flood, Babel & Patriarchs',
    url: 'https://archive.org/download/dr_page-2-adams-synchronological-chart-of-universal-history-through-the-ey-6000003/6000003.jpg',
    sizeBytes: 963178,
  },
  {
    id: 'panel-3',
    number: 3,
    label: 'Panel 3',
    period: '1700–1100 BC · Exodus, Conquest & Judges',
    url: 'https://archive.org/download/dr_page-3-adams-synchronological-chart-of-universal-history-through-the-ey-6000004/6000004.jpg',
    sizeBytes: 894000,
  },
  {
    id: 'panel-4',
    number: 4,
    label: 'Panel 4',
    period: '1100–600 BC · United & Divided Kingdoms',
    url: 'https://archive.org/download/dr_page-4-adams-synchronological-chart-of-universal-history-through-the-ey-6000005/6000005.jpg',
    sizeBytes: 1170000,
  },
  {
    id: 'panel-5',
    number: 5,
    label: 'Panel 5',
    period: '600–100 BC · Exile, Persia & Greece',
    url: 'https://archive.org/download/dr_page-5-adams-synchronological-chart-of-universal-history-through-the-ey-6000006/6000006.jpg',
    sizeBytes: 1228000,
  },
  {
    id: 'panel-6',
    number: 6,
    label: 'Panel 6',
    period: '100 BC–400 AD · Rome, Christ & Early Church',
    url: 'https://archive.org/download/dr_page-6-adams-synchronological-chart-of-universal-history-through-the-ey-6000007/6000007.jpg',
    sizeBytes: 1256000,
  },
  {
    id: 'panel-7',
    number: 7,
    label: 'Panel 7',
    period: '400–1000 AD · Fall of Rome & Early Middle Ages',
    url: 'https://archive.org/download/dr_page-7-adams-synchronological-chart-of-universal-history-through-the-ey-6000008/6000008.jpg',
    sizeBytes: 1277000,
  },
  {
    id: 'panel-8',
    number: 8,
    label: 'Panel 8',
    period: '1000–1500 AD · High Middle Ages & Renaissance',
    url: 'https://archive.org/download/dr_page-8-adams-synchronological-chart-of-universal-history-through-the-ey-6000009/6000009.jpg',
    sizeBytes: 1328000,
  },
  {
    id: 'panel-9',
    number: 9,
    label: 'Panel 9',
    period: '1500–1750 AD · Reformation & Age of Discovery',
    url: 'https://archive.org/download/dr_page-9-adams-synchronological-chart-of-universal-history-through-the-ey-6000010/6000010.jpg',
    sizeBytes: 1339000,
  },
  {
    id: 'panel-10',
    number: 10,
    label: 'Panel 10',
    period: '1750–1878 AD · Modern Era & World Nations',
    url: 'https://archive.org/download/dr_page-10-adams-synchronological-chart-of-universal-history-through-the-e-6000011/6000011.jpg',
    sizeBytes: 911000,
  },
];

export const ADAMS_TOTAL_BYTES = ADAMS_PANELS.reduce((sum, p) => sum + p.sizeBytes, 0) + 307200 + 216000;

export interface AdamsOfflineMeta {
  downloadedAt: string;
  panelCount: number;
  sizeBytes: number;
}

const DB_NAME = 'scribepad_adams_v1';
const STORE_NAME = 'images';
const META_KEY = 'scribepad_adams_meta_v1';
const DEVICE_DIR = 'ScribePad/study/adams';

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

export async function downloadAdamsChartOffline(
  onProgress?: (pct: number, label: string) => void
): Promise<AdamsOfflineMeta> {
  const items: { key: string; url: string; filename: string }[] = [
    { key: 'composite', url: ADAMS_COMPOSITE_URL, filename: 'composite.jpg' },
    { key: 'key', url: ADAMS_KEY_URL, filename: 'text-key.jpg' },
    ...ADAMS_PANELS.map((p) => ({
      key: p.id,
      url: p.url,
      filename: `${p.id}.jpg`,
    })),
  ];

  const fs = getCapFS();
  let totalBytes = 0;

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (onProgress) {
      onProgress(Math.round((i / items.length) * 100), `${i + 1}/${items.length}`);
    }
    const resp = await fetch(item.url);
    if (!resp.ok) throw new Error(`Failed downloading ${item.filename} (HTTP ${resp.status})`);
    const blob = await resp.blob();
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
        // ignore mirror failure; IndexedDB has the image
      }
    }
  }

  const meta: AdamsOfflineMeta = {
    downloadedAt: new Date().toISOString(),
    panelCount: ADAMS_PANELS.length,
    sizeBytes: totalBytes,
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
