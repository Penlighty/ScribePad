/**
 * Free & Reputable Bible Commentaries Service for ScribePad
 *
 * Powered by AO Lab's Free Use Bible API (https://bible.helloao.org — static JSON, open CORS, zero API key):
 * - Tyndale Open Study Notes (Modern evangelical study notes, CC BY-SA 4.0)
 * - Matthew Henry's Complete Commentary (1706, Public Domain)
 * - Jamieson, Fausset & Brown Commentary (1871, Public Domain)
 * - John Gill's Exposition of the Entire Bible (1746, Public Domain)
 * - Adam Clarke's Commentary (1810, Public Domain)
 * - Albert Barnes' Notes on the New Testament (1832, Public Domain)
 * - Keil & Delitzsch Old Testament Commentary (1866, Public Domain)
 * - John Calvin's Commentaries (Reformation, Public Domain)
 * - Catena Aurea by Thomas Aquinas (Early Church Fathers on Gospels, Public Domain)
 * - Scofield Reference Notes (1917 Edition, Public Domain)
 *
 * Works live immediately with per-chapter IndexedDB caching, and supports optional
 * one-tap offline downloads into IndexedDB + Documents/ScribePad/commentaries/.
 */

import { getBookById } from '@/services/bible';
import {
  readDeviceFileSafe,
  streamJsonArrayItems,
  writeDeviceFileChunked,
} from '@/lib/streaming-json';

export type CommentaryId =
  | 'tyndale'
  | 'matthew-henry'
  | 'jamieson-fausset-brown'
  | 'john-gill'
  | 'adam-clarke'
  | 'barnes'
  | 'keil-delitzsch'
  | 'john-calvin'
  | 'catena'
  | 'scofield';

export type CommentaryCoverage = 'whole' | 'ot' | 'nt' | 'gospels' | 'selected';

export interface CommentaryInfo {
  id: CommentaryId;
  shortLabel: string;
  name: string;
  tradition: string;
  era: string;
  coverage: CommentaryCoverage;
  coverageLabel: string;
  description: string;
  licenseLabel: string;
  attribution: string;
  downloadUrl: string;
  expectedBytes: number;
}

export interface CommentarySection {
  v: number;
  text: string;
}

export interface CommentaryChapterData {
  bookId: number;
  bookName: string;
  bookAbbr: string;
  chapter: number;
  intro: string | null;
  sections: CommentarySection[];
}

export interface ResolvedVerseCommentary {
  startVerse: number;
  endVerse: number | null;
  isSectionMatch: boolean;
  text: string;
}

export interface DownloadedCommentaryMeta {
  id: CommentaryId;
  downloadedAt: string;
  chapterCount: number;
  entryCount: number;
  sizeBytes: number;
}

export interface CommentaryBlockPart {
  kind: 'paragraph' | 'bullet';
  text: string;
}

export const COMMENTARIES: CommentaryInfo[] = [
  {
    id: 'tyndale',
    shortLabel: 'Tyndale Notes',
    name: 'Tyndale Open Study Notes',
    tradition: 'Modern Study',
    era: 'Contemporary',
    coverage: 'whole',
    coverageLabel: '65 books',
    description: 'Clear, modern evangelical study notes on historical & theological meaning',
    licenseLabel: 'CC BY-SA 4.0',
    attribution: 'Tyndale Open Study Notes (Tyndale House Publishers, CC BY-SA 4.0)',
    downloadUrl: 'https://bible.helloao.org/api/c/tyndale/complete.simple.json',
    expectedBytes: 6205717,
  },
  {
    id: 'matthew-henry',
    shortLabel: 'Matthew Henry',
    name: "Matthew Henry's Complete Commentary",
    tradition: 'Devotional',
    era: '1706',
    coverage: 'whole',
    coverageLabel: '65 books',
    description: 'Beloved pastoral and devotional exposition across the Bible',
    licenseLabel: 'Public Domain',
    attribution: 'Matthew Henry’s Commentary on the Whole Bible (Public Domain)',
    downloadUrl: 'https://bible.helloao.org/api/c/matthew-henry/complete.simple.json',
    expectedBytes: 33075932,
  },
  {
    id: 'jamieson-fausset-brown',
    shortLabel: 'JFB Commentary',
    name: 'Jamieson, Fausset & Brown',
    tradition: 'Critical & Concise',
    era: '1871',
    coverage: 'whole',
    coverageLabel: 'All 66 books',
    description: 'Concise, scholarly verse-by-verse critical and explanatory commentary',
    licenseLabel: 'Public Domain',
    attribution: 'Jamieson, Fausset & Brown Bible Commentary (Public Domain)',
    downloadUrl: 'https://bible.helloao.org/api/c/jamieson-fausset-brown/complete.simple.json',
    expectedBytes: 11802758,
  },
  {
    id: 'john-gill',
    shortLabel: 'John Gill',
    name: "John Gill's Exposition",
    tradition: 'Expository',
    era: '1746',
    coverage: 'whole',
    coverageLabel: 'All 66 books',
    description: 'Exhaustive phrase-by-phrase historical, rabbinic & Baptist exposition',
    licenseLabel: 'Public Domain',
    attribution: 'John Gill’s Exposition of the Entire Bible (Public Domain)',
    downloadUrl: 'https://bible.helloao.org/api/c/john-gill/complete.simple.json',
    expectedBytes: 47574624,
  },
  {
    id: 'adam-clarke',
    shortLabel: 'Adam Clarke',
    name: "Adam Clarke's Commentary",
    tradition: 'Linguistic',
    era: '1810',
    coverage: 'whole',
    coverageLabel: 'All 66 books',
    description: 'Classic Wesleyan linguistic, cultural & critical biblical notes',
    licenseLabel: 'Public Domain',
    attribution: 'Adam Clarke’s Commentary and Critical Notes (Public Domain)',
    downloadUrl: 'https://bible.helloao.org/api/c/adam-clarke/complete.simple.json',
    expectedBytes: 21194452,
  },
  {
    id: 'barnes',
    shortLabel: "Barnes' Notes",
    name: "Barnes' Notes on the New Testament",
    tradition: 'NT Pastoral',
    era: '1832',
    coverage: 'nt',
    coverageLabel: 'NT (27 books)',
    description: 'Practical, clear New Testament verse-by-verse teaching notes',
    licenseLabel: 'Public Domain',
    attribution: "Albert Barnes' Notes on the New Testament (Public Domain)",
    downloadUrl: 'https://bible.helloao.org/api/c/barnes/complete.simple.json',
    expectedBytes: 15462723,
  },
  {
    id: 'keil-delitzsch',
    shortLabel: 'Keil & Delitzsch',
    name: 'Keil & Delitzsch OT Commentary',
    tradition: 'OT Hebrew',
    era: '1866',
    coverage: 'ot',
    coverageLabel: 'OT (39 books)',
    description: 'Premier grammatical-historical Hebrew Old Testament scholarship',
    licenseLabel: 'Public Domain',
    attribution: 'Keil & Delitzsch Commentary on the Old Testament (Public Domain)',
    downloadUrl: 'https://bible.helloao.org/api/c/keil-delitzsch/complete.simple.json',
    expectedBytes: 24416633,
  },
  {
    id: 'john-calvin',
    shortLabel: 'John Calvin',
    name: "John Calvin's Commentaries",
    tradition: 'Reformation',
    era: '1540–1565',
    coverage: 'selected',
    coverageLabel: '48 books',
    description: 'Reformation theological & contextual exegesis across OT & NT',
    licenseLabel: 'Public Domain',
    attribution: "John Calvin's Commentaries (Calvin Translation Society, Public Domain)",
    downloadUrl: 'https://bible.helloao.org/api/c/john-calvin/complete.simple.json',
    expectedBytes: 47560172,
  },
  {
    id: 'catena',
    shortLabel: 'Catena Aurea',
    name: 'Catena Aurea (Thomas Aquinas)',
    tradition: 'Church Fathers',
    era: '1263',
    coverage: 'gospels',
    coverageLabel: '4 Gospels',
    description: 'Ancient patristic commentary woven from Augustine, Chrysostom & Jerome',
    licenseLabel: 'Public Domain',
    attribution: 'Catena Aurea by St. Thomas Aquinas (Public Domain)',
    downloadUrl: 'https://bible.helloao.org/api/c/catena/complete.simple.json',
    expectedBytes: 5978284,
  },
  {
    id: 'scofield',
    shortLabel: 'Scofield (1917)',
    name: 'Scofield Reference Notes (1917)',
    tradition: 'Study Notes',
    era: '1917',
    coverage: 'whole',
    coverageLabel: 'All 66 books',
    description: 'Classic compact study outlines, book intros & topical chain notes',
    licenseLabel: 'Public Domain',
    attribution: 'Scofield Reference Notes, 1917 Edition (Public Domain)',
    downloadUrl: 'https://bible.helloao.org/api/c/scofield/complete.simple.json',
    expectedBytes: 1022304,
  },
];

const API_BASE = 'https://bible.helloao.org/api/c';
const DB_NAME = 'scribepad_commentaries_v1';
const PACK_STORE = 'packs';
const BOOK_STORE = 'books';
const CHAPTER_STORE = 'chapters';
const META_KEY = 'scribepad_commentary_meta_v1';
const ACTIVE_COMMENTARY_KEY = 'scribepad_active_commentary_v1';
const DEVICE_DIR = 'ScribePad/commentaries';

type CompactChapterPayload = {
  intro: string | null;
  sections: CommentarySection[];
};

type CompactBookPack = Record<number, CompactChapterPayload>;
type CompactCommentaryPack = Record<string, CompactChapterPayload>;

// Bounded in-memory caches for instant navigation between chapters/tabs.
// Offline downloads are stored and cached per-book (~700 KB avg) instead of one ~45 MB blob.
const offlineBookMemCache = new Map<string, CompactBookPack>();
const offlinePackMemCache = new Map<CommentaryId, CompactCommentaryPack>();
const chapterMemCache = new Map<string, CommentaryChapterData | null>();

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

export function formatCommentarySize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb < 1 ? `${Math.max(100, Math.round(bytes / 1024))} KB` : `${mb.toFixed(1)} MB`;
}

export function getCommentaryInfo(id: CommentaryId): CommentaryInfo {
  return COMMENTARIES.find((c) => c.id === id) || COMMENTARIES[0];
}

export function getActiveCommentaryId(): CommentaryId {
  try {
    const saved = localStorage.getItem(ACTIVE_COMMENTARY_KEY) as CommentaryId | null;
    if (saved && COMMENTARIES.some((c) => c.id === saved)) {
      return saved;
    }
  } catch {
    // ignore
  }
  return 'tyndale';
}

export function setActiveCommentaryId(id: CommentaryId): void {
  try {
    localStorage.setItem(ACTIVE_COMMENTARY_KEY, id);
  } catch {
    // ignore
  }
}

export function getCommentaryBookUnsupportedReason(
  id: CommentaryId,
  bookId: number
): string | null {
  const info = getCommentaryInfo(id);
  const book = getBookById(bookId);
  if (id === 'barnes' && bookId < 40) {
    return `${info.shortLabel} covers the New Testament (Matthew–Revelation).`;
  }
  if (id === 'keil-delitzsch' && bookId > 39) {
    return `${info.shortLabel} covers the Old Testament (Genesis–Malachi).`;
  }
  if (id === 'catena' && (bookId < 40 || bookId > 43)) {
    return `${info.shortLabel} covers the Four Gospels (Matthew–John).`;
  }
  if (id === 'tyndale' && bookId === 7) {
    return `${info.shortLabel} does not include notes for ${book.name}.`;
  }
  if (id === 'matthew-henry' && bookId === 22) {
    return `${info.shortLabel} does not include notes for ${book.name}.`;
  }
  return null;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Offline storage is unavailable on this device.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(PACK_STORE)) {
        db.createObjectStore(PACK_STORE);
      }
      if (!db.objectStoreNames.contains(BOOK_STORE)) {
        db.createObjectStore(BOOK_STORE);
      }
      if (!db.objectStoreNames.contains(CHAPTER_STORE)) {
        db.createObjectStore(CHAPTER_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open commentaries database'));
  });
}

export function getDownloadedCommentariesMeta(): Partial<
  Record<CommentaryId, DownloadedCommentaryMeta>
> {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCommentaryMetaMap(
  map: Partial<Record<CommentaryId, DownloadedCommentaryMeta>>
): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function flattenContentItem(item: unknown): string {
  if (typeof item === 'string') return item;
  if (!item || typeof item !== 'object') return '';
  const anyItem = item as Record<string, unknown>;
  if (typeof anyItem.text === 'string') return anyItem.text;
  if (Array.isArray(anyItem.content)) {
    return anyItem.content.map(flattenContentItem).filter(Boolean).join(' ');
  }
  return '';
}

function extractSections(rawContent: unknown): CommentarySection[] {
  if (!Array.isArray(rawContent)) return [];
  const byVerse = new Map<number, string[]>();
  for (const entry of rawContent) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const vNum = Number(item.number);
    if (!Number.isFinite(vNum) || vNum < 1) continue;

    let text = '';
    if (typeof item.text === 'string') {
      text = item.text;
    } else if (Array.isArray(item.content)) {
      text = item.content.map(flattenContentItem).filter(Boolean).join('\n\n');
    }
    const clean = text.replace(/\r\n/g, '\n').trim();
    if (!clean) continue;
    const list = byVerse.get(vNum) || [];
    list.push(clean);
    byVerse.set(vNum, list);
  }

  return Array.from(byVerse.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([v, parts]) => ({
      v,
      text: parts.join('\n\n'),
    }));
}

function rememberOfflineBook(cacheKey: string, pack: CompactBookPack): void {
  if (offlineBookMemCache.size >= 6) {
    const oldestKey = offlineBookMemCache.keys().next().value;
    if (oldestKey) offlineBookMemCache.delete(oldestKey);
  }
  offlineBookMemCache.set(cacheKey, pack);
}

async function readOfflineBook(
  id: CommentaryId,
  bookAbbr: string
): Promise<CompactBookPack | null> {
  const abbr = bookAbbr.toUpperCase();
  const cacheKey = `${id}:${abbr}`;
  const mem = offlineBookMemCache.get(cacheKey);
  if (mem) return mem;

  try {
    const db = await openDB();
    if (db.objectStoreNames.contains(BOOK_STORE)) {
      const data = await new Promise<CompactBookPack | undefined>((resolve, reject) => {
        const tx = db.transaction(BOOK_STORE, 'readonly');
        const req = tx.objectStore(BOOK_STORE).get(cacheKey);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (data && typeof data === 'object' && Object.keys(data).length > 0) {
        rememberOfflineBook(cacheKey, data);
        return data;
      }
    }
  } catch {
    // try device Documents fallback
  }

  const fs = getCapFS();
  if (fs) {
    try {
      const raw = await readDeviceFileSafe(fs, `${DEVICE_DIR}/${id}/${abbr}.json`);
      if (raw) {
        const parsed = JSON.parse(raw) as CompactBookPack;
        if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
          rememberOfflineBook(cacheKey, parsed);
          return parsed;
        }
      }
    } catch {
      // not stored on device vault
    }
  }

  return null;
}

async function putBookToIDB(
  db: IDBDatabase,
  id: CommentaryId,
  bookAbbr: string,
  bookPack: CompactBookPack
): Promise<void> {
  const key = `${id}:${bookAbbr}`;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(BOOK_STORE, 'readwrite');
    tx.objectStore(BOOK_STORE).put(bookPack, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save commentary book offline.'));
  });
}

async function deleteCommentaryData(id: CommentaryId): Promise<void> {
  for (const key of Array.from(offlineBookMemCache.keys())) {
    if (key.startsWith(`${id}:`)) {
      offlineBookMemCache.delete(key);
    }
  }
  offlinePackMemCache.delete(id);

  try {
    const db = await openDB();
    const stores: string[] = [];
    if (db.objectStoreNames.contains(BOOK_STORE)) stores.push(BOOK_STORE);
    if (db.objectStoreNames.contains(PACK_STORE)) stores.push(PACK_STORE);
    if (stores.length > 0) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(stores, 'readwrite');
        if (stores.includes(BOOK_STORE)) {
          tx.objectStore(BOOK_STORE).delete(IDBKeyRange.bound(`${id}:`, `${id}:\uffff`));
        }
        if (stores.includes(PACK_STORE)) {
          tx.objectStore(PACK_STORE).delete(id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // ignore
  }
}

async function readOfflinePack(id: CommentaryId): Promise<CompactCommentaryPack | null> {
  const mem = offlinePackMemCache.get(id);
  if (mem) return mem;

  const remember = (pack: CompactCommentaryPack) => {
    if (offlinePackMemCache.size >= 2) {
      const oldestKey = offlinePackMemCache.keys().next().value;
      if (oldestKey) offlinePackMemCache.delete(oldestKey);
    }
    offlinePackMemCache.set(id, pack);
  };

  try {
    const db = await openDB();
    if (db.objectStoreNames.contains(PACK_STORE)) {
      const data = await new Promise<CompactCommentaryPack | undefined>((resolve, reject) => {
        const tx = db.transaction(PACK_STORE, 'readonly');
        const req = tx.objectStore(PACK_STORE).get(id);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (data && typeof data === 'object' && Object.keys(data).length > 0) {
        remember(data);
        return data;
      }
    }
  } catch {
    // try device Documents fallback
  }

  const fs = getCapFS();
  if (fs) {
    try {
      const raw = await readDeviceFileSafe(fs, `${DEVICE_DIR}/${id}.json`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && Object.keys(parsed).length > 0) {
          remember(parsed);
          return parsed;
        }
      }
    } catch {
      // not stored on device vault
    }
  }

  return null;
}

async function readCachedChapter(cacheKey: string): Promise<CommentaryChapterData | null | undefined> {
  if (chapterMemCache.has(cacheKey)) {
    return chapterMemCache.get(cacheKey);
  }
  try {
    const db = await openDB();
    const data = await new Promise<CommentaryChapterData | null | undefined>((resolve, reject) => {
      const tx = db.transaction(CHAPTER_STORE, 'readonly');
      const req = tx.objectStore(CHAPTER_STORE).get(cacheKey);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (data !== undefined) {
      if (chapterMemCache.size > 120) {
        const firstKey = chapterMemCache.keys().next().value;
        if (firstKey) chapterMemCache.delete(firstKey);
      }
      chapterMemCache.set(cacheKey, data);
      return data;
    }
  } catch {
    // ignore IDB error
  }
  return undefined;
}

async function writeCachedChapter(
  cacheKey: string,
  data: CommentaryChapterData | null
): Promise<void> {
  if (chapterMemCache.size > 120) {
    const firstKey = chapterMemCache.keys().next().value;
    if (firstKey) chapterMemCache.delete(firstKey);
  }
  chapterMemCache.set(cacheKey, data);
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CHAPTER_STORE, 'readwrite');
      tx.objectStore(CHAPTER_STORE).put(data, cacheKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore cache write failures
  }
}

export async function downloadCommentary(
  id: CommentaryId,
  onProgress?: (pct: number) => void
): Promise<DownloadedCommentaryMeta> {
  const info = getCommentaryInfo(id);
  const res = await fetch(info.downloadUrl);
  if (!res.ok) {
    throw new Error(`Could not download ${info.shortLabel} (HTTP ${res.status}).`);
  }

  const db = await openDB();
  const fs = getCapFS();
  const expected = Number(res.headers.get('content-length') || info.expectedBytes);

  let chapterCount = 0;
  let entryCount = 0;
  let totalBytes = 0;
  let androidMirrorOk = Boolean(fs);

  // Clear any prior copies before writing fresh per-book entries
  await deleteCommentaryData(id);
  if (fs) {
    try {
      await fs.rmdir({ path: `${DEVICE_DIR}/${id}`, directory: 'DOCUMENTS', recursive: true });
    } catch {
      // ignore if missing
    }
  }

  try {
    const streamed = await streamJsonArrayItems(
      res,
      'books',
      expected,
      async (itemsJson, _bytesRead, pct) => {
        for (const itemJson of itemsJson) {
          let bk: any;
          try {
            bk = JSON.parse(itemJson);
          } catch {
            continue;
          }
          const bookAbbr = String(bk?.id || '').toUpperCase().trim();
          if (!bookAbbr || !Array.isArray(bk?.chapters)) continue;

          const bookPack: CompactBookPack = {};
          let bookHasData = false;

          for (const chWrapper of bk.chapters) {
            const chObj = chWrapper?.chapter;
            const chNum = Number(chObj?.number);
            if (!Number.isFinite(chNum) || chNum < 1) continue;
            const intro =
              typeof chObj?.introduction === 'string' && chObj.introduction.trim()
                ? chObj.introduction.replace(/\r\n/g, '\n').trim()
                : null;
            const sections = extractSections(chObj?.content);
            if (!intro && sections.length === 0) continue;
            bookPack[chNum] = { intro, sections };
            chapterCount++;
            entryCount += sections.length;
            bookHasData = true;
          }

          if (!bookHasData) continue;

          await putBookToIDB(db, id, bookAbbr, bookPack);

          if (fs && androidMirrorOk) {
            try {
              await writeDeviceFileChunked(
                fs,
                `${DEVICE_DIR}/${id}/${bookAbbr}.json`,
                JSON.stringify(bookPack)
              );
            } catch {
              androidMirrorOk = false;
            }
          }
        }

        if (onProgress) {
          onProgress(Math.min(98, Math.max(1, Math.round(pct * 0.98))));
        }
      }
    );

    totalBytes = streamed.totalBytes;

    if (chapterCount === 0) {
      throw new Error(`Received invalid commentary archive for ${info.shortLabel}.`);
    }
  } catch (err) {
    // Clean up any partial per-book shards if the download failed mid-stream
    await deleteCommentaryData(id);
    if (fs) {
      try {
        await fs.rmdir({ path: `${DEVICE_DIR}/${id}`, directory: 'DOCUMENTS', recursive: true });
      } catch {
        // ignore
      }
    }
    throw err;
  }

  // Remove any legacy monolithic file backup if replacing an older install
  if (fs) {
    try {
      await fs.deleteFile({ path: `${DEVICE_DIR}/${id}.json`, directory: 'DOCUMENTS' });
    } catch {
      // ignore if absent
    }
  }

  onProgress?.(99);
  const meta: DownloadedCommentaryMeta = {
    id,
    downloadedAt: new Date().toISOString(),
    chapterCount,
    entryCount,
    sizeBytes: totalBytes || info.expectedBytes,
  };
  const all = getDownloadedCommentariesMeta();
  all[id] = meta;
  saveCommentaryMetaMap(all);

  onProgress?.(100);
  return meta;
}

export async function removeCommentary(id: CommentaryId): Promise<void> {
  await deleteCommentaryData(id);

  const all = getDownloadedCommentariesMeta();
  delete all[id];
  saveCommentaryMetaMap(all);

  const fs = getCapFS();
  if (fs) {
    try {
      await fs.rmdir({ path: `${DEVICE_DIR}/${id}`, directory: 'DOCUMENTS', recursive: true });
    } catch {
      // ignore
    }
    try {
      await fs.deleteFile({ path: `${DEVICE_DIR}/${id}.json`, directory: 'DOCUMENTS' });
    } catch {
      // ignore
    }
  }
}

export async function getCommentaryChapter(
  id: CommentaryId,
  bookId: number,
  chapter: number
): Promise<{
  chapterData: CommentaryChapterData | null;
  fromOffline: boolean;
  unavailableReason?: string;
}> {
  const book = getBookById(bookId);
  const info = getCommentaryInfo(id);
  const knownUnsupported = getCommentaryBookUnsupportedReason(id, bookId);
  if (knownUnsupported) {
    return {
      chapterData: null,
      fromOffline: false,
      unavailableReason: knownUnsupported,
    };
  }

  // 1. Check per-book downloaded offline commentary storage (fast, low RAM)
  const offlineBook = await readOfflineBook(id, book.abbr);
  if (offlineBook) {
    const entry = offlineBook[chapter];
    if (!entry) {
      return {
        chapterData: null,
        fromOffline: true,
        unavailableReason: `${info.shortLabel} has no notes recorded for ${book.name} ${chapter}.`,
      };
    }
    return {
      chapterData: {
        bookId: book.id,
        bookName: book.name,
        bookAbbr: book.abbr,
        chapter,
        intro: entry.intro,
        sections: entry.sections,
      },
      fromOffline: true,
    };
  }

  // 1b. Backward-compatible fallback for packs downloaded prior to per-book storage
  const offlinePack = await readOfflinePack(id);
  if (offlinePack) {
    const entry = offlinePack[`${book.abbr}:${chapter}`];
    if (!entry) {
      return {
        chapterData: null,
        fromOffline: true,
        unavailableReason: `${info.shortLabel} has no notes recorded for ${book.name} ${chapter}.`,
      };
    }
    return {
      chapterData: {
        bookId: book.id,
        bookName: book.name,
        bookAbbr: book.abbr,
        chapter,
        intro: entry.intro,
        sections: entry.sections,
      },
      fromOffline: true,
    };
  }

  if (
    Boolean(getDownloadedCommentariesMeta()[id]) &&
    typeof navigator !== 'undefined' &&
    navigator.onLine === false
  ) {
    return {
      chapterData: null,
      fromOffline: true,
      unavailableReason: `${info.shortLabel} has no notes recorded for ${book.name} ${chapter}.`,
    };
  }

  // 2. Check cached individual chapters (IndexedDB / memory)
  const cacheKey = `${id}:${book.abbr}:${chapter}`;
  const cached = await readCachedChapter(cacheKey);
  if (cached !== undefined) {
    if (!cached) {
      return {
        chapterData: null,
        fromOffline: true,
        unavailableReason: `${info.shortLabel} has no notes recorded for ${book.name} ${chapter}.`,
      };
    }
    return {
      chapterData: cached,
      fromOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
    };
  }

  // 3. Fetch live from AO Lab Free Use Bible API
  const url = `${API_BASE}/${id}/${book.abbr}/${chapter}.json`;
  const res = await fetch(url);
  if (res.status === 404) {
    await writeCachedChapter(cacheKey, null);
    return {
      chapterData: null,
      fromOffline: false,
      unavailableReason: `${info.shortLabel} does not have notes for ${book.name} ${chapter}.`,
    };
  }
  if (!res.ok) {
    throw new Error(`Could not load ${info.shortLabel} (HTTP ${res.status}).`);
  }

  const json = await res.json();
  const chObj = json?.chapter;
  const intro =
    typeof chObj?.introduction === 'string' && chObj.introduction.trim()
      ? chObj.introduction.replace(/\r\n/g, '\n').trim()
      : null;
  const sections = extractSections(chObj?.content);

  if (!intro && sections.length === 0) {
    await writeCachedChapter(cacheKey, null);
    return {
      chapterData: null,
      fromOffline: false,
      unavailableReason: `${info.shortLabel} has no commentary notes on ${book.name} ${chapter}.`,
    };
  }

  const chapterData: CommentaryChapterData = {
    bookId: book.id,
    bookName: book.name,
    bookAbbr: book.abbr,
    chapter,
    intro,
    sections,
  };
  await writeCachedChapter(cacheKey, chapterData);
  return { chapterData, fromOffline: false };
}

/**
 * Resolves exact verse notes OR enclosing multi-verse section commentary
 * (essential for section-grouped works like Matthew Henry, Calvin, or Keil & Delitzsch).
 */
export function resolveVerseCommentary(
  chapterData: CommentaryChapterData,
  verseNum: number
): ResolvedVerseCommentary | null {
  const { sections } = chapterData;
  if (!sections || sections.length === 0) return null;

  const exactIdx = sections.findIndex((s) => s.v === verseNum);
  if (exactIdx !== -1) {
    return {
      startVerse: verseNum,
      endVerse: verseNum,
      isSectionMatch: false,
      text: sections[exactIdx].text,
    };
  }

  // Locate enclosing section whose start verse <= verseNum
  let enclosingIdx = -1;
  for (let i = 0; i < sections.length; i++) {
    if (sections[i].v <= verseNum) {
      enclosingIdx = i;
    } else {
      break;
    }
  }

  if (enclosingIdx !== -1) {
    const cur = sections[enclosingIdx];
    const next = sections[enclosingIdx + 1];
    return {
      startVerse: cur.v,
      endVerse: next && next.v > cur.v + 1 ? next.v - 1 : null,
      isSectionMatch: true,
      text: cur.text,
    };
  }

  return null;
}

/**
 * Formats raw commentary text safely into clean React-renderable paragraphs & bullet items.
 */
export function splitCommentaryBlocks(rawText: string): CommentaryBlockPart[] {
  if (!rawText) return [];
  const blocks: CommentaryBlockPart[] = [];
  const rawParagraphs = rawText
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  for (const para of rawParagraphs) {
    // Expand inline bullet points common in Tyndale Open Study Notes ("... • Point two")
    if (para.includes(' • ')) {
      const subParts = para
        .split(/\s+•\s+/)
        .map((s) => s.trim())
        .filter(Boolean);
      subParts.forEach((part, idx) => {
        if (idx === 0 && !para.startsWith('•')) {
          blocks.push({ kind: 'paragraph', text: part });
        } else {
          blocks.push({ kind: 'bullet', text: part.replace(/^•\s*/, '') });
        }
      });
    } else {
      const lines = para
        .split(/\n+/)
        .map((l) => l.trim())
        .filter(Boolean);
      for (const line of lines) {
        if (line.startsWith('• ')) {
          blocks.push({ kind: 'bullet', text: line.slice(2).trim() });
        } else {
          blocks.push({ kind: 'paragraph', text: line });
        }
      }
    }
  }

  return blocks;
}

export function getRecommendedCommentariesForBook(bookId: number): CommentaryInfo[] {
  return COMMENTARIES.filter((c) => !getCommentaryBookUnsupportedReason(c.id, bookId));
}
