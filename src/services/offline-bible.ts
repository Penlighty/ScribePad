/**
 * Offline Bible Storage Service (IndexedDB)
 *
 * Downloads complete translations from Bolls.life static JSON endpoints,
 * cleans verse text once on download, and indexes chapters inside IndexedDB
 * for instant (<2ms) offline chapter loading & offline keyword search.
 */

const DB_NAME = 'scribepad_offline_bibles_v1';
const STORE_NAME = 'translations';
const META_KEY = 'scribepad_offline_meta_v1';
const DIRECT_BASE = 'https://bolls.life';
const PROXY_BASE = '/api/bible';

export interface OfflineVerse {
  pk?: number;
  verse: number;
  text: string;
}

export interface OfflineVersionMeta {
  id: string;
  downloadedAt: string;
  verseCount: number;
  sizeBytes: number;
}

export interface OfflineSearchResult {
  pk: number;
  translation: string;
  book: number;
  chapter: number;
  verse: number;
  text: string;
}

function cleanOfflineText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<S>\d+<\/S>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/[\u24D0-\u24E9]/g, '')
    .replace(/\[(?:\d{1,3}|[A-Z]{1,3})\]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Offline database is not available on this device.'));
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
    req.onerror = () => reject(req.error || new Error('Failed to open offline database'));
  });
}

export function getDownloadedVersionsMeta(): Record<string, OfflineVersionMeta> {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveMetaMap(map: Record<string, OfflineVersionMeta>): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

export function isVersionDownloaded(id: string): boolean {
  const key = id.toUpperCase();
  return Boolean(getDownloadedVersionsMeta()[key]);
}

export function formatBytesMB(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb < 1 ? `${Math.round(bytes / 1024)} KB` : `${mb.toFixed(1)} MB`;
}

export async function downloadTranslationForOffline(id: string): Promise<OfflineVersionMeta> {
  const ver = id.toUpperCase();
  const path = `/static/translations/${encodeURIComponent(ver)}.json`;

  let rawText = '';
  let lastErr: unknown;
  for (const base of [PROXY_BASE, DIRECT_BASE]) {
    try {
      const res = await fetch(`${base}${path}`);
      if (res.ok) {
        rawText = await res.text();
        break;
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
  }

  if (!rawText) {
    throw lastErr instanceof Error ? lastErr : new Error(`Could not download ${ver}`);
  }

  const parsed = JSON.parse(rawText) as Array<{
    pk?: number;
    book: number;
    chapter: number;
    verse: number;
    text: string;
  }>;

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error(`Invalid translation data for ${ver}`);
  }

  // Group into chapter buckets once for instant O(1) lookup offline
  const chapters: Record<string, OfflineVerse[]> = {};
  for (const row of parsed) {
    const k = `${row.book}_${row.chapter}`;
    if (!chapters[k]) chapters[k] = [];
    chapters[k].push({
      pk: row.pk,
      verse: row.verse,
      text: cleanOfflineText(row.text),
    });
  }

  // Sort verses inside every chapter
  for (const k of Object.keys(chapters)) {
    chapters[k].sort((a, b) => a.verse - b.verse);
  }

  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(chapters, ver);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save offline translation'));
  });

  const meta: OfflineVersionMeta = {
    id: ver,
    downloadedAt: new Date().toISOString(),
    verseCount: parsed.length,
    sizeBytes: rawText.length,
  };
  const all = getDownloadedVersionsMeta();
  all[ver] = meta;
  saveMetaMap(all);
  return meta;
}

export async function removeOfflineTranslation(id: string): Promise<void> {
  const ver = id.toUpperCase();
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(ver);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore if db not created
  }
  const all = getDownloadedVersionsMeta();
  delete all[ver];
  saveMetaMap(all);
}

export async function getOfflineChapter(
  id: string,
  bookId: number,
  chapter: number
): Promise<OfflineVerse[] | null> {
  const ver = id.toUpperCase();
  if (!isVersionDownloaded(ver)) return null;

  try {
    const db = await openDB();
    const chapters = await new Promise<Record<string, OfflineVerse[]> | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ver);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!chapters) return null;
    return chapters[`${bookId}_${chapter}`] || null;
  } catch {
    return null;
  }
}

export async function searchOfflineTranslation(
  id: string,
  query: string,
  limit = 40
): Promise<OfflineSearchResult[]> {
  const ver = id.toUpperCase();
  const q = query.trim().toLowerCase();
  if (!q || !isVersionDownloaded(ver)) return [];

  try {
    const db = await openDB();
    const chapters = await new Promise<Record<string, OfflineVerse[]> | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(ver);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (!chapters) return [];

    const results: OfflineSearchResult[] = [];
    for (const [key, verses] of Object.entries(chapters)) {
      const [bookStr, chStr] = key.split('_');
      const book = parseInt(bookStr, 10);
      const chapter = parseInt(chStr, 10);
      for (const v of verses) {
        if (v.text.toLowerCase().includes(q)) {
          results.push({
            pk: v.pk ?? book * 1000000 + chapter * 1000 + v.verse,
            translation: ver,
            book,
            chapter,
            verse: v.verse,
            text: v.text,
          });
          if (results.length >= limit) return results;
        }
      }
    }
    return results;
  } catch {
    return [];
  }
}
