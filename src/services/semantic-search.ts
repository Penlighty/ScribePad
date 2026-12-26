/**
 * Semantic & Cross-Translation Search Service for ScribePad
 *
 * Layer 1 (0 MB, Instant):
 *  - Bidirectional KJV/archaic <-> modern Biblical phrasing normalization & synonym variants
 *  - Multi-keyword & stem-aware scoring for Bible verses and personal SermonNotes
 *
 * Layer 2 (~28.7 MB optional download, 100% Offline):
 *  - Snowflake/snowflake-arctic-embed-xs (int8 ONNX) via shared Transformers.js runtime
 *  - Precomputed 66-book 31,102-verse canonical vector index (bible-semantic-index-v1.bin, 5.9 MB)
 *  - Matches paraphrased meaning or wording from another translation and displays results in
 *    whichever Bible translation the user is currently reading.
 */

import { BibleSearchResult, ChapterVerse, fetchChapter } from './bible';
import {
  SEARCH_INDEX_URL,
  SEARCH_MODEL_REPO,
  fetchPackBinaryFile,
  getAiPackStatus,
  loadTransformersRuntime,
} from './ai-runtime';
import {
  getDownloadedVersionsMeta,
  getOfflineChapter,
  isVersionDownloaded,
} from './offline-bible';
import { SermonNote } from '@/types';

const QUERY_PREFIX = 'Represent this sentence for searching relevant passages: ';

// Bidirectional archaic <-> modern Bible phrase equivalences
const PHRASE_REWRITES: Array<[RegExp, string]> = [
  [/\btake no thought\b/gi, 'do not worry'],
  [/\bdo not worry\b|\bdon'?t worry\b|\bnot anxious\b|\bbe anxious for nothing\b/gi, 'take no thought'],
  [/\bfor the morrow\b/gi, 'about tomorrow'],
  [/\babout tomorrow\b|\bfor tomorrow\b/gi, 'for the morrow'],
  [/\bcharity never faileth\b/gi, 'love never fails'],
  [/\blove never fails\b/gi, 'charity never faileth'],
  [/\bcharity\b/gi, 'love'],
  [/\bthou art\b/gi, 'you are'],
  [/\byou are\b/gi, 'thou art'],
  [/\bshall not want\b/gi, 'shall not lack'],
  [/\bnot lack\b|\blacks? nothing\b|\bneed nothing\b/gi, 'shall not want'],
  [/\bstill waters\b/gi, 'quiet waters'],
  [/\bquiet waters\b/gi, 'still waters'],
  [/\bfear not\b/gi, 'do not be afraid'],
  [/\bdo not be afraid\b|\bdon'?t be afraid\b/gi, 'fear not'],
  [/\bbegotten\b/gi, 'one and only'],
  [/\bgood deeds\b/gi, 'works'],
  [/\bworks\b/gi, 'deeds'],
  [/\bsuffereth\b/gi, 'is patient'],
  [/\bsuffer the little children\b/gi, 'let the little children come'],
];

const WORD_SYNONYMS: Record<string, string[]> = {
  thou: ['you'],
  thee: ['you'],
  thy: ['your'],
  thine: ['yours', 'your'],
  ye: ['you'],
  art: ['are'],
  wilt: ['will'],
  shalt: ['shall', 'will'],
  hath: ['has'],
  doth: ['does'],
  saith: ['says'],
  spake: ['spoke'],
  cometh: ['comes'],
  goeth: ['goes'],
  maketh: ['makes'],
  leadeth: ['leads'],
  restoreth: ['restores'],
  faileth: ['fails'],
  suffereth: ['endures', 'patient'],
  charity: ['love'],
  love: ['charity'],
  morrow: ['tomorrow'],
  tomorrow: ['morrow'],
  worry: ['anxious', 'thought', 'trouble'],
  anxious: ['worry', 'careful', 'troubled'],
  want: ['lack', 'need'],
  lack: ['want', 'need'],
  shepherd: ['pastor', 'guide'],
  afraid: ['fear', 'terrified', 'dismayed'],
  fear: ['afraid', 'terror'],
  peace: ['calm', 'still', 'rest'],
  still: ['quiet', 'calm'],
  quiet: ['still'],
  deeds: ['works'],
  works: ['deeds'],
  faith: ['belief', 'trust'],
  believe: ['trust', 'faith'],
  trust: ['believe', 'faith'],
  forgive: ['pardon', 'mercy'],
  mercy: ['compassion', 'grace'],
  grace: ['favor', 'mercy'],
  strength: ['power', 'might'],
  valley: ['darkness', 'shadow'],
  shew: ['show'],
  unto: ['to'],
  loaves: ['bread'],
  bread: ['loaves'],
  courageous: ['courage', 'strong', 'brave'],
};

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'of', 'in', 'on', 'at', 'to', 'for', 'from',
  'by', 'with', 'is', 'are', 'was', 'were', 'be', 'been', 'it', 'that', 'this', 'as',
  'where', 'when', 'what', 'which', 'who', 'verse', 'scripture', 'bible', 'about', 'says',
]);

export function tokenizeSearchTerms(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
}

export function expandBibleSearchQuery(query: string): {
  cleaned: string;
  variants: string[];
  keywords: string[];
  expandedGroups: string[][];
} {
  const cleaned = query.trim();
  const variants = new Set<string>([cleaned]);

  for (const [pattern, replacement] of PHRASE_REWRITES) {
    if (pattern.test(cleaned)) {
      pattern.lastIndex = 0;
      const rewritten = cleaned.replace(pattern, replacement).trim();
      if (rewritten && rewritten.toLowerCase() !== cleaned.toLowerCase()) {
        variants.add(rewritten);
      }
    }
  }

  // Also apply single-word modernization/archaic translation
  const tokens = cleaned.toLowerCase().split(/\s+/);
  const swapped = tokens
    .map((tok) => {
      const bare = tok.replace(/[^a-z]/g, '');
      const syn = WORD_SYNONYMS[bare];
      return syn ? syn[0] : tok;
    })
    .join(' ')
    .trim();
  if (swapped && swapped !== cleaned.toLowerCase()) {
    variants.add(swapped);
  }

  const keywords = tokenizeSearchTerms(cleaned);
  const expandedGroups = keywords.map((kw) => {
    const syns = WORD_SYNONYMS[kw] || [];
    return Array.from(new Set([kw, ...syns]));
  });

  return {
    cleaned,
    variants: Array.from(variants).slice(0, 4),
    keywords,
    expandedGroups,
  };
}

// -----------------------------------------------------------------------------
// Semantic Embedder + 31,102-verse Quantized Vector Index
// -----------------------------------------------------------------------------

interface BibleVectorIndex {
  count: number;
  dims: number;
  meta: Uint8Array; // count * 3 (book, chapter, verse)
  scales: Float32Array; // count
  packed: Uint8Array; // count * (dims / 2)
}

let cachedIndex: BibleVectorIndex | null = null;
let indexLoadPromise: Promise<BibleVectorIndex> | null = null;
let cachedEmbedder: any | null = null;
let embedderLoadPromise: Promise<any> | null = null;

// Precomputed byte -> [lo - 7, hi - 7] lookup table for instant 4-bit unpacking
const NIBBLE_LO = new Float32Array(256);
const NIBBLE_HI = new Float32Array(256);
for (let b = 0; b < 256; b++) {
  NIBBLE_LO[b] = (b & 0x0f) - 7;
  NIBBLE_HI[b] = ((b >> 4) & 0x0f) - 7;
}

async function loadBibleVectorIndex(): Promise<BibleVectorIndex> {
  if (cachedIndex) return cachedIndex;
  if (indexLoadPromise) return indexLoadPromise;

  indexLoadPromise = (async () => {
    const buf = await fetchPackBinaryFile(
      'search-semantic',
      'bible-semantic-index-v1.bin',
      SEARCH_INDEX_URL
    );
    const headerBytes = new Uint8Array(buf, 0, 8);
    const magic = String.fromCharCode(...headerBytes);
    if (magic !== 'SPBSEM01') {
      throw new Error('Invalid Bible semantic index header.');
    }
    const dv = new DataView(buf);
    const count = dv.getUint32(8, true);
    const dims = dv.getUint16(12, true);
    const bits = dv.getUint8(14);
    if (bits !== 4 || dims !== 384 || count < 30000) {
      throw new Error('Unsupported Bible semantic index format.');
    }

    let offset = 16;
    const metaLen = count * 3;
    const meta = new Uint8Array(buf, offset, metaLen);
    offset += metaLen;

    // Copy scales into aligned Float32Array (since metaLen is odd)
    const scalesCopy = new Float32Array(count);
    new Uint8Array(scalesCopy.buffer).set(new Uint8Array(buf, offset, count * 4));
    offset += count * 4;

    const packedLen = count * (dims / 2);
    const packed = new Uint8Array(buf, offset, packedLen);

    const parsed: BibleVectorIndex = {
      count,
      dims,
      meta,
      scales: scalesCopy,
      packed,
    };
    cachedIndex = parsed;
    return parsed;
  })();

  try {
    return await indexLoadPromise;
  } catch (err) {
    indexLoadPromise = null;
    throw err;
  }
}

async function loadQueryEmbedder(): Promise<any> {
  if (cachedEmbedder) return cachedEmbedder;
  if (embedderLoadPromise) return embedderLoadPromise;

  embedderLoadPromise = (async () => {
    const { pipeline } = await loadTransformersRuntime();
    const extractor = await pipeline('feature-extraction', SEARCH_MODEL_REPO, {
      dtype: 'int8',
      device: 'wasm',
    });
    cachedEmbedder = extractor;
    return extractor;
  })();

  try {
    return await embedderLoadPromise;
  } catch (err) {
    embedderLoadPromise = null;
    throw err;
  }
}

export async function isSemanticSearchReady(): Promise<boolean> {
  try {
    const st = await getAiPackStatus('search-semantic');
    return st.downloaded;
  } catch {
    return false;
  }
}

export async function embedText(text: string, isQuery: boolean): Promise<Float32Array> {
  const extractor = await loadQueryEmbedder();
  const prompt = isQuery ? `${QUERY_PREFIX}${text.trim()}` : text.trim();
  const out = await extractor(prompt, { pooling: 'cls', normalize: true });
  return new Float32Array(out.data);
}

export interface SemanticVerseHit {
  book: number;
  chapter: number;
  verse: number;
  score: number;
}

export async function querySemanticBibleIndex(
  query: string,
  topK = 18,
  minScore = 0.34
): Promise<SemanticVerseHit[]> {
  const [idx, qVec] = await Promise.all([loadBibleVectorIndex(), embedText(query, true)]);
  const { count, dims, meta, scales, packed } = idx;
  const halfDims = dims >> 1;

  // Maintain sorted small top-K min-heap array
  const bestScores = new Float32Array(topK).fill(minScore);
  const bestIdx = new Int32Array(topK).fill(-1);
  let minPos = 0;
  let currentThreshold = minScore;

  for (let i = 0; i < count; i++) {
    const base = i * halfDims;
    let rawDot = 0;
    for (let j = 0; j < halfDims; j++) {
      const byte = packed[base + j];
      const d = j << 1;
      rawDot += qVec[d] * NIBBLE_LO[byte] + qVec[d + 1] * NIBBLE_HI[byte];
    }
    const sim = rawDot * scales[i];
    if (sim > currentThreshold) {
      bestScores[minPos] = sim;
      bestIdx[minPos] = i;
      // Re-find minimum slot in tiny topK list
      let newMinPos = 0;
      let newMinVal = bestScores[0];
      for (let k = 1; k < topK; k++) {
        if (bestScores[k] < newMinVal) {
          newMinVal = bestScores[k];
          newMinPos = k;
        }
      }
      minPos = newMinPos;
      currentThreshold = newMinVal;
    }
  }

  const hits: SemanticVerseHit[] = [];
  for (let k = 0; k < topK; k++) {
    const vi = bestIdx[k];
    if (vi < 0) continue;
    const m = vi * 3;
    hits.push({
      book: meta[m],
      chapter: meta[m + 1],
      verse: meta[m + 2],
      score: bestScores[k],
    });
  }
  hits.sort((a, b) => b.score - a.score);
  return hits;
}

/**
 * Hydrates canonical (book, chapter, verse) references into text from `activeVersion`,
 * deduplicating chapter reads cleanly.
 */
async function hydrateVersesInTranslation(
  refs: SemanticVerseHit[],
  activeVersion: string
): Promise<BibleSearchResult[]> {
  const ver = activeVersion.toUpperCase();
  const chapterGroups = new Map<string, SemanticVerseHit[]>();

  for (const r of refs) {
    const key = `${r.book}_${r.chapter}`;
    const list = chapterGroups.get(key) || [];
    list.push(r);
    chapterGroups.set(key, list);
  }

  const chapterTexts = new Map<string, ChapterVerse[]>();
  const entries = Array.from(chapterGroups.entries());

  // Fetch distinct chapters (capped gracefully so we stay fast)
  await Promise.all(
    entries.slice(0, 18).map(async ([key, list]) => {
      const { book, chapter } = list[0];
      try {
        const offline = await getOfflineChapter(ver, book, chapter);
        if (offline && offline.length > 0) {
          chapterTexts.set(key, offline);
          return;
        }
        if (typeof navigator === 'undefined' || navigator.onLine) {
          const onlineVerses = await fetchChapter(ver, book, chapter);
          chapterTexts.set(key, onlineVerses);
        }
      } catch {
        // skip unavailable verse/chapter gracefully
      }
    })
  );

  const hydrated: BibleSearchResult[] = [];
  for (const r of refs) {
    const chVerses = chapterTexts.get(`${r.book}_${r.chapter}`);
    if (!chVerses) continue;
    const found = chVerses.find((v) => v.verse === r.verse);
    if (!found || !found.text) continue;
    hydrated.push({
      pk: found.pk ?? r.book * 1000000 + r.chapter * 1000 + r.verse,
      translation: ver,
      book: r.book,
      chapter: r.chapter,
      verse: r.verse,
      text: found.text,
      matchType: 'semantic',
      score: r.score,
    });
  }
  return hydrated;
}

// -----------------------------------------------------------------------------
// Fast Multi-Keyword Cross-Translation Fallback (Works at 0 MB, Offline & Online)
// -----------------------------------------------------------------------------

async function searchOfflineKeywordsAcrossVersions(
  expanded: ReturnType<typeof expandBibleSearchQuery>,
  activeVersion: string,
  limit = 24
): Promise<BibleSearchResult[]> {
  const { variants, expandedGroups } = expanded;
  if (expandedGroups.length === 0) return [];

  const ver = activeVersion.toUpperCase();
  const downloadedMeta = getDownloadedVersionsMeta();
  const versionsToCheck: string[] = [];
  if (isVersionDownloaded(ver)) versionsToCheck.push(ver);
  // Check up to 2 other downloaded translations (preferring KJV/BSB/NKJV/NLT) to catch cross-translation wording
  for (const preferred of ['BSB', 'KJV', 'NKJV', 'NLT', 'ESV']) {
    if (versionsToCheck.length >= 3) break;
    if (preferred !== ver && downloadedMeta[preferred]) {
      versionsToCheck.push(preferred);
    }
  }
  for (const id of Object.keys(downloadedMeta)) {
    if (versionsToCheck.length >= 3) break;
    if (!versionsToCheck.includes(id)) versionsToCheck.push(id);
  }
  if (versionsToCheck.length === 0) return [];

  const candidateMap = new Map<string, { hit: SemanticVerseHit; exactText?: string; fromOtherVer?: boolean }>();

  for (const vId of versionsToCheck) {
    const isPrimary = vId === ver;
    try {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('scribepad_offline_bibles_v1', 1);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const chapters = await new Promise<Record<string, { pk?: number; verse: number; text: string }[]> | undefined>(
        (resolve, reject) => {
          if (!db.objectStoreNames.contains('translations')) {
            resolve(undefined);
            return;
          }
          const tx = db.transaction('translations', 'readonly');
          const req = tx.objectStore('translations').get(vId);
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        }
      );
      if (!chapters) continue;

      const lowerVariants = variants.map((x) => x.toLowerCase());
      for (const [key, verses] of Object.entries(chapters)) {
        const [bookStr, chStr] = key.split('_');
        const book = parseInt(bookStr, 10);
        const chapter = parseInt(chStr, 10);
        for (const v of verses) {
          const low = v.text.toLowerCase();
          let score = 0;

          if (lowerVariants.some((vr) => vr.length >= 4 && low.includes(vr))) {
            score = 1.0;
          } else {
            let groupHits = 0;
            for (const grp of expandedGroups) {
              if (grp.some((term) => low.includes(term))) {
                groupHits++;
              }
            }
            const minRequired = expandedGroups.length <= 2 ? expandedGroups.length : Math.ceil(expandedGroups.length * 0.65);
            if (groupHits >= minRequired) {
              score = 0.45 + 0.45 * (groupHits / expandedGroups.length);
            }
          }

          if (score > 0) {
            const refKey = `${book}_${chapter}_${v.verse}`;
            const prev = candidateMap.get(refKey);
            if (!prev || score > prev.hit.score) {
              candidateMap.set(refKey, {
                hit: { book, chapter, verse: v.verse, score },
                exactText: isPrimary ? v.text : prev?.exactText,
                fromOtherVer: !isPrimary,
              });
            }
          }
        }
      }
    } catch {
      // ignore IndexedDB errors
    }
  }

  const ranked = Array.from(candidateMap.values())
    .sort((a, b) => b.hit.score - a.hit.score)
    .slice(0, limit);

  if (ranked.length === 0) return [];

  // Re-hydrate any verse matched in another translation into `activeVersion`!
  const needsHydration = ranked.filter((x) => !x.exactText).map((x) => x.hit);
  const hydratedMap = new Map<string, BibleSearchResult>();
  if (needsHydration.length > 0) {
    const hydrated = await hydrateVersesInTranslation(needsHydration, ver);
    for (const h of hydrated) {
      hydratedMap.set(`${h.book}_${h.chapter}_${h.verse}`, h);
    }
  }

  const out: BibleSearchResult[] = [];
  for (const item of ranked) {
    const k = `${item.hit.book}_${item.hit.chapter}_${item.hit.verse}`;
    if (item.exactText) {
      out.push({
        pk: item.hit.book * 1000000 + item.hit.chapter * 1000 + item.hit.verse,
        translation: ver,
        book: item.hit.book,
        chapter: item.hit.chapter,
        verse: item.hit.verse,
        text: item.exactText,
        matchType: item.hit.score >= 0.99 ? 'exact' : 'cross-translation',
        score: item.hit.score,
      });
    } else {
      const h = hydratedMap.get(k);
      if (h) {
        out.push({
          ...h,
          matchType: 'cross-translation',
          score: item.hit.score,
        });
      }
    }
  }
  return out;
}

/**
 * Combined Hybrid Bible Search:
 * Merges exact literal hits + cross-translation synonym/keyword hits +
 * (when downloaded) Snowflake Arctic Embed XS neural semantic search across 31,102 verses.
 */
export async function searchBibleSmart(
  query: string,
  activeVersion: string,
  literalHits: BibleSearchResult[]
): Promise<{
  results: BibleSearchResult[];
  usedSemanticModel: boolean;
}> {
  const expanded = expandBibleSearchQuery(query);
  const ver = activeVersion.toUpperCase();

  const seen = new Set<string>();
  const merged: BibleSearchResult[] = [];
  const pushUnique = (item: BibleSearchResult, fallbackType: BibleSearchResult['matchType']) => {
    const key = `${item.book}_${item.chapter}_${item.verse}`;
    if (seen.has(key)) return;
    seen.add(key);
    merged.push({
      ...item,
      matchType: item.matchType || fallbackType,
    });
  };

  for (const hit of literalHits) {
    pushUnique(hit, 'exact');
  }

  let usedSemanticModel = false;
  const semanticReady = await isSemanticSearchReady();

  // 1. Run neural semantic search if model + 31,102-verse index are downloaded
  if (semanticReady && expanded.cleaned.length >= 3) {
    try {
      const semanticHits = await querySemanticBibleIndex(expanded.cleaned, 18, 0.34);
      const hydrated = await hydrateVersesInTranslation(semanticHits, ver);
      for (const h of hydrated) {
        pushUnique(h, 'semantic');
      }
      usedSemanticModel = hydrated.length > 0;
    } catch {
      // Fall back gracefully to Layer 1 cross-translation search
    }
  }

  // 2. Always enrich with offline multi-keyword / cross-translation synonym hits if merged has room
  if (merged.length < 18) {
    try {
      const kwHits = await searchOfflineKeywordsAcrossVersions(expanded, ver, 20);
      for (const h of kwHits) {
        pushUnique(h, 'cross-translation');
      }
    } catch {
      // ignore
    }
  }

  return {
    results: merged.slice(0, 40),
    usedSemanticModel,
  };
}

// -----------------------------------------------------------------------------
// Smart Semantic + Synonym Search for User Sermon Notes
// -----------------------------------------------------------------------------

const noteVectorCache = new Map<string, Float32Array>();

function buildNoteSearchText(note: SermonNote): string {
  const anchorsText = note.anchors
    .map((a) => `${a.reference} ${a.textSnapshot || ''} ${a.note || ''}`)
    .join(' ');
  return `${note.title || ''} ${(note.tags || []).join(' ')} ${note.speaker || ''} ${note.series || ''} ${note.body || ''} ${anchorsText}`.trim();
}

export interface SmartNoteMatch {
  note: SermonNote;
  score: number;
  matchKind: 'exact' | 'related';
}

export async function searchNotesSmart(
  notes: SermonNote[],
  rawQuery: string
): Promise<{
  matches: SmartNoteMatch[];
  usedSemanticModel: boolean;
}> {
  const q = rawQuery.trim();
  if (!q) return { matches: [], usedSemanticModel: false };

  const lowQ = q.toLowerCase();
  const expanded = expandBibleSearchQuery(q);
  const semanticReady = await isSemanticSearchReady();

  let qVec: Float32Array | null = null;
  let usedSemanticModel = false;
  if (semanticReady && q.length >= 3) {
    try {
      qVec = await embedText(q, true);
      usedSemanticModel = true;
    } catch {
      qVec = null;
    }
  }

  const scored: SmartNoteMatch[] = [];

  for (const note of notes) {
    const titleLow = (note.title || '').toLowerCase();
    const bodyLow = (note.body || '').toLowerCase();
    const metaLow = `${note.speaker || ''} ${note.series || ''} ${(note.tags || []).join(' ')}`.toLowerCase();
    const anchorsLow = note.anchors
      .map((a) => `${a.reference} ${a.version} ${a.textSnapshot || ''}`.toLowerCase())
      .join(' ');
    const fullLow = `${titleLow} ${metaLow} ${bodyLow} ${anchorsLow}`;

    let score = 0;
    let matchKind: 'exact' | 'related' = 'related';

    // Exact substring match gets highest priority
    if (titleLow.includes(lowQ) || metaLow.includes(lowQ) || bodyLow.includes(lowQ) || anchorsLow.includes(lowQ)) {
      score = titleLow.includes(lowQ) ? 2.0 : 1.5;
      matchKind = 'exact';
    } else if (expanded.variants.some((v) => fullLow.includes(v.toLowerCase()))) {
      score = 1.2;
      matchKind = 'related';
    } else if (expanded.expandedGroups.length > 0) {
      let groupHits = 0;
      for (const grp of expanded.expandedGroups) {
        if (grp.some((term) => fullLow.includes(term))) {
          groupHits++;
        }
      }
      const ratio = groupHits / expanded.expandedGroups.length;
      if (ratio >= 0.6) {
        score = 0.55 + ratio * 0.4;
      }
    }

    // Neural semantic score when Arctic Embed XS is downloaded
    if (qVec) {
      const cacheKey = `${note.id}:${note.updatedAt}`;
      let nVec = noteVectorCache.get(cacheKey);
      if (!nVec) {
        const text = buildNoteSearchText(note).slice(0, 900);
        if (text) {
          try {
            nVec = await embedText(text, false);
            noteVectorCache.set(cacheKey, nVec);
          } catch {
            // ignore per-note error
          }
        }
      }
      if (nVec) {
        let sim = 0;
        for (let d = 0; d < qVec.length; d++) {
          sim += qVec[d] * nVec[d];
        }
        if (sim >= 0.36 || score > 0) {
          score = Math.max(score, sim * 1.15);
        }
      }
    }

    if (score > 0.35) {
      scored.push({ note, score, matchKind });
    }
  }

  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.08) return b.score - a.score;
    return new Date(b.note.updatedAt).getTime() - new Date(a.note.updatedAt).getTime();
  });

  return { matches: scored, usedSemanticModel };
}

export function getSmartNoteSnippet(note: SermonNote, query: string): string {
  const plain = (note.body || '').replace(/\s+/g, ' ').trim();
  const q = query.trim().toLowerCase();
  if (q && plain) {
    const idx = plain.toLowerCase().indexOf(q);
    if (idx >= 0) {
      const start = Math.max(0, idx - 40);
      const end = Math.min(plain.length, idx + q.length + 88);
      return `${start > 0 ? '…' : ''}${plain.slice(start, end)}${end < plain.length ? '…' : ''}`;
    }
  }
  const tokens = tokenizeSearchTerms(query);
  if (tokens.length > 0 && plain) {
    const low = plain.toLowerCase();
    for (const tok of tokens) {
      const candidates = [tok, ...(WORD_SYNONYMS[tok] || [])];
      for (const c of candidates) {
        const idx = low.indexOf(c);
        if (idx >= 0) {
          const start = Math.max(0, idx - 36);
          const end = Math.min(plain.length, idx + 96);
          return `${start > 0 ? '…' : ''}${plain.slice(start, end)}${end < plain.length ? '…' : ''}`;
        }
      }
    }
  }
  const anchorMatch = note.anchors.find(
    (a) =>
      a.reference.toLowerCase().includes(q) ||
      (a.textSnapshot || '').toLowerCase().includes(q) ||
      tokens.some((tok) => (a.textSnapshot || '').toLowerCase().includes(tok))
  );
  if (anchorMatch) {
    return `${anchorMatch.reference}: ${anchorMatch.textSnapshot || ''}`.trim();
  }
  if (plain) return plain;
  if (note.anchors.length > 0) return `${note.anchors[0].reference}: ${note.anchors[0].textSnapshot}`;
  return 'Tap to open note';
}
