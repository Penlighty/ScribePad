/**
 * Scribera Daily Thoughts Sync Service
 *
 * Synchronizes with Scribera's public Firestore collection (`playground-651b1`)
 * using stale-while-revalidate caching (in-memory + localStorage) and
 * `updateTime` comparison so switching dates never flickers while edits in
 * Scribera still propagate cleanly.
 */

const PROJECT_ID = 'playground-651b1';
const BASE_PATH = `/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const PROXY_BASE = '/api/scribera';
const DIRECT_BASE = 'https://firestore.googleapis.com';
const CACHE_PREFIX = 'scribepad_dt_v2_';
const SCHEMA_CACHE_KEY = 'scribepad_dt_schema_v2';
const LATEST_CACHE_KEY = 'scribepad_dt_latest_v2';

export const SCRIBERA_URL = 'https://www.scribera.space';

export interface DailyThoughtSlide {
  id: string;
  category: string;
  title: string;
  text: string;
  bgGradient: string;
}

export interface DailyThoughtResult {
  date: string;
  isExactDate: boolean;
  updateTime?: string;
  slides: DailyThoughtSlide[];
}

interface ColumnDef {
  id: string;
  category: string;
  bgGradient: string;
}

const DEFAULT_COLUMNS: ColumnDef[] = [
  {
    id: 'verse',
    category: 'VERSE OF THE DAY',
    bgGradient: 'linear-gradient(135deg, #d97706 0%, #ea580c 100%)',
  },
  {
    id: 'reflection',
    category: 'DAILY REFLECTION',
    bgGradient: 'linear-gradient(135deg, #059669 0%, #0d9488 100%)',
  },
  {
    id: 'exposition',
    category: 'EXPOSITION',
    bgGradient: 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)',
  },
  {
    id: 'prayer',
    category: 'PRAYER POINTS',
    bgGradient: 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)',
  },
];

// Fast in-memory cache to avoid redundant parsing/flicker on day switches
const memoryCache = new Map<string, DailyThoughtResult>();
let memorySchema: ColumnDef[] | null = null;
let memorySchemaFetchedAt = 0;

function tailwindGradientToCSS(tw: string | undefined, fallback: string): string {
  if (!tw) return fallback;
  if (tw.includes('amber') || tw.includes('orange')) return 'linear-gradient(135deg, #d97706 0%, #ea580c 100%)';
  if (tw.includes('emerald') || tw.includes('teal')) return 'linear-gradient(135deg, #059669 0%, #0d9488 100%)';
  if (tw.includes('sky') || tw.includes('blue')) return 'linear-gradient(135deg, #0284c7 0%, #2563eb 100%)';
  if (tw.includes('purple') || tw.includes('violet')) return 'linear-gradient(135deg, #7c3aed 0%, #6d28d9 100%)';
  if (tw.includes('rose') || tw.includes('pink')) return 'linear-gradient(135deg, #e11d48 0%, #db2777 100%)';
  return fallback;
}

async function fetchFirestoreJSON(path: string): Promise<any | null> {
  for (const base of [PROXY_BASE, DIRECT_BASE]) {
    try {
      const res = await fetch(`${base}${BASE_PATH}${path}`);
      if (res.status === 404) return null;
      if (res.ok) return await res.json();
    } catch {
      // try next base
    }
  }
  return null;
}

function parseColumns(doc: any): ColumnDef[] {
  const arr = doc?.fields?.columns?.arrayValue?.values;
  if (!Array.isArray(arr) || arr.length === 0) return DEFAULT_COLUMNS;
  return arr
    .map((item: any) => {
      const f = item?.mapValue?.fields;
      if (!f?.id?.stringValue) return null;
      const id = f.id.stringValue;
      const fallback = DEFAULT_COLUMNS.find((c) => c.id === id)?.bgGradient ?? DEFAULT_COLUMNS[0].bgGradient;
      return {
        id,
        category: f.category?.stringValue || id.toUpperCase(),
        bgGradient: tailwindGradientToCSS(f.bgGradient?.stringValue, fallback),
      };
    })
    .filter(Boolean) as ColumnDef[];
}

function parseThoughtDoc(doc: any, columns: ColumnDef[]): DailyThoughtSlide[] {
  const slidesMap = doc?.fields?.slides?.mapValue?.fields;
  if (!slidesMap) return [];
  const result: DailyThoughtSlide[] = [];
  for (const col of columns) {
    const entry = slidesMap[col.id]?.mapValue?.fields;
    const text = entry?.text?.stringValue?.trim();
    if (!text) continue;
    result.push({
      id: col.id,
      category: entry?.category?.stringValue || col.category,
      title: entry?.title?.stringValue || '',
      text,
      bgGradient: col.bgGradient,
    });
  }
  return result;
}

function getDateFromDocName(name: string): string {
  const parts = name.split('/');
  return parts[parts.length - 1] || '';
}

function saveToCache(key: string, value: DailyThoughtResult): void {
  memoryCache.set(key, value);
  try {
    localStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(value));
  } catch {
    // ignore quota errors
  }
}

function readFromCache(key: string): DailyThoughtResult | null {
  if (memoryCache.has(key)) return memoryCache.get(key)!;
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (raw) {
      const parsed = JSON.parse(raw) as DailyThoughtResult;
      if (parsed?.slides?.length > 0) {
        memoryCache.set(key, parsed);
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

/**
 * Synchronously returns the best cached Daily Thought for a date
 * (exact date cache first, else latest cached thought) so UI never flickers.
 */
export function getCachedDailyThought(dateStr: string): DailyThoughtResult | null {
  const exact = readFromCache(dateStr);
  if (exact) return exact;
  try {
    const raw = localStorage.getItem(LATEST_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DailyThoughtResult;
      if (parsed?.slides?.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  return null;
}

function hasChanged(prev: DailyThoughtResult | null, next: DailyThoughtResult | null): boolean {
  if (!prev && !next) return false;
  if (!prev || !next) return true;
  if (prev.date !== next.date) return true;
  if (prev.updateTime && next.updateTime && prev.updateTime === next.updateTime) return false;
  return JSON.stringify(prev.slides) !== JSON.stringify(next.slides);
}

async function getColumnsCached(): Promise<ColumnDef[]> {
  // Reuse schema for 30 minutes to avoid redundant requests on every day tap
  if (memorySchema && Date.now() - memorySchemaFetchedAt < 30 * 60 * 1000) {
    return memorySchema;
  }
  try {
    const raw = localStorage.getItem(SCHEMA_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { columns: ColumnDef[]; ts: number };
      if (parsed?.columns?.length && Date.now() - parsed.ts < 30 * 60 * 1000) {
        memorySchema = parsed.columns;
        memorySchemaFetchedAt = parsed.ts;
        return memorySchema;
      }
    }
  } catch {
    // ignore
  }

  const schemaDoc = await fetchFirestoreJSON('/daily_thoughts_schema/columns');
  const cols = parseColumns(schemaDoc);
  memorySchema = cols;
  memorySchemaFetchedAt = Date.now();
  try {
    localStorage.setItem(SCHEMA_CACHE_KEY, JSON.stringify({ columns: cols, ts: memorySchemaFetchedAt }));
  } catch {
    // ignore
  }
  return cols;
}

/**
 * Checks Firestore for updates for `dateStr`.
 * Returns `{ result, changed }` so callers only re-render when the database actually updated.
 */
export async function syncScriberaDailyThought(
  dateStr: string,
  previous: DailyThoughtResult | null
): Promise<{ result: DailyThoughtResult | null; changed: boolean }> {
  const columns = await getColumnsCached();

  // 1. Try exact requested date
  const dayDoc = await fetchFirestoreJSON(`/daily_thoughts/${dateStr}`);
  if (dayDoc) {
    const slides = parseThoughtDoc(dayDoc, columns);
    if (slides.length > 0) {
      const next: DailyThoughtResult = {
        date: dateStr,
        isExactDate: true,
        updateTime: dayDoc.updateTime,
        slides,
      };
      saveToCache(dateStr, next);
      return { result: next, changed: hasChanged(previous, next) };
    }
  }

  // 2. Fallback: only re-list collection if we don't already have a cached latest thought
  const latestCached = (() => {
    try {
      const raw = localStorage.getItem(LATEST_CACHE_KEY);
      return raw ? (JSON.parse(raw) as DailyThoughtResult) : null;
    } catch {
      return null;
    }
  })();

  const listRes = await fetchFirestoreJSON('/daily_thoughts?pageSize=60');
  const docs: any[] = Array.isArray(listRes?.documents) ? listRes.documents : [];
  if (docs.length > 0) {
    const sorted = docs
      .map((d) => ({ date: getDateFromDocName(d.name || ''), doc: d }))
      .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.date))
      .sort((a, b) => b.date.localeCompare(a.date));

    for (const candidate of sorted) {
      const slides = parseThoughtDoc(candidate.doc, columns);
      if (slides.length > 0) {
        const next: DailyThoughtResult = {
          date: candidate.date,
          isExactDate: candidate.date === dateStr,
          updateTime: candidate.doc.updateTime,
          slides,
        };
        try {
          localStorage.setItem(LATEST_CACHE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        saveToCache(candidate.date, next);
        return { result: next, changed: hasChanged(previous, next) };
      }
    }
  }

  const fallback = readFromCache(dateStr) || latestCached;
  return { result: fallback, changed: hasChanged(previous, fallback) };
}
