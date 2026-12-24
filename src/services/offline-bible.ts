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
  heading?: string;
}

export interface OfflineVersionMeta {
  id: string;
  downloadedAt: string;
  verseCount: number;
  sizeBytes: number;
  cleanVersion?: number;
}

export const OFFLINE_CLEAN_VERSION = 4;

export interface OfflineSearchResult {
  pk: number;
  translation: string;
  book: number;
  chapter: number;
  verse: number;
  text: string;
}

export function cleanOfflineText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<S>\d+<\/S>/gi, '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?(?:p|div|li|h\d|blockquote)[^>]*>/gi, ' ')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/[\u24D0-\u24E9]/g, '')
    .replace(/\[(?:\d{1,3}|[A-Z]{1,3})\]/g, '')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const SUPERSCRIPTION_START_RE =
  /^(?:To the (?:chief Musician|choir(?:master| director)|director)|For the (?:director|choir(?:master)?)|A (?:[A-Za-z'-]+\s+){0,3}(?:psalm|song|prayer|pilgrim song|maskil|maschil|miktam|michtam|shiggaion|praise|skillful song)|Of (?:the servant|David|Asaph|Solomon)|Maskil|Maschil|Miktam|Michtam|Shiggaion|Prayer of|Song of|Psalm of)\b/i;

const SUPERSCRIPTION_CONT_RE =
  /^(?:(?:A|An|Of|For|To|When|In the day|On the day|After|During|Concerning|Set to|According to|He said)\b)/i;

const VERSE_LEAK_RE =
  /(?:\b(?:God|LORD|Lord),?\s+(?:answer|clear|bend|listen|have mercy|save|hear|help|I|you|my)\b|;\s*(?:I|you|he|we|my|answer|do not)\b|\b(?:I've|I'm|I will|I lift|I run|I love|I give|I cried|my soul|my life|my enemies)\b)/i;

function splitSuperscriptionSentences(text: string): { heading?: string; text: string } {
  let pos = 0;
  const headingParts: string[] = [];
  let first = true;

  while (pos < text.length) {
    const slice = text.slice(pos);
    const m = slice.match(/^([^.!?]{2,280}\.)\s+([\s\S]+)$/);
    if (!m) break;
    const sent = m[1].trim();
    if (first) {
      if (!SUPERSCRIPTION_START_RE.test(sent) || VERSE_LEAK_RE.test(sent)) break;
      headingParts.push(sent);
      pos += m[1].length + (slice.slice(m[1].length).match(/^\s+/)?.[0].length || 1);
      first = false;
    } else {
      if (SUPERSCRIPTION_CONT_RE.test(sent) && !VERSE_LEAK_RE.test(sent)) {
        headingParts.push(sent);
        pos += m[1].length + (slice.slice(m[1].length).match(/^\s+/)?.[0].length || 1);
      } else {
        break;
      }
    }
  }

  const rest = text.slice(pos).trim();
  if (headingParts.length > 0 && rest) {
    return { heading: headingParts.join(' '), text: rest };
  }
  return { text };
}

/**
 * Separates liturgical introductions/superscriptions (e.g. "A Psalm of David.", "A David psalm")
 * from verse 1 of Psalms (book 19) without leaking any part of verse 1 into the heading.
 * Verified across 750 Psalm verse-1 entries (MSG, CSB17, AMP, NKJV, KJV).
 */
export function extractVerseParts(
  raw: string,
  bookId: number,
  _chapter: number,
  verse: number
): { heading?: string; text: string } {
  if (!raw) return { text: '' };
  if (!(bookId === 19 && verse === 1)) {
    return { text: cleanOfflineText(raw) };
  }

  // 1. Explicit <b>...</b> or <i>...</i> wrapper (CSB17, NKJV)
  const tagMatch = raw.match(/^\s*<(b|i)>([\s\S]*?)<\/\1>(?:\s*<\/\1>)?\s*([\s\S]+)$/i);
  if (tagMatch) {
    const candidate = cleanOfflineText(tagMatch[2]);
    const restRaw = tagMatch[3];
    const hasV1Marker = /^\s*<sup>\s*\[?1\]?\s*<\/sup>/i.test(restRaw);
    const rest = cleanOfflineText(restRaw);
    // Avoid splitting mid-heading when AMP writes "<i>A Psalm</i> of David."
    const continuesMidHeading = !hasV1Marker && !/[.!?]$/.test(candidate) && /^[a-z]/.test(rest);
    if (
      candidate &&
      rest &&
      candidate.length <= 320 &&
      !continuesMidHeading &&
      (SUPERSCRIPTION_START_RE.test(candidate) || hasV1Marker)
    ) {
      return { heading: candidate, text: rest };
    }
  }

  // 2. Explicit <sup>[1]</sup> marker separating intro from verse 1
  const v1MarkerMatch = raw.match(/^([\s\S]+?)<sup>\s*\[1\]\s*<\/sup>\s*([\s\S]+)$/i);
  if (v1MarkerMatch) {
    const candidate = cleanOfflineText(v1MarkerMatch[1]);
    const rest = cleanOfflineText(v1MarkerMatch[2]);
    if (candidate && rest && candidate.length <= 320) {
      return { heading: candidate, text: rest };
    }
  }

  // 3. MSG-style clean line before <br/> (only when line has no ';' or mid-line '. ' into verse)
  const brMatch = raw.match(/^\s*([\s\S]*?)<br\s*\/?>\s*([\s\S]+)$/i);
  if (brMatch) {
    const candidate = cleanOfflineText(brMatch[1]);
    const rest = cleanOfflineText(brMatch[2]);
    if (
      candidate &&
      rest &&
      candidate.length <= 280 &&
      SUPERSCRIPTION_START_RE.test(candidate) &&
      !candidate.includes(';') &&
      !candidate.includes('. ') &&
      !VERSE_LEAK_RE.test(candidate)
    ) {
      return { heading: candidate, text: rest };
    }
  }

  // 4. Plain-text leading superscription sentence(s) ending with '.' (KJV, NASB, AMP, RSV)
  const cleaned = cleanOfflineText(raw);
  return splitSuperscriptionSentences(cleaned);
}

/**
 * Best-effort spacing repair for verses cached/downloaded before <br/> -> ' ' fix.
 */
export function repairLegacySpacing(text: string): string {
  if (!text) return '';
  return text
    .replace(/([.!?])([A-Z])/g, '$1 $2')
    .replace(/(:)([""'A-Z])/g, '$1 $2')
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

const BIBLES_DIR = 'ScribePad/bibles';
const BIBLES_META_FILE = `${BIBLES_DIR}/meta.json`;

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

async function saveBibleToDevice(ver: string, chapters: Record<string, OfflineVerse[]>, allMeta: Record<string, OfflineVersionMeta>): Promise<void> {
  const fs = getCapFS();
  if (!fs) return;
  try {
    await fs.writeFile({
      path: `${BIBLES_DIR}/${ver}.json`,
      data: JSON.stringify(chapters),
      directory: 'DOCUMENTS',
      encoding: 'utf8',
      recursive: true,
    });
    await fs.writeFile({
      path: BIBLES_META_FILE,
      data: JSON.stringify(allMeta, null, 2),
      directory: 'DOCUMENTS',
      encoding: 'utf8',
      recursive: true,
    });
  } catch {
    // IndexedDB copy is still intact
  }
}

async function removeBibleFromDevice(ver: string, allMeta: Record<string, OfflineVersionMeta>): Promise<void> {
  const fs = getCapFS();
  if (!fs) return;
  try {
    await fs.deleteFile({
      path: `${BIBLES_DIR}/${ver}.json`,
      directory: 'DOCUMENTS',
    });
  } catch {
    // ignore if missing
  }
  try {
    await fs.writeFile({
      path: BIBLES_META_FILE,
      data: JSON.stringify(allMeta, null, 2),
      directory: 'DOCUMENTS',
      encoding: 'utf8',
      recursive: true,
    });
  } catch {
    // ignore
  }
}

/**
 * Restores any offline Bibles saved in Documents/ScribePad/bibles/ back into
 * IndexedDB & localStorage meta (e.g. after app update or reinstall).
 */
export async function hydrateOfflineBiblesFromDevice(): Promise<string[]> {
  const fs = getCapFS();
  if (!fs) return [];
  const restored: string[] = [];

  try {
    const currentMeta = getDownloadedVersionsMeta();
    let deviceMeta: Record<string, OfflineVersionMeta> = {};

    try {
      const metaFile = await fs.readFile({
        path: BIBLES_META_FILE,
        directory: 'DOCUMENTS',
        encoding: 'utf8',
      });
      const parsed = JSON.parse(metaFile?.data || '{}');
      if (parsed && typeof parsed === 'object') deviceMeta = parsed;
    } catch {
      // Fallback: scan directory directly if meta.json wasn't present
      try {
        const listing = await fs.readdir({
          path: BIBLES_DIR,
          directory: 'DOCUMENTS',
        });
        for (const entry of listing?.files || []) {
          const name = typeof entry === 'string' ? entry : entry?.name;
          if (name && name.endsWith('.json') && name !== 'meta.json') {
            const ver = name.replace(/\.json$/i, '').toUpperCase();
            deviceMeta[ver] = {
              id: ver,
              downloadedAt: new Date().toISOString(),
              verseCount: 0,
              sizeBytes: 0,
            };
          }
        }
      } catch {
        return [];
      }
    }

    const missingVersions = Object.keys(deviceMeta).filter((v) => !currentMeta[v]);
    if (missingVersions.length === 0) return [];

    const db = await openDB();
    for (const ver of missingVersions) {
      try {
        const f = await fs.readFile({
          path: `${BIBLES_DIR}/${ver}.json`,
          directory: 'DOCUMENTS',
          encoding: 'utf8',
        });
        const chapters = JSON.parse(f?.data || '{}') as Record<string, OfflineVerse[]>;
        if (!chapters || Object.keys(chapters).length === 0) continue;

        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction(STORE_NAME, 'readwrite');
          tx.objectStore(STORE_NAME).put(chapters, ver);
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });

        currentMeta[ver] = deviceMeta[ver];
        restored.push(ver);
      } catch {
        // Skip unreadable file
      }
    }

    if (restored.length > 0) {
      saveMetaMap(currentMeta);
    }
  } catch {
    // ignore
  }
  return restored;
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
    const parts = extractVerseParts(row.text, row.book, row.chapter, row.verse);
    chapters[k].push({
      pk: row.pk,
      verse: row.verse,
      text: parts.text,
      ...(parts.heading ? { heading: parts.heading } : {}),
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
    cleanVersion: OFFLINE_CLEAN_VERSION,
  };
  const all = getDownloadedVersionsMeta();
  all[ver] = meta;
  saveMetaMap(all);

  // Mirror to Documents/ScribePad/bibles/ so downloads survive updates/reinstalls
  await saveBibleToDevice(ver, chapters, all);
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
  await removeBibleFromDevice(ver, all);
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
