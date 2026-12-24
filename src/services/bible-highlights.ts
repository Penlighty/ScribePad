import { HighlightColor } from '@/types';

const HIGHLIGHTS_KEY = 'scribepad_bible_highlights_v1';
const HIGHLIGHTS_FILE = 'ScribePad/highlights.json';

export type BibleHighlightMap = Record<string, HighlightColor>;

export function makeHighlightKey(
  version: string,
  bookId: number,
  chapter: number,
  verse: number
): string {
  return `${version.toUpperCase()}:${bookId}:${chapter}:${verse}`;
}

export function loadBibleHighlights(): BibleHighlightMap {
  try {
    const raw = localStorage.getItem(HIGHLIGHTS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? (parsed as BibleHighlightMap) : {};
  } catch {
    return {};
  }
}

export function saveBibleHighlights(map: BibleHighlightMap): void {
  try {
    localStorage.setItem(HIGHLIGHTS_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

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

let writeTimer: number | null = null;

/**
 * Mirrors standalone Bible verse highlights to Documents/ScribePad/highlights.json
 * on Android so highlights survive updates and reinstalls.
 */
export function persistHighlightsLocally(map: BibleHighlightMap): void {
  if (writeTimer) window.clearTimeout(writeTimer);
  writeTimer = window.setTimeout(async () => {
    const fs = getCapFS();
    if (!fs) return;
    try {
      await fs.writeFile({
        path: HIGHLIGHTS_FILE,
        data: JSON.stringify(
          { app: 'ScribePad', version: 1, updatedAt: new Date().toISOString(), highlights: map },
          null,
          2
        ),
        directory: 'DOCUMENTS',
        encoding: 'utf8',
        recursive: true,
      });
    } catch {
      // Fallback already saved in localStorage
    }
  }, 350);
}

/**
 * Loads standalone Bible verse highlights from Documents/ScribePad/highlights.json on Android.
 */
export async function loadHighlightsFromDevice(): Promise<BibleHighlightMap | null> {
  const fs = getCapFS();
  if (!fs) return null;
  try {
    const file = await fs.readFile({
      path: HIGHLIGHTS_FILE,
      directory: 'DOCUMENTS',
      encoding: 'utf8',
    });
    const parsed = JSON.parse(file?.data || '{}');
    if (parsed?.highlights && typeof parsed.highlights === 'object') {
      return parsed.highlights as BibleHighlightMap;
    }
  } catch {
    // file not yet created
  }
  return null;
}
