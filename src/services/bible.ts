/**
 * Bible API Service — ported from Playground (Scribera)
 * Uses Bolls.life API directly (zero API key needed) with localStorage caching
 * and full chapter + single verse + keyword search support.
 */

import {
  cleanOfflineText,
  extractVerseParts,
  getDownloadedVersionsMeta,
  getOfflineChapter,
  OFFLINE_CLEAN_VERSION,
  repairLegacySpacing,
  searchOfflineTranslation,
} from './offline-bible';

const CACHE_PREFIX = 'scribepad_bible_v4_';

// One-time cleanup of stale v1/v2/v3 chapter caches
try {
  const keysToDelete: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (
      k &&
      (k.startsWith('scribepad_bible_v1_') ||
        k.startsWith('scribepad_bible_v2_') ||
        k.startsWith('scribepad_bible_v3_'))
    ) {
      keysToDelete.push(k);
    }
  }
  keysToDelete.forEach((k) => localStorage.removeItem(k));
} catch {
  // ignore
}

export interface BibleTranslation {
  id: string;
  label: string;
  title: string;
}

export const BIBLE_TRANSLATIONS: BibleTranslation[] = [
  { id: 'NKJV', label: 'NKJV', title: 'New King James Version' },
  { id: 'KJV', label: 'KJV', title: 'King James Version' },
  { id: 'ESV', label: 'ESV', title: 'English Standard Version' },
  { id: 'NLT', label: 'NLT', title: 'New Living Translation' },
  { id: 'CSB17', label: 'CSB', title: 'Christian Standard Bible' },
  { id: 'BSB', label: 'BSB', title: 'Berean Standard Bible' },
  { id: 'NASB', label: 'NASB', title: 'New American Standard Bible' },
  { id: 'LSB', label: 'LSB', title: 'Legacy Standard Bible' },
  { id: 'AMP', label: 'AMP', title: 'Amplified Bible' },
  { id: 'MSG', label: 'MSG', title: 'The Message' },
  { id: 'MEV', label: 'MEV', title: 'Modern English Version' },
  { id: 'NET', label: 'NET', title: 'New English Translation' },
  { id: 'GNT', label: 'GNT', title: 'Good News Translation' },
  { id: 'CEVD', label: 'CEV', title: 'Contemporary English Version' },
  { id: 'CEB', label: 'CEB', title: 'Common English Bible' },
  { id: 'ERV', label: 'ERV', title: 'Easy-to-Read Version' },
  { id: 'NLV', label: 'NLV', title: 'New Life Version' },
  { id: 'ISV', label: 'ISV', title: 'International Standard Version' },
  { id: 'NRSVCE', label: 'NRSV', title: 'New Revised Standard Version' },
  { id: 'RSV', label: 'RSV', title: 'Revised Standard Version' },
  { id: 'WEB', label: 'WEB', title: 'World English Bible' },
  { id: 'ASV', label: 'ASV', title: 'American Standard Version' },
  { id: 'LSV', label: 'LSV', title: 'Literal Standard Version' },
  { id: 'YLT', label: 'YLT', title: "Young's Literal Translation" },
  { id: 'CJB', label: 'CJB', title: 'Complete Jewish Bible' },
  { id: 'TLV', label: 'TLV', title: 'Tree of Life Version' },
  { id: 'NABRE', label: 'NABRE', title: 'New American Bible (Revised)' },
  { id: 'NJB1985', label: 'NJB', title: 'New Jerusalem Bible' },
  { id: 'DRB', label: 'DRB', title: 'Douay-Rheims Bible' },
  { id: 'GNV', label: 'GNV', title: 'Geneva Bible (1599)' },
];

export function getTranslationLabel(id: string): string {
  const upper = id.toUpperCase();
  return BIBLE_TRANSLATIONS.find((t) => t.id.toUpperCase() === upper)?.label || upper;
}

export interface BibleBookMeta {
  id: number;
  name: string;
  abbr: string;
  chapters: number;
  testament: 'OT' | 'NT';
}

export const BIBLE_BOOKS: BibleBookMeta[] = [
  { id: 1, name: 'Genesis', abbr: 'GEN', chapters: 50, testament: 'OT' },
  { id: 2, name: 'Exodus', abbr: 'EXO', chapters: 40, testament: 'OT' },
  { id: 3, name: 'Leviticus', abbr: 'LEV', chapters: 27, testament: 'OT' },
  { id: 4, name: 'Numbers', abbr: 'NUM', chapters: 36, testament: 'OT' },
  { id: 5, name: 'Deuteronomy', abbr: 'DEU', chapters: 34, testament: 'OT' },
  { id: 6, name: 'Joshua', abbr: 'JOS', chapters: 24, testament: 'OT' },
  { id: 7, name: 'Judges', abbr: 'JDG', chapters: 21, testament: 'OT' },
  { id: 8, name: 'Ruth', abbr: 'RUT', chapters: 4, testament: 'OT' },
  { id: 9, name: '1 Samuel', abbr: '1SA', chapters: 31, testament: 'OT' },
  { id: 10, name: '2 Samuel', abbr: '2SA', chapters: 24, testament: 'OT' },
  { id: 11, name: '1 Kings', abbr: '1KI', chapters: 22, testament: 'OT' },
  { id: 12, name: '2 Kings', abbr: '2KI', chapters: 25, testament: 'OT' },
  { id: 13, name: '1 Chronicles', abbr: '1CH', chapters: 29, testament: 'OT' },
  { id: 14, name: '2 Chronicles', abbr: '2CH', chapters: 36, testament: 'OT' },
  { id: 15, name: 'Ezra', abbr: 'EZR', chapters: 10, testament: 'OT' },
  { id: 16, name: 'Nehemiah', abbr: 'NEH', chapters: 13, testament: 'OT' },
  { id: 17, name: 'Esther', abbr: 'EST', chapters: 10, testament: 'OT' },
  { id: 18, name: 'Job', abbr: 'JOB', chapters: 42, testament: 'OT' },
  { id: 19, name: 'Psalms', abbr: 'PSA', chapters: 150, testament: 'OT' },
  { id: 20, name: 'Proverbs', abbr: 'PRO', chapters: 31, testament: 'OT' },
  { id: 21, name: 'Ecclesiastes', abbr: 'ECC', chapters: 12, testament: 'OT' },
  { id: 22, name: 'Song of Solomon', abbr: 'SNG', chapters: 8, testament: 'OT' },
  { id: 23, name: 'Isaiah', abbr: 'ISA', chapters: 66, testament: 'OT' },
  { id: 24, name: 'Jeremiah', abbr: 'JER', chapters: 52, testament: 'OT' },
  { id: 25, name: 'Lamentations', abbr: 'LAM', chapters: 5, testament: 'OT' },
  { id: 26, name: 'Ezekiel', abbr: 'EZK', chapters: 48, testament: 'OT' },
  { id: 27, name: 'Daniel', abbr: 'DAN', chapters: 12, testament: 'OT' },
  { id: 28, name: 'Hosea', abbr: 'HOS', chapters: 14, testament: 'OT' },
  { id: 29, name: 'Joel', abbr: 'JOL', chapters: 3, testament: 'OT' },
  { id: 30, name: 'Amos', abbr: 'AMO', chapters: 9, testament: 'OT' },
  { id: 31, name: 'Obadiah', abbr: 'OBA', chapters: 1, testament: 'OT' },
  { id: 32, name: 'Jonah', abbr: 'JON', chapters: 4, testament: 'OT' },
  { id: 33, name: 'Micah', abbr: 'MIC', chapters: 7, testament: 'OT' },
  { id: 34, name: 'Nahum', abbr: 'NAM', chapters: 3, testament: 'OT' },
  { id: 35, name: 'Habakkuk', abbr: 'HAB', chapters: 3, testament: 'OT' },
  { id: 36, name: 'Zephaniah', abbr: 'ZEP', chapters: 3, testament: 'OT' },
  { id: 37, name: 'Haggai', abbr: 'HAG', chapters: 2, testament: 'OT' },
  { id: 38, name: 'Zechariah', abbr: 'ZEC', chapters: 14, testament: 'OT' },
  { id: 39, name: 'Malachi', abbr: 'MAL', chapters: 4, testament: 'OT' },
  { id: 40, name: 'Matthew', abbr: 'MAT', chapters: 28, testament: 'NT' },
  { id: 41, name: 'Mark', abbr: 'MRK', chapters: 16, testament: 'NT' },
  { id: 42, name: 'Luke', abbr: 'LUK', chapters: 24, testament: 'NT' },
  { id: 43, name: 'John', abbr: 'JHN', chapters: 21, testament: 'NT' },
  { id: 44, name: 'Acts', abbr: 'ACT', chapters: 28, testament: 'NT' },
  { id: 45, name: 'Romans', abbr: 'ROM', chapters: 16, testament: 'NT' },
  { id: 46, name: '1 Corinthians', abbr: '1CO', chapters: 16, testament: 'NT' },
  { id: 47, name: '2 Corinthians', abbr: '2CO', chapters: 13, testament: 'NT' },
  { id: 48, name: 'Galatians', abbr: 'GAL', chapters: 6, testament: 'NT' },
  { id: 49, name: 'Ephesians', abbr: 'EPH', chapters: 6, testament: 'NT' },
  { id: 50, name: 'Philippians', abbr: 'PHP', chapters: 4, testament: 'NT' },
  { id: 51, name: 'Colossians', abbr: 'COL', chapters: 4, testament: 'NT' },
  { id: 52, name: '1 Thessalonians', abbr: '1TH', chapters: 5, testament: 'NT' },
  { id: 53, name: '2 Thessalonians', abbr: '2TH', chapters: 3, testament: 'NT' },
  { id: 54, name: '1 Timothy', abbr: '1TI', chapters: 6, testament: 'NT' },
  { id: 55, name: '2 Timothy', abbr: '2TI', chapters: 4, testament: 'NT' },
  { id: 56, name: 'Titus', abbr: 'TIT', chapters: 3, testament: 'NT' },
  { id: 57, name: 'Philemon', abbr: 'PHM', chapters: 1, testament: 'NT' },
  { id: 58, name: 'Hebrews', abbr: 'HEB', chapters: 13, testament: 'NT' },
  { id: 59, name: 'James', abbr: 'JAS', chapters: 5, testament: 'NT' },
  { id: 60, name: '1 Peter', abbr: '1PE', chapters: 5, testament: 'NT' },
  { id: 61, name: '2 Peter', abbr: '2PE', chapters: 3, testament: 'NT' },
  { id: 62, name: '1 John', abbr: '1JN', chapters: 5, testament: 'NT' },
  { id: 63, name: '2 John', abbr: '2JN', chapters: 1, testament: 'NT' },
  { id: 64, name: '3 John', abbr: '3JN', chapters: 1, testament: 'NT' },
  { id: 65, name: 'Jude', abbr: 'JUD', chapters: 1, testament: 'NT' },
  { id: 66, name: 'Revelation', abbr: 'REV', chapters: 22, testament: 'NT' },
];

const BOOK_ALIASES: Record<string, number> = {
  // Old Testament (1–39)
  genesis: 1, gen: 1, gn: 1, ge: 1,
  exodus: 2, exod: 2, exo: 2, ex: 2,
  leviticus: 3, lev: 3, lv: 3, le: 3,
  numbers: 4, number: 4, num: 4, nu: 4, nm: 4, nb: 4,
  deuteronomy: 5, deut: 5, deu: 5, dt: 5, de: 5,
  joshua: 6, josh: 6, jos: 6, jsh: 6,
  judges: 7, judge: 7, judg: 7, jdg: 7, jg: 7, jdgs: 7,
  ruth: 8, rut: 8, rth: 8, ru: 8,
  '1samuel': 9, '1sam': 9, '1sml': 9, '1sa': 9, '1sm': 9,
  '2samuel': 10, '2sam': 10, '2sml': 10, '2sa': 10, '2sm': 10,
  '1kings': 11, '1king': 11, '1kgs': 11, '1kng': 11, '1ki': 11, '1kg': 11,
  '2kings': 12, '2king': 12, '2kgs': 12, '2kng': 12, '2ki': 12, '2kg': 12,
  '1chronicles': 13, '1chronicle': 13, '1chron': 13, '1chrn': 13, '1chr': 13, '1ch': 13,
  '2chronicles': 14, '2chronicle': 14, '2chron': 14, '2chrn': 14, '2chr': 14, '2ch': 14,
  ezra: 15, ezr: 15, ez: 15,
  nehemiah: 16, neh: 16, ne: 16,
  esther: 17, esth: 17, est: 17, es: 17,
  job: 18, jb: 18,
  psalms: 19, psalm: 19, psa: 19, psm: 19, pss: 19, ps: 19,
  proverbs: 20, proverb: 20, prov: 20, prv: 20, pro: 20, pr: 20,
  ecclesiastes: 21, eccles: 21, eccl: 21, ecc: 21, ec: 21, qoh: 21,
  songofsolomon: 22, songofsongs: 22, songofsol: 22, canticleofcanticles: 22, canticles: 22, cant: 22, song: 22, sos: 22, sng: 22, sol: 22, sg: 22, ss: 22,
  isaiah: 23, isa: 23, is: 23,
  jeremiah: 24, jerem: 24, jer: 24, je: 24, jr: 24,
  lamentations: 25, lam: 25, la: 25,
  ezekiel: 26, ezek: 26, ezk: 26, eze: 26,
  daniel: 27, dan: 27, dn: 27, da: 27,
  hosea: 28, hos: 28, ho: 28,
  joel: 29, jol: 29, joe: 29, jl: 29,
  amos: 30, amo: 30, am: 30,
  obadiah: 31, obad: 31, oba: 31, ob: 31,
  jonah: 32, jon: 32, jnh: 32,
  micah: 33, mic: 33, mc: 33, mi: 33,
  nahum: 34, nah: 34, nam: 34, na: 34,
  habakkuk: 35, habak: 35, hab: 35, hb: 35,
  zephaniah: 36, zeph: 36, zep: 36, zp: 36,
  haggai: 37, hag: 37, hg: 37,
  zechariah: 38, zech: 38, zec: 38, zc: 38,
  malachi: 39, mal: 39, ml: 39,
  // New Testament (40–66)
  matthew: 40, matth: 40, matt: 40, mat: 40, mt: 40,
  mark: 41, mrk: 41, mar: 41, mk: 41, mr: 41,
  luke: 42, luk: 42, lke: 42, lk: 42, lu: 42, lc: 42,
  john: 43, jhn: 43, joh: 43, jno: 43, jn: 43, jo: 43,
  actsoftheapostles: 44, acts: 44, act: 44, ac: 44,
  romans: 45, roman: 45, rom: 45, rm: 45, ro: 45,
  '1corinthians': 46, '1corinthian': 46, '1corinth': 46, '1cor': 46, '1co': 46,
  '2corinthians': 47, '2corinthian': 47, '2corinth': 47, '2cor': 47, '2co': 47,
  galatians: 48, galat: 48, gal: 48, ga: 48,
  ephesians: 49, ephes: 49, eph: 49, ep: 49,
  philippians: 50, philipp: 50, philip: 50, phili: 50, phil: 50, php: 50, phl: 50, pp: 50,
  colossians: 51, coloss: 51, col: 51, cl: 51,
  '1thessalonians': 52, '1thessalonian': 52, '1thess': 52, '1thes': 52, '1ths': 52, '1th': 52,
  '2thessalonians': 53, '2thessalonian': 53, '2thess': 53, '2thes': 53, '2ths': 53, '2th': 53,
  '1timothy': 54, '1tim': 54, '1tm': 54, '1ti': 54,
  '2timothy': 55, '2tim': 55, '2tm': 55, '2ti': 55,
  titus: 56, titu: 56, tit: 56, tt: 56,
  philemon: 57, philem: 57, phlm: 57, phm: 57, phlmn: 57, philmn: 57,
  hebrews: 58, hebrew: 58, hebr: 58, heb: 58, he: 58,
  james: 59, jas: 59, jam: 59, jm: 59, ja: 59,
  '1peter': 60, '1pet': 60, '1ptr': 60, '1pt': 60, '1pe': 60,
  '2peter': 61, '2pet': 61, '2ptr': 61, '2pt': 61, '2pe': 61,
  '1john': 62, '1jhn': 62, '1joh': 62, '1jno': 62, '1jn': 62, '1jo': 62,
  '2john': 63, '2jhn': 63, '2joh': 63, '2jno': 63, '2jn': 63, '2jo': 63,
  '3john': 64, '3jhn': 64, '3joh': 64, '3jno': 64, '3jn': 64, '3jo': 64,
  jude: 65, jde: 65, jud: 65, jd: 65,
  revelation: 66, revelations: 66, apocalypse: 66, apoc: 66, rev: 66, rv: 66, re: 66,
};

function normalizeBookQueryPrefix(query: string): string {
  return query
    .trim()
    .replace(/^(?:iii|3rd|third)\s+/i, '3 ')
    .replace(/^(?:ii|2nd|second)\s+/i, '2 ')
    .replace(/^(?:i|1st|first)\s+/i, '1 ')
    .replace(/^(?:3rd|2nd|1st)(?=[a-z])/i, (m) => m[0])
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function findBookByName(query: string): BibleBookMeta | undefined {
  const norm = normalizeBookQueryPrefix(query);
  if (!norm) return undefined;
  const aliasId = BOOK_ALIASES[norm];
  if (aliasId) return BIBLE_BOOKS.find((b) => b.id === aliasId);
  return (
    BIBLE_BOOKS.find((b) => b.name.toLowerCase().replace(/[^a-z0-9]/g, '') === norm) ||
    BIBLE_BOOKS.find((b) => b.abbr.toLowerCase() === norm) ||
    (norm.length >= 3
      ? BIBLE_BOOKS.find((b) => b.name.toLowerCase().replace(/[^a-z0-9]/g, '').startsWith(norm))
      : undefined)
  );
}

export function getBookById(id: number): BibleBookMeta {
  return BIBLE_BOOKS.find((b) => b.id === id) || BIBLE_BOOKS[42]; // default John
}

export interface ChapterVerse {
  pk?: number;
  verse: number;
  text: string;
  heading?: string;
}

export interface BibleSearchResult {
  pk: number;
  translation: string;
  book: number;
  chapter: number;
  verse: number;
  text: string;
  matchType?: 'exact' | 'cross-translation' | 'semantic';
  score?: number;
}

function cleanVerseText(raw: string): string {
  return cleanOfflineText(raw);
}

const DIRECT_BASE = 'https://bolls.life';
const PROXY_BASE = '/api/bible';

async function fetchBollsJSON(path: string): Promise<any> {
  // In dev/preview, try same-origin Vite proxy first (works inside sandboxed preview panes).
  // Fall back to direct bolls.life URL (for production web/Android Capacitor builds).
  const bases = [PROXY_BASE, DIRECT_BASE];
  let lastError: unknown;
  for (const base of bases) {
    try {
      const response = await fetch(`${base}${path}`);
      if (response.ok) {
        return await response.json();
      }
      lastError = new Error(`HTTP ${response.status}`);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to fetch scripture');
}

/**
 * Fetches an entire chapter from Bolls.life API with localStorage caching.
 */
export async function fetchChapter(
  translation: string,
  bookId: number,
  chapter: number
): Promise<ChapterVerse[]> {
  let ver = translation.toUpperCase();
  if (ver === 'NIV') ver = 'NKJV';
  const cacheKey = `${CACHE_PREFIX}ch_${ver}_${bookId}_${chapter}`;

  // 1. Check full offline IndexedDB translation first (instant & works 100% offline)
  const offlineMeta = getDownloadedVersionsMeta()[ver];
  const isOfflineClean = (offlineMeta?.cleanVersion ?? 0) >= OFFLINE_CLEAN_VERSION;
  const offlineVerses = await getOfflineChapter(ver, bookId, chapter);
  const online = typeof navigator === 'undefined' || navigator.onLine;
  const repairOffline = (list: ChapterVerse[]) =>
    list.map((v) => {
      const parts = extractVerseParts(repairLegacySpacing(v.text), bookId, chapter, v.verse);
      return {
        ...v,
        text: parts.text,
        heading: v.heading || parts.heading,
      };
    });
  if (offlineVerses && offlineVerses.length > 0) {
    if (isOfflineClean || !online) {
      return isOfflineClean ? offlineVerses : repairOffline(offlineVerses);
    }
    // Legacy offline download (created before superscription/spacing fix): fall through to fetch clean chapter once while online
  }

  // 2. Check chapter localStorage cache
  const cached = localStorage.getItem(cacheKey);
  if (cached) {
    try {
      const parsed = JSON.parse(cached) as ChapterVerse[];
      if (
        Array.isArray(parsed) &&
        parsed.length > 0 &&
        !parsed[0].text.toLowerCase().includes('biblica, inc. has prohibited')
      ) {
        return parsed;
      }
      localStorage.removeItem(cacheKey);
    } catch {
      // ignore invalid cache
    }
  }

  // 3. Enforce offline-only availability if device is offline and version isn't downloaded
  if (!online) {
    throw new Error(`${getTranslationLabel(ver)} is not downloaded for offline use. Download it from the Versions list when online.`);
  }

  let data: any;
  try {
    data = await fetchBollsJSON(`/get-text/${ver}/${bookId}/${chapter}/`);
  } catch (err) {
    // If live refresh of a legacy offline chapter fails (e.g. flaky network), return repaired offline verses
    if (offlineVerses && offlineVerses.length > 0) {
      return repairOffline(offlineVerses);
    }
    throw err;
  }
  if (
    Array.isArray(data) &&
    data.length > 0 &&
    String(data[0]?.text || '').toLowerCase().includes('biblica, inc. has prohibited')
  ) {
    data = await fetchBollsJSON(`/get-text/NKJV/${bookId}/${chapter}/`);
  }
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(`No verses found for ${getBookById(bookId).name} ${chapter} (${ver})`);
  }

  const verses: ChapterVerse[] = data.map((item: { pk?: number; verse: number; text: string }) => {
    const verseNum = Number(item.verse);
    const parts = extractVerseParts(item.text, bookId, chapter, verseNum);
    return {
      pk: item.pk,
      verse: verseNum,
      text: parts.text,
      ...(parts.heading ? { heading: parts.heading } : {}),
    };
  });

  try {
    localStorage.setItem(cacheKey, JSON.stringify(verses));
  } catch {
    // storage quota full — ignore
  }

  return verses;
}

/**
 * Fetches a single verse or verse range (e.g. "John 3:16" or "Romans 8:28-30").
 */
export async function fetchPassage(
  translation: string,
  bookId: number,
  chapter: number,
  verses: number[]
): Promise<{ reference: string; text: string; version: string }> {
  const chapterVerses = await fetchChapter(translation, bookId, chapter);
  const selected = chapterVerses.filter((v) => verses.includes(v.verse));
  const book = getBookById(bookId);
  const sorted = [...verses].sort((a, b) => a - b);
  const label =
    sorted.length === 1
      ? `${book.name} ${chapter}:${sorted[0]}`
      : `${book.name} ${chapter}:${sorted[0]}-${sorted[sorted.length - 1]}`;
  return {
    reference: label,
    text: selected.map((v) => (sorted.length > 1 ? `[${v.verse}] ${v.text}` : v.text)).join(' '),
    version: translation.toUpperCase(),
  };
}

/**
 * Searches Bible text locally (offline IndexedDB + semantic index) or via Bolls.life keyword endpoint,
 * enriching results with cross-translation phrase expansion and neural semantic matches rendered in
 * the requested active translation.
 */
export async function searchBible(
  query: string,
  translation: string = 'KJV'
): Promise<BibleSearchResult[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];
  const ver = translation.toUpperCase();

  const { expandBibleSearchQuery, searchBibleSmart } = await import('./semantic-search');

  const localResults = await searchOfflineTranslation(ver, trimmed, 40);
  const literalHits: BibleSearchResult[] = localResults.map((r) => ({
    ...r,
    matchType: 'exact',
  }));

  const isOnline = typeof navigator === 'undefined' || navigator.onLine;
  if (literalHits.length === 0 && isOnline) {
    try {
      const data = await fetchBollsJSON(
        `/v2/find/${ver}?search=${encodeURIComponent(trimmed)}&match_case=false&match_whole=false`
      );
      const raw = Array.isArray(data.results) ? data.results : [];
      for (const r of raw.slice(0, 30)) {
        literalHits.push({
          ...r,
          translation: ver,
          text: cleanVerseText(r.text),
          matchType: 'exact',
        });
      }

      // If literal wording didn't match this translation, try normalized/cross-translation phrasing online
      if (literalHits.length < 4) {
        const expanded = expandBibleSearchQuery(trimmed);
        for (const variant of expanded.variants.slice(1, 3)) {
          try {
            const vData = await fetchBollsJSON(
              `/v2/find/${ver}?search=${encodeURIComponent(variant)}&match_case=false&match_whole=false`
            );
            const vRaw = Array.isArray(vData.results) ? vData.results : [];
            for (const r of vRaw.slice(0, 12)) {
              literalHits.push({
                ...r,
                translation: ver,
                text: cleanVerseText(r.text),
                matchType: 'cross-translation',
              });
            }
          } catch {
            // ignore variant error
          }
        }
      }
    } catch {
      // fall through gracefully to offline/semantic enrichment
    }
  }

  const { results } = await searchBibleSmart(trimmed, ver, literalHits);
  return results;
}

export function getTranslationTitle(id: string): string {
  const found = BIBLE_TRANSLATIONS.find((t) => t.id.toUpperCase() === id.toUpperCase());
  return found ? `${found.title} (${found.label})` : id.toUpperCase();
}
