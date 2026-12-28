/**
 * Free Bible Dictionary & Strong's Lexicon Service for ScribePad
 *
 * Supports:
 * - BDBT: Brown-Driver-Briggs Hebrew / Thayer's Greek Lexicon (Bolls.life live API + 10.0 MB offline JSON)
 * - SECE: Strong's Exhaustive Concordance Enhanced (Bolls.life live API + 14.4 MB offline JSON)
 * - SCGES: Gesenius' Hebrew & Chaldee Lexicon + Strong's (Bolls.life live API + 25.7 MB offline JSON)
 * - EASTON: Easton's Bible Dictionary (1897, Public Domain, 5.9 MB offline JSON)
 *
 * Zero APK bloat: live lookups work immediately online, and any dictionary can be
 * downloaded on demand into IndexedDB (and mirrored to Documents/ScribePad/dictionaries/ on Android).
 */

import DOMPurify from 'dompurify';
import {
  readDeviceFileSafe,
  streamJsonArrayItems,
  writeDeviceFileChunked,
} from '@/lib/streaming-json';

export type DictionaryId = 'BDBT' | 'SECE' | 'SCGES' | 'EASTON';

export interface DictionaryInfo {
  id: DictionaryId;
  shortLabel: string;
  name: string;
  description: string;
  downloadUrl: string;
  expectedBytes: number;
  supportsLiveLookup: boolean;
  isLexicon: boolean;
}

export interface DictionaryEntry {
  topic: string;
  definitionHtml: string;
  plainText: string;
  source: DictionaryId;
}

export interface DownloadedDictMeta {
  id: DictionaryId;
  downloadedAt: string;
  entryCount: number;
  sizeBytes: number;
  shardCount?: number;
}

export interface StrongsWordToken {
  word: string;
  strongs?: string; // e.g. "G25" or "H157"
}

export const DICTIONARIES: DictionaryInfo[] = [
  {
    id: 'BDBT',
    shortLabel: 'Hebrew & Greek',
    name: 'Hebrew & Greek Lexicon',
    description: "Brown-Driver-Briggs Hebrew & Thayer's Greek word meanings",
    downloadUrl: 'https://bolls.life/static/dictionaries/BDBT.json',
    expectedBytes: 10493427,
    supportsLiveLookup: true,
    isLexicon: true,
  },
  {
    id: 'SECE',
    shortLabel: "Strong's",
    name: "Strong's Word Index",
    description: 'Strong’s numbers, pronunciation & root meanings',
    downloadUrl: 'https://bolls.life/static/dictionaries/SECE.json',
    expectedBytes: 15093617,
    supportsLiveLookup: true,
    isLexicon: true,
  },
  {
    id: 'SCGES',
    shortLabel: 'OT Hebrew',
    name: 'Gesenius Hebrew Lexicon',
    description: 'In-depth Old Testament Hebrew & Aramaic word studies',
    downloadUrl: 'https://bolls.life/static/dictionaries/SCGES.json',
    expectedBytes: 26966596,
    supportsLiveLookup: true,
    isLexicon: true,
  },
  {
    id: 'EASTON',
    shortLabel: 'Bible Dictionary',
    name: "Easton's Bible Dictionary (1897)",
    description: 'People, places, customs, feasts & theological topics',
    downloadUrl:
      'https://raw.githubusercontent.com/robertrouse/theographic-bible-metadata/master/json/easton.json',
    expectedBytes: 6223301,
    supportsLiveLookup: false,
    isLexicon: false,
  },
];

const DB_NAME = 'scribepad_dictionaries_v1';
const STORE_NAME = 'dicts';
const SHARD_STORE = 'shards';
const DICT_SHARD_SIZE = 600;
const META_KEY = 'scribepad_dict_meta_v1';
const DEVICE_DIR = 'ScribePad/dictionaries';
const DIRECT_BASE = 'https://bolls.life';
const PROXY_BASE = '/api/bible';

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

export function formatDictSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(SHARD_STORE)) {
        db.createObjectStore(SHARD_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open dictionary database'));
  });
}

export function getDownloadedDictionariesMeta(): Partial<Record<DictionaryId, DownloadedDictMeta>> {
  try {
    const raw = localStorage.getItem(META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveDictMetaMap(map: Partial<Record<DictionaryId, DownloadedDictMeta>>): void {
  try {
    localStorage.setItem(META_KEY, JSON.stringify(map));
  } catch {
    // ignore quota errors
  }
}

function sanitizeDefinitionHtml(raw: string): { html: string; plain: string } {
  if (!raw) return { html: '', plain: '' };
  // Convert custom Bolls tags (<he>, <el>, <grk>) to styled spans & clean font color tags
  const normalized = raw
    .replace(/<he>/gi, '<span class="font-serif text-[1.15em]">')
    .replace(/<\/he>/gi, '</span>')
    .replace(/<(?:el|grk)>/gi, '<span class="font-serif text-[1.08em]">')
    .replace(/<\/(?:el|grk)>/gi, '</span>')
    .replace(/<a\s+href=[^>]*>/gi, '')
    .replace(/<\/a>/gi, '')
    .replace(/<font[^>]*>/gi, '<span>')
    .replace(/<\/font>/gi, '</span>')
    .replace(/<p\s*\/>/gi, '<br/>');

  const html = DOMPurify.sanitize(normalized, {
    ALLOWED_TAGS: ['b', 'strong', 'i', 'em', 'p', 'br', 'ol', 'ul', 'li', 'span', 'hr', 'big'],
    ALLOWED_ATTR: ['class'],
  });
  const plain = html
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?(?:p|li|ol|ul|hr)[^>]*>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  return { html, plain };
}

function formatEastonText(raw: string): { html: string; plain: string } {
  if (!raw) return { html: '', plain: '' };
  // Convert markdown links like [Rev. 1:8](/rev#Rev.1.8) into clean readable references
  const cleaned = raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\n{2,}/g, '<br/><br/>')
    .replace(/\n/g, ' ')
    .trim();
  const html = DOMPurify.sanitize(cleaned, { ALLOWED_TAGS: ['br', 'b', 'i', 'em', 'strong'] });
  const plain = raw
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  return { html, plain };
}

interface StoredRawItem {
  topic: string;
  definition: string;
}

async function putDictShardToIDB(
  db: IDBDatabase,
  id: DictionaryId,
  shardIndex: number,
  items: StoredRawItem[]
): Promise<void> {
  const key = `${id}::${shardIndex}`;
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(SHARD_STORE, 'readwrite');
    tx.objectStore(SHARD_STORE).put(items, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Failed to save dictionary shard'));
  });
}

async function deleteDictionaryData(id: DictionaryId): Promise<void> {
  try {
    const db = await openDB();
    const stores: string[] = [];
    if (db.objectStoreNames.contains(SHARD_STORE)) stores.push(SHARD_STORE);
    if (db.objectStoreNames.contains(STORE_NAME)) stores.push(STORE_NAME);
    if (stores.length > 0) {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(stores, 'readwrite');
        if (stores.includes(SHARD_STORE)) {
          tx.objectStore(SHARD_STORE).delete(IDBKeyRange.bound(`${id}::`, `${id}::\uffff`));
        }
        if (stores.includes(STORE_NAME)) {
          tx.objectStore(STORE_NAME).delete(id);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      });
    }
  } catch {
    // ignore
  }
}

export async function downloadDictionary(
  id: DictionaryId,
  onProgress?: (pct: number) => void
): Promise<DownloadedDictMeta> {
  const info = DICTIONARIES.find((d) => d.id === id);
  if (!info) throw new Error('Unknown dictionary');

  const urls =
    id === 'EASTON'
      ? [info.downloadUrl]
      : [`${PROXY_BASE}/static/dictionaries/${id}.json`, info.downloadUrl];

  let res: Response | null = null;
  let lastErr: unknown;
  for (const url of urls) {
    try {
      const attempt = await fetch(url);
      if (attempt.ok) {
        res = attempt;
        break;
      }
      lastErr = new Error(`HTTP ${attempt.status}`);
    } catch (err) {
      lastErr = err;
    }
  }
  if (!res) {
    throw lastErr instanceof Error ? lastErr : new Error(`Could not download ${info.shortLabel}`);
  }

  const db = await openDB();
  const fs = getCapFS();
  const expected = Number(res.headers.get('content-length') || info.expectedBytes);

  await deleteDictionaryData(id);
  if (fs) {
    try {
      await fs.rmdir({ path: `${DEVICE_DIR}/${id}`, directory: 'DOCUMENTS', recursive: true });
    } catch {
      // ignore if absent
    }
  }

  let shardBuffer: StoredRawItem[] = [];
  let shardCount = 0;
  let entryCount = 0;
  let androidMirrorOk = Boolean(fs);

  const flushShard = async () => {
    if (shardBuffer.length === 0) return;
    const shardToSave = shardBuffer;
    const shardIdx = shardCount;
    shardBuffer = [];
    shardCount++;
    entryCount += shardToSave.length;

    await putDictShardToIDB(db, id, shardIdx, shardToSave);

    if (fs && androidMirrorOk) {
      try {
        await writeDeviceFileChunked(
          fs,
          `${DEVICE_DIR}/${id}/${shardIdx}.json`,
          JSON.stringify(shardToSave)
        );
      } catch {
        androidMirrorOk = false;
      }
    }
  };

  let totalBytes = 0;
  try {
    const streamed = await streamJsonArrayItems(
      res,
      null,
      expected,
      async (itemsJson, _bytesRead, pct) => {
        for (const itemJson of itemsJson) {
          let row: any;
          try {
            row = JSON.parse(itemJson);
          } catch {
            continue;
          }
          const topic =
            id === 'EASTON'
              ? String(row?.fields?.termLabel || row?.fields?.dictLookup || '').trim()
              : String(row?.topic || '').trim();
          const definition =
            id === 'EASTON'
              ? String(row?.fields?.dictText || '').trim()
              : String(row?.definition || '').trim();

          if (!topic || !definition) continue;
          shardBuffer.push({ topic, definition });
          if (shardBuffer.length >= DICT_SHARD_SIZE) {
            await flushShard();
          }
        }

        if (onProgress) {
          onProgress(Math.min(98, Math.max(1, Math.round(pct * 0.98))));
        }
      }
    );

    totalBytes = streamed.totalBytes;
    await flushShard();

    if (entryCount === 0) {
      throw new Error(`Invalid data received for ${info.shortLabel}`);
    }
  } catch (err) {
    await deleteDictionaryData(id);
    if (fs) {
      try {
        await fs.rmdir({ path: `${DEVICE_DIR}/${id}`, directory: 'DOCUMENTS', recursive: true });
      } catch {
        // ignore
      }
    }
    throw err;
  }

  if (fs) {
    try {
      await fs.deleteFile({ path: `${DEVICE_DIR}/${id}.json`, directory: 'DOCUMENTS' });
    } catch {
      // ignore if absent
    }
  }

  onProgress?.(99);
  const meta: DownloadedDictMeta = {
    id,
    downloadedAt: new Date().toISOString(),
    entryCount,
    sizeBytes: totalBytes || info.expectedBytes,
    shardCount,
  };
  const all = getDownloadedDictionariesMeta();
  all[id] = meta;
  saveDictMetaMap(all);

  onProgress?.(100);
  return meta;
}

export async function removeDictionary(id: DictionaryId): Promise<void> {
  await deleteDictionaryData(id);

  const all = getDownloadedDictionariesMeta();
  delete all[id];
  saveDictMetaMap(all);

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

async function readOfflineDict(id: DictionaryId): Promise<StoredRawItem[] | null> {
  try {
    const db = await openDB();
    if (db.objectStoreNames.contains(STORE_NAME)) {
      const data = await new Promise<StoredRawItem[] | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(id);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      if (Array.isArray(data) && data.length > 0) return data;
    }
  } catch {
    // try device vault fallback
  }

  const fs = getCapFS();
  if (fs) {
    try {
      const raw = await readDeviceFileSafe(fs, `${DEVICE_DIR}/${id}.json`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // not stored
    }
  }
  return null;
}

async function searchOfflineDictionary(
  id: DictionaryId,
  qLower: string,
  qUpper: string
): Promise<StoredRawItem[] | null> {
  const exact: StoredRawItem[] = [];
  const prefix: StoredRawItem[] = [];
  const contains: StoredRawItem[] = [];
  const isEaston = id === 'EASTON';

  const scanItems = (items: StoredRawItem[]): boolean => {
    for (const item of items) {
      const tLower = item.topic.toLowerCase();
      if (tLower === qLower || item.topic.toUpperCase() === qUpper) {
        exact.push(item);
      } else if (tLower.startsWith(qLower) && prefix.length < 15) {
        prefix.push(item);
      } else if (
        contains.length < 12 &&
        (tLower.includes(qLower) || (!isEaston && item.definition.toLowerCase().includes(qLower)))
      ) {
        contains.push(item);
      }
      if (exact.length >= 5 && prefix.length >= 10) return true;
    }
    return false;
  };

  // 1a. Stream across sharded IndexedDB records (1 shard in RAM at a time)
  try {
    const db = await openDB();
    if (db.objectStoreNames.contains(SHARD_STORE)) {
      const foundShards = await new Promise<boolean>((resolve) => {
        let foundAny = false;
        const tx = db.transaction(SHARD_STORE, 'readonly');
        const range = IDBKeyRange.bound(`${id}::`, `${id}::\uffff`);
        const req = tx.objectStore(SHARD_STORE).openCursor(range);
        req.onsuccess = () => {
          const cursor = req.result;
          if (!cursor) {
            resolve(foundAny);
            return;
          }
          foundAny = true;
          const items = cursor.value;
          if (Array.isArray(items) && scanItems(items)) {
            resolve(true);
            return;
          }
          cursor.continue();
        };
        req.onerror = () => resolve(foundAny);
      });
      if (foundShards) {
        return [...exact, ...prefix, ...contains].slice(0, 15);
      }
    }
  } catch {
    // try Android shard backup / legacy monolithic fallback
  }

  // 1b. Android sharded Documents vault backup
  const fs = getCapFS();
  const meta = getDownloadedDictionariesMeta()[id];
  if (fs && meta?.shardCount && meta.shardCount > 0) {
    let foundAny = false;
    for (let i = 0; i < meta.shardCount; i++) {
      try {
        const raw = await readDeviceFileSafe(fs, `${DEVICE_DIR}/${id}/${i}.json`);
        if (!raw) continue;
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          foundAny = true;
          if (scanItems(parsed)) break;
        }
      } catch {
        // ignore missing shard
      }
    }
    if (foundAny) {
      return [...exact, ...prefix, ...contains].slice(0, 15);
    }
  }

  // 1c. Legacy monolithic offline dictionary fallback
  const legacy = await readOfflineDict(id);
  if (legacy && legacy.length > 0) {
    scanItems(legacy);
    return [...exact, ...prefix, ...contains].slice(0, 15);
  }

  return null;
}

export async function lookupDictionary(
  id: DictionaryId,
  rawQuery: string
): Promise<{ entries: DictionaryEntry[]; fromOffline: boolean; needsDownload?: boolean }> {
  const query = rawQuery.trim();
  if (!query) return { entries: [], fromOffline: false };
  const qLower = query.toLowerCase();
  const qUpper = query.toUpperCase();

  // 1. Check offline database first (<4ms across shards, works 100% offline)
  const picked = await searchOfflineDictionary(id, qLower, qUpper);
  if (picked !== null) {
    const entries: DictionaryEntry[] = picked.map((item) => {
      const formatted =
        id === 'EASTON'
          ? formatEastonText(item.definition)
          : sanitizeDefinitionHtml(item.definition);
      return {
        topic: item.topic,
        definitionHtml: formatted.html,
        plainText: formatted.plain,
        source: id,
      };
    });
    return { entries, fromOffline: true };
  }

  // 2. Easton's is offline-only (6.2 MB static file)
  const info = DICTIONARIES.find((d) => d.id === id);
  if (!info?.supportsLiveLookup) {
    return { entries: [], fromOffline: false, needsDownload: true };
  }

  // 3. Live Bolls.life API lookup
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(`${info.shortLabel} is not downloaded for offline use.`);
  }

  const encoded = encodeURIComponent(query);
  const paths = [
    `${PROXY_BASE}/dictionary-definition/${id}/${encoded}/`,
    `${DIRECT_BASE}/dictionary-definition/${id}/${encoded}/`,
  ];

  let data: any = null;
  let lastErr: unknown;
  for (const url of paths) {
    try {
      const res = await fetch(url);
      if (res.ok) {
        data = await res.json();
        break;
      }
      lastErr = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
  }
  if (!Array.isArray(data)) {
    throw lastErr instanceof Error ? lastErr : new Error('Dictionary lookup failed.');
  }

  const entries: DictionaryEntry[] = data.slice(0, 15).map((row: any) => {
    const formatted = sanitizeDefinitionHtml(String(row?.definition || ''));
    return {
      topic: String(row?.topic || query),
      definitionHtml: formatted.html,
      plainText: formatted.plain,
      source: id,
    };
  });

  return { entries, fromOffline: false };
}

/**
 * Fetches Strong's-tagged KJV words for a specific verse so users can tap any word
 * (e.g. "loved G25") to study the original Hebrew or Greek root.
 */
const strongsChapterMemCache = new Map<string, any[]>();
const STRONGS_LS_PREFIX = 'scribepad_strongs_ch_v1_';

function isNativeCapacitor(): boolean {
  try {
    return Boolean((window as any)?.Capacitor?.isNativePlatform?.());
  } catch {
    return false;
  }
}

export async function fetchVerseStrongsTokens(
  bookId: number,
  chapter: number,
  verse: number
): Promise<StrongsWordToken[]> {
  const prefix = bookId <= 39 ? 'H' : 'G';
  const cacheKey = `${bookId}_${chapter}`;

  // 1. Check in-memory & localStorage chapter cache first (instant & offline-safe)
  let data: any[] | null = strongsChapterMemCache.get(cacheKey) || null;
  if (!data) {
    try {
      const rawStored = localStorage.getItem(`${STRONGS_LS_PREFIX}${cacheKey}`);
      if (rawStored) {
        const parsed = JSON.parse(rawStored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          data = parsed;
          strongsChapterMemCache.set(cacheKey, parsed);
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  // 2. Fetch live if not cached (skip Vite proxy on native Android; retry once on transient failure)
  if (!data) {
    const urls = isNativeCapacitor()
      ? [
          `${DIRECT_BASE}/get-text/KJV/${bookId}/${chapter}/`,
          `${DIRECT_BASE}/get-text/KJV/${bookId}/${chapter}/`,
        ]
      : [
          `${PROXY_BASE}/get-text/KJV/${bookId}/${chapter}/`,
          `${DIRECT_BASE}/get-text/KJV/${bookId}/${chapter}/`,
        ];

    let fetchFailed = true;
    for (let i = 0; i < urls.length; i++) {
      const url = urls[i];
      try {
        const res = await fetch(url);
        if (!res.ok) continue;
        const ct = res.headers.get('content-type') || '';
        if (ct && !ct.includes('json') && !ct.includes('text/plain')) continue;
        const parsed = await res.json();
        if (Array.isArray(parsed) && parsed.length > 0) {
          data = parsed;
          fetchFailed = false;
          strongsChapterMemCache.set(cacheKey, parsed);
          try {
            localStorage.setItem(`${STRONGS_LS_PREFIX}${cacheKey}`, JSON.stringify(parsed));
          } catch {
            // quota full — memory cache still works
          }
          break;
        }
      } catch {
        // retry briefly on transient network hiccup
        if (i === 0) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }
    }

    if (fetchFailed || !Array.isArray(data)) {
      throw new Error('Could not load Strong’s data. Check your connection and tap Retry.');
    }
  }

  const row = data.find((v: any) => Number(v?.verse) === verse);
  if (!row?.text) return [];

  // Parse KJV inline <S>1234</S> tags into clean clickable word tokens
  const raw = String(row.text)
    .replace(/<sup>[\s\S]*?<\/sup>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .trim();

  const tokens: StrongsWordToken[] = [];
  const re = /(?:<S>(\d+)<\/S>)|([^<>\s]+)((?:<S>\d+<\/S>)*)/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw)) !== null) {
    // Standalone extra <S>1234</S> tag: skip rendering raw "S 1234 /S"
    if (match[1]) continue;
    const word = (match[2] || '').replace(/<[^>]+>/g, '').trim();
    if (!word || word === 'S' || word === '/S') continue;
    const firstCodeMatch = (match[3] || '').match(/<S>(\d+)<\/S>/i);
    tokens.push({
      word,
      strongs: firstCodeMatch ? `${prefix}${firstCodeMatch[1]}` : undefined,
    });
  }
  return tokens;
}
