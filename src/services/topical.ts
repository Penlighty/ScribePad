/**
 * Nave's Topical Bible Service for ScribePad
 *
 * Ships with 18 essential curated starter topics so topical study works immediately offline.
 * The full 5,300+ topic Nave's Topical Dictionary CSV (~1.46 MB, CC BY / Public Domain via
 * BradyStephenson/bible-data) can be downloaded on demand into IndexedDB & Documents/ScribePad/study/.
 */

import { BIBLE_BOOKS, findBookByName } from '@/services/bible';

export interface TopicReference {
  displayRef: string;
  bookId: number;
  chapter: number;
  verse: number;
  endVerse?: number;
}

export interface TopicSubPoint {
  summary: string;
  refs: TopicReference[];
}

export interface BibleTopicEntry {
  id: string;
  subject: string;
  title: string;
  summary: string;
  subPoints: TopicSubPoint[];
  seeAlso: string[];
  rawEntry: string;
}

export interface DownloadedTopicsMeta {
  downloadedAt: string;
  topicCount: number;
  sizeBytes: number;
}

const DB_NAME = 'scribepad_topics_v1';
const STORE_NAME = 'topics';
const META_KEY = 'scribepad_topics_meta_v1';
const PACK_KEY = 'naves_full';
const DEVICE_FILE = 'ScribePad/study/naves_topics.json';
export const NAVES_TOPICS_URL =
  'https://raw.githubusercontent.com/BradyStephenson/bible-data/main/NavesTopicalDictionary.csv';
export const NAVES_EXPECTED_BYTES = 1461993;

const NAVE_BOOK_CODES: Record<string, number> = (() => {
  const map: Record<string, number> = {};
  for (const b of BIBLE_BOOKS) {
    map[b.abbr.toUpperCase()] = b.id;
  }
  Object.assign(map, {
    GE: 1, GEN: 1,
    EX: 2, EXO: 2,
    LE: 3, LEV: 3,
    NU: 4, NUM: 4,
    DE: 5, DEU: 5,
    JOS: 6, JOSH: 6,
    JDG: 7, JUDG: 7,
    RUT: 8, RUTH: 8,
    '1SA': 9, '1SAM': 9,
    '2SA': 10, '2SAM': 10,
    '1KI': 11, '1KGS': 11,
    '2KI': 12, '2KGS': 12,
    '1CH': 13, '1CHR': 13,
    '2CH': 14, '2CHR': 14,
    EZR: 15, EZRA: 15,
    NEH: 16, NE: 16,
    EST: 17,
    JOB: 18,
    PS: 19, PSA: 19, PSM: 19,
    PR: 20, PRO: 20, PROV: 20,
    EC: 21, ECC: 21, ECCL: 21,
    SNG: 22, SOS: 22, SON: 22, SOL: 22,
    IS: 23, ISA: 23,
    JER: 24,
    LAM: 25,
    EZK: 26, EZE: 26, EZEK: 26,
    DAN: 27, DA: 27,
    HOS: 28, HO: 28,
    JOL: 29, JOE: 29, JOEL: 29,
    AMO: 30, AM: 30, AMOS: 30,
    OBA: 31, OB: 31, OBAD: 31,
    JON: 32,
    MIC: 33,
    NAM: 34, NAH: 34,
    HAB: 35,
    ZEP: 36, ZEPH: 36,
    HAG: 37,
    ZEC: 38, ZECH: 38,
    MAL: 39,
    MT: 40, MAT: 40, MATT: 40,
    MK: 41, MRK: 41, MARK: 41,
    LK: 42, LUK: 42, LUKE: 42,
    JN: 43, JHN: 43, JOH: 43, JOHN: 43,
    ACT: 44, ACTS: 44,
    ROM: 45, RO: 45,
    '1CO': 46, '1COR': 46,
    '2CO': 47, '2COR': 47,
    GAL: 48, GA: 48,
    EPH: 49,
    PHP: 50, PHI: 50, PHIL: 50,
    COL: 51,
    '1TH': 52, '2TH': 53,
    '1TI': 54, '1TIM': 54,
    '2TI': 55, '2TIM': 55,
    TIT: 56,
    PHM: 57, PHLM: 57,
    HEB: 58,
    JAS: 59, JAM: 59,
    '1PE': 60, '1PET': 60,
    '2PE': 61, '2PET': 61,
    '1JN': 62, '1JHN': 62, '1JO': 62,
    '2JN': 63, '2JHN': 63, '2JO': 63,
    '3JN': 64, '3JHN': 64, '3JO': 64,
    JUD: 65, JDE: 65, JUDE: 65,
    REV: 66,
  });
  return map;
})();

const BOOK_NAME_BY_ID: Record<number, string> = Object.fromEntries(
  BIBLE_BOOKS.map((b) => [b.id, b.name])
);

function toTitleCase(str: string): string {
  return str
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function getCapFS(): any | null {
  try {
    const cap = (window as any)?.Capacitor;
    if (cap?.isNativePlatform?.() && cap?.Plugins?.Filesystem) {
      return cap.Plugins.Filesystem;
    }
  } catch {
    // ignore
  }
  return null;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('Offline storage unavailable'));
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
    req.onerror = () => reject(req.error);
  });
}

export function getDownloadedTopicsMeta(): DownloadedTopicsMeta | null {
  try {
    const raw = localStorage.getItem(META_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveTopicsMeta(meta: DownloadedTopicsMeta | null) {
  try {
    if (meta) localStorage.setItem(META_KEY, JSON.stringify(meta));
    else localStorage.removeItem(META_KEY);
  } catch {
    // ignore
  }
}

/** Parses Scripture citations embedded in a Nave's Topical line (e.g. "EXO 6:16-20; ROM 8:15") */
export function parseNaveLineRefs(line: string): { summary: string; refs: TopicReference[] } {
  const refs: TopicReference[] = [];
  const seen = new Set<string>();
  const refPattern = /\b([123]?[A-Z]{2,4})\s+(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?(?:,\s*(\d{1,3}))?/g;
  let match: RegExpExecArray | null;
  while ((match = refPattern.exec(line)) !== null) {
    const code = match[1].toUpperCase();
    const bookId = NAVE_BOOK_CODES[code] || findBookByName(code)?.id;
    if (!bookId) continue;
    const ch = Number(match[2]);
    const v1 = Number(match[3]);
    const endV = match[4] ? Number(match[4]) : undefined;
    if (!ch || !v1) continue;
    const bookName = BOOK_NAME_BY_ID[bookId] || code;
    const displayRef = endV && endV > v1 ? `${bookName} ${ch}:${v1}–${endV}` : `${bookName} ${ch}:${v1}`;
    if (!seen.has(displayRef)) {
      seen.add(displayRef);
      refs.push({ displayRef, bookId, chapter: ch, verse: v1, endVerse: endV });
    }
  }

  // Strip Scripture citations cleanly without eating leading digits of book names like 1JN or 2CO
  const summary = line
    .replace(/^-\s*/, '')
    .replace(
      /\b(?:[123]\s*)?[A-Z]{2,4}\s+\d[\d:,\-]*(?:\s*;\s*(?!(?:[123]\s*)?[A-Z]{2,4}\b)\d[\d:,\-]*)*/g,
      ''
    )
    .replace(/[;,\s]+/g, ' ')
    .trim();

  return { summary: summary || line.replace(/^-\s*/, '').trim(), refs };
}

function parseRawEntry(subject: string, rawEntry: string): BibleTopicEntry {
  const lines = rawEntry
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const seeAlso: string[] = [];
  const subPoints: TopicSubPoint[] = [];

  for (const line of lines) {
    const seeMatch = line.match(/^-?\s*See\s+(.+)$/i);
    if (seeMatch) {
      seeAlso.push(toTitleCase(seeMatch[1].replace(/[,;.]$/, '').trim()));
      continue;
    }
    const parsed = parseNaveLineRefs(line);
    if (parsed.refs.length > 0 || parsed.summary) {
      subPoints.push(parsed);
    }
  }

  const firstSummaries = subPoints
    .filter((p) => p.summary)
    .slice(0, 2)
    .map((p) => p.summary)
    .join(' · ');

  return {
    id: subject.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    subject,
    title: toTitleCase(subject),
    summary: firstSummaries || `Scripture references on ${toTitleCase(subject)}`,
    subPoints,
    seeAlso,
    rawEntry,
  };
}

/** Curated everyday starter topics (work instantly before any download) */
export const STARTER_TOPICS: BibleTopicEntry[] = [
  parseRawEntry(
    'LOVE',
    `-Of God for the world JHN 3:16; ROM 5:8; 1JN 4:9-10\n-God is love 1JN 4:8,16\n-Greatest commandment MAT 22:37-39; DEU 6:5\n-Patient, kind, never fails 1CO 13:4-8\n-Nothing can separate us from ROM 8:38-39\n-See GRACE; MERCY`
  ),
  parseRawEntry(
    'GRACE',
    `-Salvation by grace through faith EPH 2:8-9; ROM 3:24\n-Sufficient in weakness 2CO 12:9\n-Throne of grace HEB 4:16\n-Trains us to live godly TIT 2:11-12\n-Truth and grace through Christ JHN 1:17\n-See FORGIVENESS; MERCY`
  ),
  parseRawEntry(
    'FAITH',
    `-Definition and assurance HEB 11:1,6\n-Righteous live by faith HAB 2:4; ROM 1:17\n-Comes by hearing the Word ROM 10:17\n-Walk by faith, not sight 2CO 5:7\n-As small as a mustard seed MAT 17:20\n-See HOPE; TRUST`
  ),
  parseRawEntry(
    'PRAYER',
    `-The Lord's Prayer MAT 6:9-13; LUK 11:1-4\n-Pray without ceasing 1TH 5:17; EPH 6:18\n-Cast anxiety on God with thanksgiving PHP 4:6-7; 1PE 5:7\n-Approach God with confidence HEB 4:16; JAS 5:16\n-Jesus praying in Gethsemane MAT 26:36-44`
  ),
  parseRawEntry(
    'FORGIVENESS',
    `-Of sins through Christ EPH 1:7; COL 1:14\n-Confess sins to be cleansed 1JN 1:9; PSA 103:12\n-Forgiving one another MAT 6:14-15; EPH 4:32; COL 3:13\n-Seventy times seven MAT 18:21-22\n-Promise in New Covenant JER 31:34`
  ),
  parseRawEntry(
    'PEACE',
    `-Beyond all understanding PHP 4:6-7\n-Christ leaves His peace JHN 14:27; JHN 16:33\n-Kept in perfect peace ISA 26:3; ISA 9:6\n-Peace with God through faith ROM 5:1\n-Blessed are the peacemakers MAT 5:9; ROM 12:18`
  ),
  parseRawEntry(
    'HOPE',
    `-Anchor for the soul HEB 6:19\n-Does not disappoint ROM 5:5; ROM 15:13\n-Plans to give a hope and a future JER 29:11\n-Wait on the Lord, renew strength ISA 40:31\n-Living hope through resurrection 1PE 1:3`
  ),
  parseRawEntry(
    'WISDOM',
    `-Fear of the Lord is the beginning PRO 1:7; PRO 9:10\n-Ask God who gives generously JAS 1:5\n-Trust not in your own understanding PRO 3:5-6\n-Pure, peaceable, from above JAS 3:17\n-Christ our wisdom 1CO 1:24,30`
  ),
  parseRawEntry(
    'HOLY SPIRIT',
    `-Promised Helper and Teacher JHN 14:16-17,26\n-Poured out at Pentecost ACT 2:1-4; JOL 2:28\n-Fruit of the Spirit GAL 5:22-23\n-Intercedes in our weakness ROM 8:26-27\n-Led by the Spirit ROM 8:14; ZEC 4:6`
  ),
  parseRawEntry(
    'COVENANT',
    `-With Noah GEN 9:9-17\n-With Abraham GEN 12:1-3; GEN 15:18\n-At Sinai EXO 19:5-6; EXO 24:7-8\n-With David 2SA 7:12-16\n-New Covenant in Christ JER 31:31-34; LUK 22:20; HEB 8:6-13`
  ),
  parseRawEntry(
    'SHEPHERD',
    `-The Lord is my shepherd PSA 23:1-6\n-The Good Shepherd lays down His life JHN 10:11-16\n-Seeks the one lost sheep LUK 15:3-7\n-Carries lambs close to His heart ISA 40:11\n-Chief Shepherd 1PE 5:4`
  ),
  parseRawEntry(
    'COURAGE',
    `-Be strong and courageous JOS 1:9; DEU 31:6\n-Wait on the Lord PSA 27:1,14; PSA 31:24\n-God gave a spirit of power and love 2TI 1:7\n-If God is for us ROM 8:31`
  ),
  parseRawEntry(
    'JOY',
    `-Joy of the Lord is your strength NEH 8:10\n-In Your presence is fullness of joy PSA 16:11\n-Rejoice always PHP 4:4; 1TH 5:16\n-Weeping for a night, joy in the morning PSA 30:5`
  ),
  parseRawEntry(
    'SALVATION',
    `-God so loved the world JHN 3:16-17\n-No other name ACT 4:12\n-Confess and believe ROM 10:9-10\n-By grace through faith EPH 2:8-9; TIT 3:5`
  ),
  parseRawEntry(
    'HUMILITY',
    `-Christ humbled Himself PHP 2:5-8\n-God gives grace to the humble JAS 4:6; 1PE 5:5-6\n-Walk humbly with your God MIC 6:8\n-Blessed are the meek MAT 5:5`
  ),
  parseRawEntry(
    'PATIENCE',
    `-Slow to anger PRO 14:29; JAS 1:19\n-Run with endurance HEB 12:1\n-Wait patiently for the Lord PSA 37:7; ISA 40:31\n-Love is patient 1CO 13:4`
  ),
];

interface CompactTopicRecord {
  s: string; // subject uppercase
  e: string; // raw entry
}

let topicsCache: CompactTopicRecord[] | null = null;

function parseCSV(text: string): CompactTopicRecord[] {
  const rows: CompactTopicRecord[] = [];
  let i = 0;
  const n = text.length;
  // Skip UTF-8 BOM if present
  if (n > 0 && text.charCodeAt(0) === 0xfeff) i = 1;

  const readField = (): string => {
    if (i >= n) return '';
    if (text[i] === '"') {
      i++;
      let out = '';
      while (i < n) {
        if (text[i] === '"') {
          if (text[i + 1] === '"') {
            out += '"';
            i += 2;
          } else {
            i++;
            break;
          }
        } else {
          out += text[i++];
        }
      }
      if (text[i] === ',') i++;
      return out;
    }
    let out = '';
    while (i < n && text[i] !== ',' && text[i] !== '\n' && text[i] !== '\r') {
      out += text[i++];
    }
    if (text[i] === ',') i++;
    return out;
  };

  let rowIdx = 0;
  while (i < n) {
    const col1 = readField();
    const col2 = readField();
    const col3 = readField();
    while (i < n && (text[i] === '\r' || text[i] === '\n')) i++;
    if (rowIdx === 0 && col1.toLowerCase() === 'section') {
      rowIdx++;
      continue;
    }
    rowIdx++;
    if (col2 && col3) {
      rows.push({ s: col2.trim(), e: col3.trim() });
    }
  }
  return rows;
}

export async function downloadTopicsPack(
  onProgress?: (pct: number) => void
): Promise<DownloadedTopicsMeta> {
  const resp = await fetch(NAVES_TOPICS_URL);
  if (!resp.ok) throw new Error(`Topics download failed (HTTP ${resp.status})`);

  const total = Number(resp.headers.get('content-length')) || NAVES_EXPECTED_BYTES;
  let text = '';
  if (resp.body && typeof resp.body.getReader === 'function') {
    const reader = resp.body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    const chunks: string[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        received += value.byteLength;
        chunks.push(decoder.decode(value, { stream: true }));
        if (onProgress && total > 0) {
          onProgress(Math.min(96, Math.round((received / total) * 100)));
        }
      }
    }
    chunks.push(decoder.decode());
    text = chunks.join('');
  } else {
    text = await resp.text();
  }

  const parsed = parseCSV(text);
  if (parsed.length < 100) {
    throw new Error('Invalid topical dictionary payload.');
  }

  const db = await openDB();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(parsed, PACK_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  topicsCache = parsed;

  const fs = getCapFS();
  if (fs) {
    try {
      await fs.writeFile({
        path: DEVICE_FILE,
        data: JSON.stringify(parsed),
        directory: 'DOCUMENTS',
        encoding: 'utf8',
        recursive: true,
      });
    } catch {
      // IndexedDB saved
    }
  }

  const meta: DownloadedTopicsMeta = {
    downloadedAt: new Date().toISOString(),
    topicCount: parsed.length,
    sizeBytes: text.length,
  };
  saveTopicsMeta(meta);
  onProgress?.(100);
  return meta;
}

export async function removeTopicsPack(): Promise<void> {
  topicsCache = null;
  try {
    const db = await openDB();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(PACK_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // ignore
  }
  const fs = getCapFS();
  if (fs) {
    try {
      await fs.deleteFile({ path: DEVICE_FILE, directory: 'DOCUMENTS' });
    } catch {
      // ignore
    }
  }
  saveTopicsMeta(null);
}

async function ensureTopicsLoaded(): Promise<CompactTopicRecord[] | null> {
  if (topicsCache) return topicsCache;
  try {
    const db = await openDB();
    const res = await new Promise<CompactTopicRecord[] | undefined>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(PACK_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(undefined);
    });
    if (Array.isArray(res) && res.length > 0) {
      topicsCache = res;
      return res;
    }
  } catch {
    // try device fallback
  }
  const fs = getCapFS();
  if (fs) {
    try {
      const file = await fs.readFile({
        path: DEVICE_FILE,
        directory: 'DOCUMENTS',
        encoding: 'utf8',
      });
      const parsed = JSON.parse(file?.data || '[]');
      if (Array.isArray(parsed) && parsed.length > 0) {
        topicsCache = parsed;
        return parsed;
      }
    } catch {
      // not stored
    }
  }
  return null;
}

export async function searchTopics(
  rawQuery: string
): Promise<{ topics: BibleTopicEntry[]; isFullPack: boolean }> {
  const q = rawQuery.trim().toLowerCase();
  const full = await ensureTopicsLoaded();

  if (full && full.length > 0) {
    if (!q) {
      return { topics: STARTER_TOPICS, isFullPack: true };
    }
    const exact: CompactTopicRecord[] = [];
    const prefix: CompactTopicRecord[] = [];
    const contains: CompactTopicRecord[] = [];
    for (let i = 0; i < full.length; i++) {
      const rec = full[i];
      const s = rec.s.toLowerCase();
      if (s === q) exact.push(rec);
      else if (s.startsWith(q) && prefix.length < 16) prefix.push(rec);
      else if ((s.includes(q) || rec.e.toLowerCase().includes(q)) && contains.length < 16) {
        contains.push(rec);
      }
      if (exact.length >= 6 && prefix.length >= 16 && contains.length >= 16) break;
    }
    const merged = [...exact, ...prefix, ...contains].slice(0, 25);
    return {
      topics: merged.map((r) => parseRawEntry(r.s, r.e)),
      isFullPack: true,
    };
  }

  // Starter fallback when full Nave's pack is not yet downloaded
  if (!q) {
    return { topics: STARTER_TOPICS, isFullPack: false };
  }
  const matches = STARTER_TOPICS.filter(
    (t) =>
      t.title.toLowerCase().includes(q) ||
      t.rawEntry.toLowerCase().includes(q)
  ).sort((a, b) => {
    const aTitle = a.title.toLowerCase();
    const bTitle = b.title.toLowerCase();
    const score = (title: string) =>
      title === q ? 0 : title.startsWith(q) ? 1 : title.includes(q) ? 2 : 3;
    return score(aTitle) - score(bTitle);
  });
  return { topics: matches, isFullPack: false };
}
