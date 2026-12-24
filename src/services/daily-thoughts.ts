/**
 * Scribera Daily Thoughts Sync Service
 *
 * Synchronizes directly with Scribera's public Firestore collection
 * (`playground-651b1`: daily_thoughts/{YYYY-MM-DD} & daily_thoughts_schema/columns)
 * using the lightweight REST API — zero Firebase SDK bundle bloat.
 * Uses same-origin `/api/scribera` proxy first (for Preview), falling back
 * to direct `https://firestore.googleapis.com` for production web/Android builds.
 */

const PROJECT_ID = 'playground-651b1';
const BASE_PATH = `/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const PROXY_BASE = '/api/scribera';
const DIRECT_BASE = 'https://firestore.googleapis.com';
const CACHE_PREFIX = 'scribepad_daily_thought_v1_';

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

/**
 * Fetches Daily Thoughts for the target date from Scribera's Firestore.
 * Falls back gracefully to the latest available Daily Thought on Scribera if
 * today's entry hasn't been posted yet.
 */
export async function fetchScriberaDailyThought(dateStr: string): Promise<DailyThoughtResult | null> {
  const cacheKey = `${CACHE_PREFIX}${dateStr}`;

  const schemaDoc = await fetchFirestoreJSON('/daily_thoughts_schema/columns');
  const columns = parseColumns(schemaDoc);

  // 1. Try exact requested date
  const dayDoc = await fetchFirestoreJSON(`/daily_thoughts/${dateStr}`);
  if (dayDoc) {
    const slides = parseThoughtDoc(dayDoc, columns);
    if (slides.length > 0) {
      const result: DailyThoughtResult = { date: dateStr, isExactDate: true, slides };
      try {
        localStorage.setItem(cacheKey, JSON.stringify(result));
      } catch {
        // ignore
      }
      return result;
    }
  }

  // 2. Fallback: fetch the latest available thought from Scribera collection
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
        const result: DailyThoughtResult = {
          date: candidate.date,
          isExactDate: candidate.date === dateStr,
          slides,
        };
        try {
          localStorage.setItem(cacheKey, JSON.stringify(result));
        } catch {
          // ignore
        }
        return result;
      }
    }
  }

  // 3. Offline cache fallback
  try {
    const cached = localStorage.getItem(cacheKey);
    if (cached) return JSON.parse(cached) as DailyThoughtResult;
  } catch {
    // ignore
  }

  return null;
}
