import { setKeepScreenOn } from '@/services/wake-lock';
import { BIBLE_BOOKS } from '@/services/bible';

export type AudioSourceMode = 'human' | 'tts';

export interface HumanNarratorOption {
  id: string;
  name: string;
  subtitle: string;
  translationId: string; // ScribePad version ID (e.g. 'BSB', 'KJV', 'AAB')
  helloAoId: string; // HelloAO ID ('BSB', 'eng_kjv', 'AAB')
  readerKey: string; // 'souer' | 'david' | 'hays' | 'gilbert' | 'wordproject' | ...
  hasVerseTimings: boolean;
  timingsId?: string; // HelloAO ID to pull per-verse audioTimings from (e.g. 'AAB' for BSB!)
  sourceKind: 'helloao' | 'openbible-gilbert';
}

export interface DeviceTtsVoice {
  name: string;
  locale: string;
  network?: boolean;
  quality?: number;
}

export interface AudioChapterMeta {
  translationId: string;
  narrators: HumanNarratorOption[];
}

export interface OfflineAudioPackSummaryItem {
  translation: string;
  narrator: string;
  chapters: number;
  books: number;
  totalBytes: number;
}

export interface AudioDownloadProgress {
  jobId: string;
  completedFiles: number;
  totalFiles: number;
  book: string;
  chapter: number;
  downloadedBytes: number;
  progress: number;
}

const PREFS_KEY = 'scribepad_audio_bible_prefs_v1';
const CATALOG_CACHE_KEY = 'scribepad_helloao_catalog_cache_v1';

export interface AudioBiblePrefs {
  narratorByTranslation: Record<string, string>;
  speed: number;
  autoAdvance: boolean;
  ttsVoiceName: string;
  preferDeviceTts: boolean;
}

const DEFAULT_PREFS: AudioBiblePrefs = {
  narratorByTranslation: {
    BSB: 'souer',
    AAB: 'souer',
    KJV: 'wordproject',
  },
  speed: 1.0,
  autoAdvance: true,
  ttsVoiceName: '',
  preferDeviceTts: false,
};

export function loadAudioPrefs(): AudioBiblePrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFS, narratorByTranslation: { ...DEFAULT_PREFS.narratorByTranslation } };
    const parsed = JSON.parse(raw);
    return {
      narratorByTranslation: {
        ...DEFAULT_PREFS.narratorByTranslation,
        ...(parsed?.narratorByTranslation || {}),
      },
      speed: typeof parsed?.speed === 'number' && parsed.speed >= 0.5 && parsed.speed <= 2.0 ? parsed.speed : 1.0,
      autoAdvance: typeof parsed?.autoAdvance === 'boolean' ? parsed.autoAdvance : true,
      ttsVoiceName: typeof parsed?.ttsVoiceName === 'string' ? parsed.ttsVoiceName : '',
      preferDeviceTts: Boolean(parsed?.preferDeviceTts),
    };
  } catch {
    return { ...DEFAULT_PREFS, narratorByTranslation: { ...DEFAULT_PREFS.narratorByTranslation } };
  }
}

export function saveAudioPrefs(next: AudioBiblePrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Curated human narrators verified live across all 1,189 chapters (66 books).
 * Additional HelloAO narrators/translations are merged dynamically when fetched.
 */
const BUILTIN_NARRATORS: Record<string, HumanNarratorOption[]> = {
  BSB: [
    {
      id: 'souer',
      name: 'Bob Souer',
      subtitle: 'Warm classic voice · Verse-synced',
      translationId: 'BSB',
      helloAoId: 'BSB',
      readerKey: 'souer',
      hasVerseTimings: true,
      timingsId: 'AAB',
      sourceKind: 'helloao',
    },
    {
      id: 'david',
      name: 'David Cochran Heath',
      subtitle: 'Expressive narration · Verse-synced',
      translationId: 'BSB',
      helloAoId: 'BSB',
      readerKey: 'david',
      hasVerseTimings: true,
      timingsId: 'AAB',
      sourceKind: 'helloao',
    },
    {
      id: 'hays',
      name: 'Barry Hays',
      subtitle: 'Steady dramatic tone · Verse-synced',
      translationId: 'BSB',
      helloAoId: 'BSB',
      readerKey: 'hays',
      hasVerseTimings: true,
      timingsId: 'AAB',
      sourceKind: 'helloao',
    },
    {
      id: 'gilbert',
      name: 'Martin Gilbert',
      subtitle: 'Crisp studio narration · Smart verse sync',
      translationId: 'BSB',
      helloAoId: 'BSB',
      readerKey: 'gilbert',
      hasVerseTimings: false,
      sourceKind: 'openbible-gilbert',
    },
  ],
  KJV: [
    {
      id: 'wordproject',
      name: 'Wordproject',
      subtitle: 'Classic KJV studio audio · Smart verse sync',
      translationId: 'KJV',
      helloAoId: 'eng_kjv',
      readerKey: 'wordproject',
      hasVerseTimings: false,
      sourceKind: 'helloao',
    },
  ],
};

// Map ScribePad version ID -> HelloAO translation ID
export function mapTranslationToHelloAoId(translationId: string): string | null {
  const upper = translationId.trim().toUpperCase();
  if (upper === 'BSB') return 'BSB';
  if (upper === 'AAB') return 'AAB';
  if (upper === 'KJV') return 'eng_kjv';
  if (upper === 'WEB') return 'ENGWEBP';
  if (upper === 'ASV') return 'eng_asv';

  try {
    const cached = localStorage.getItem(CATALOG_CACHE_KEY);
    if (cached) {
      const list = JSON.parse(cached) as Array<{ id: string; shortName?: string }>;
      const match = list.find(
        (t) =>
          t.id.toUpperCase() === upper ||
          (t.shortName && t.shortName.toUpperCase() === upper)
      );
      if (match) return match.id;
    }
  } catch {
    // ignore
  }
  return null;
}

export function getBuiltinHumanNarrators(translationId: string): HumanNarratorOption[] {
  const upper = translationId.trim().toUpperCase();
  if (upper === 'AAB') {
    return BUILTIN_NARRATORS.BSB.filter((n) => n.sourceKind === 'helloao').map((n) => ({
      ...n,
      translationId: 'AAB',
      helloAoId: 'AAB',
      timingsId: 'AAB',
    }));
  }
  return BUILTIN_NARRATORS[upper] || [];
}

export function hasHumanAudioTranslation(translationId: string): boolean {
  return getBuiltinHumanNarrators(translationId).length > 0;
}

export const HUMAN_AUDIO_TRANSLATION_SUMMARIES = [
  { id: 'BSB', label: 'BSB', title: 'Berean Standard Bible (4 narrators + verse sync)' },
  { id: 'KJV', label: 'KJV', title: 'King James Version (Wordproject narration)' },
];

/**
 * Formats ScribePad's 3-letter OSIS book abbr into OpenBible Gilbert title case:
 *   'GEN' -> 'Gen', '1SA' -> '1Sa', '1JN' -> '1Jn', 'EZK' -> 'Ezk', 'JHN' -> 'Jhn'
 */
export function formatGilbertBookAbbr(abbr: string): string {
  const clean = abbr.trim().toUpperCase();
  return clean.replace(/([A-Z])([A-Z]*)/, (_, first: string, rest: string) => first + rest.toLowerCase());
}

export function buildGilbertMp3Url(bookId: number, bookAbbr: string, chapter: number): string {
  const numStr = String(bookId).padStart(2, '0');
  const abbrTitle = formatGilbertBookAbbr(bookAbbr);
  const chStr = String(chapter).padStart(3, '0');
  return `https://www.openbible.com/audio/gilbert/BSB_${numStr}_${abbrTitle}_${chStr}_G.mp3`;
}

export function buildHelloAoAudioUrl(helloAoId: string, readerKey: string, bookAbbr: string, chapter: number): string {
  const cleanBook = bookAbbr.trim().toUpperCase();
  const baseHelloAo = helloAoId === 'AAB' ? 'BSB' : helloAoId;
  return `https://audio.bible.helloao.org/api/${baseHelloAo}/${cleanBook}/${chapter}/audio/${readerKey}.mp3`;
}

export function buildHelloAoTimingsUrl(timingsId: string, readerKey: string, bookAbbr: string, chapter: number): string {
  const cleanBook = bookAbbr.trim().toUpperCase();
  return `https://bible.helloao.org/api/${timingsId}/${cleanBook}/${chapter}.${readerKey}.audioTimings.json`;
}

export function resolveNarratorChapterUrls(
  narrator: HumanNarratorOption,
  bookId: number,
  bookAbbr: string,
  chapter: number
): { mp3Url: string; timingUrl: string } {
  if (narrator.sourceKind === 'openbible-gilbert') {
    return {
      mp3Url: buildGilbertMp3Url(bookId, bookAbbr, chapter),
      timingUrl: '',
    };
  }
  const mp3Url = buildHelloAoAudioUrl(narrator.helloAoId, narrator.readerKey, bookAbbr, chapter);
  const timingUrl =
    narrator.hasVerseTimings && narrator.timingsId
      ? buildHelloAoTimingsUrl(narrator.timingsId, narrator.readerKey, bookAbbr, chapter)
      : '';
  return { mp3Url, timingUrl };
}

const KNOWN_READER_LABELS: Record<string, { name: string; subtitle: string }> = {
  souer: { name: 'Bob Souer', subtitle: 'Warm classic voice · Verse-synced' },
  david: { name: 'David Cochran Heath', subtitle: 'Expressive narration · Verse-synced' },
  hays: { name: 'Barry Hays', subtitle: 'Steady dramatic tone · Verse-synced' },
  gilbert: { name: 'Martin Gilbert', subtitle: 'Crisp studio narration · Full Bible' },
  wordproject: { name: 'Wordproject', subtitle: 'Classic KJV studio audio · Full Bible' },
};

const chapterMetaCache = new Map<string, { links: Record<string, string>; timings: Record<string, string> }>();
const timingsCache = new Map<string, number[]>();

export async function discoverNarratorsForChapter(
  translationId: string,
  bookAbbr: string,
  chapter: number
): Promise<{
  narrators: HumanNarratorOption[];
  directUrls: Record<string, { mp3Url: string; timingUrl: string }>;
}> {
  const builtins = getBuiltinHumanNarrators(translationId);
  const directUrls: Record<string, { mp3Url: string; timingUrl: string }> = {};
  const bookMeta = BIBLE_BOOKS.find((b) => b.abbr.toUpperCase() === bookAbbr.toUpperCase());
  const bookId = bookMeta?.id ?? 1;

  for (const n of builtins) {
    directUrls[n.id] = resolveNarratorChapterUrls(n, bookId, bookAbbr, chapter);
  }

  const helloAoId = mapTranslationToHelloAoId(translationId);
  if (!helloAoId || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return { narrators: builtins, directUrls };
  }

  const cacheKey = `${helloAoId}:${bookAbbr.toUpperCase()}:${chapter}`;
  let meta = chapterMetaCache.get(cacheKey);
  if (!meta) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const res = await fetch(`https://bible.helloao.org/api/${helloAoId}/${bookAbbr.toUpperCase()}/${chapter}.json`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        meta = {
          links: data?.thisChapterAudioLinks || {},
          timings: data?.thisChapterAudioTimings || {},
        };
        chapterMetaCache.set(cacheKey, meta);
      }
    } catch {
      // Offline or transient timeout — builtins remain available cleanly
    }
  }

  const merged = [...builtins];
  if (meta && meta.links) {
    for (const [readerKey, url] of Object.entries(meta.links)) {
      if (typeof url !== 'string' || !url.startsWith('http')) continue;
      const timingPath = meta.timings?.[readerKey] || '';
      const existing = merged.find((m) => m.readerKey === readerKey);
      if (existing) {
        // Prefer exact HelloAO URL if provided
        directUrls[existing.id] = {
          mp3Url: url,
          timingUrl:
            timingPath
              ? `https://bible.helloao.org${timingPath.startsWith('/') ? '' : '/'}${timingPath}`
              : directUrls[existing.id]?.timingUrl || '',
        };
      } else {
        const pretty = KNOWN_READER_LABELS[readerKey] || {
          name: readerKey.charAt(0).toUpperCase() + readerKey.slice(1),
          subtitle: 'HelloAO studio audio',
        };
        const opt: HumanNarratorOption = {
          id: readerKey,
          name: pretty.name,
          subtitle: timingPath ? `${pretty.subtitle} · Verse-synced` : pretty.subtitle,
          translationId: translationId.toUpperCase(),
          helloAoId,
          readerKey,
          hasVerseTimings: Boolean(timingPath),
          timingsId: timingPath ? helloAoId : undefined,
          sourceKind: 'helloao',
        };
        merged.push(opt);
        directUrls[opt.id] = {
          mp3Url: url,
          timingUrl: timingPath
            ? `https://bible.helloao.org${timingPath.startsWith('/') ? '' : '/'}${timingPath}`
            : '',
        };
      }
    }
  }

  return { narrators: merged, directUrls };
}

function countSyllablesInWord(word: string): number {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!clean) return 0;
  if (clean.length <= 3) return 1;
  const trimmed = clean.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '');
  const m = trimmed.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}

/**
 * Estimates per-verse start timestamps (seconds) from chapter verses + actual audio duration.
 * Calibrated against Wordproject KJV chapters (book/chapter spoken intro + trailing fade)
 * using syllable counts, clause punctuation pauses, and inter-verse breath spacing.
 */
export function estimateChapterVerseTimings(
  verses: Array<{ verse: number; text: string }>,
  totalDurationSec: number,
  bookAbbr = '',
  chapter = 1
): number[] {
  if (!Array.isArray(verses) || verses.length === 0) return [];
  if (!Number.isFinite(totalDurationSec) || totalDurationSec <= 0) return [];

  const isChapterOne = chapter === 1;
  const isPsalm = bookAbbr.trim().toUpperCase() === 'PSA';
  const rawIntro = isChapterOne ? 4.6 : isPsalm ? 4.2 : 2.9;
  const rawOutro = 2.6;

  const introSec = totalDurationSec < 12 ? totalDurationSec * 0.1 : rawIntro;
  const outroSec = totalDurationSec < 12 ? totalDurationSec * 0.06 : Math.min(rawOutro, totalDurationSec * 0.12);
  const usable = Math.max(1, totalDurationSec - introSec - outroSec);

  const weights = verses.map((v) => {
    const clean = (v.text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!clean) return 4;
    let syllables = 0;
    for (const w of clean.split(' ')) {
      if (w) syllables += countSyllablesInWord(w);
    }
    const periods = (clean.match(/[.!?]/g) || []).length;
    const semis = (clean.match(/[;:—]/g) || []).length;
    const commas = (clean.match(/,/g) || []).length;
    return Math.max(4, syllables + commas * 1.4 + semis * 2.4 + periods * 3.0 + 2.8);
  });

  const totalWeight = weights.reduce((sum, w) => sum + w, 0) || verses.length;
  let acc = 0;
  return weights.map((w) => {
    const t = Number((introSec + (acc / totalWeight) * usable).toFixed(2));
    acc += w;
    return t;
  });
}

/**
 * Finds the active 1-based verse number from an array of verse start timestamps (in seconds).
 * `versesTiming[i]` is the start timestamp for verse `i + 1`.
 */
export function findActiveVerseAtTime(
  versesTiming: number[],
  currentTimeSec: number,
  syncOffsetSec = 0,
  verseNumbers?: number[]
): number | null {
  if (!Array.isArray(versesTiming) || versesTiming.length === 0) return null;
  if (!Number.isFinite(currentTimeSec) || currentTimeSec < 0) {
    return verseNumbers?.[0] ?? 1;
  }

  // 180ms lead-in tolerance + optional live user calibration offset
  const target = currentTimeSec + 0.18 + syncOffsetSec;
  let lo = 0;
  let hi = versesTiming.length - 1;
  let bestIdx = 0;

  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const t = versesTiming[mid];
    if (t <= target) {
      bestIdx = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  if (verseNumbers && verseNumbers[bestIdx] !== undefined) {
    return verseNumbers[bestIdx];
  }
  return bestIdx + 1;
}

export async function fetchChapterVerseTimings(
  timingUrl: string,
  offlineTimingsJson?: string
): Promise<number[] | null> {
  if (offlineTimingsJson) {
    try {
      const parsed = JSON.parse(offlineTimingsJson);
      if (Array.isArray(parsed?.verses) && parsed.verses.length > 0) {
        return parsed.verses.map(Number).filter((n: number) => Number.isFinite(n));
      }
    } catch {
      // fall through
    }
  }
  if (!timingUrl) return null;
  const cached = timingsCache.get(timingUrl);
  if (cached) return cached;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(timingUrl, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    if (Array.isArray(data?.verses) && data.verses.length > 0) {
      const arr = data.verses.map(Number).filter((n: number) => Number.isFinite(n));
      timingsCache.set(timingUrl, arr);
      return arr;
    }
  } catch {
    // ignore offline timing fetch failure
  }
  return null;
}

// -----------------------------------------------------------------------------
// Native Capacitor Bridge Helpers
// -----------------------------------------------------------------------------

export function getAudioNativeBridge(): any | null {
  try {
    const cap = (window as any)?.Capacitor;
    if (cap?.isNativePlatform?.() && cap?.Plugins?.ScribePadNative) {
      return cap.Plugins.ScribePadNative;
    }
  } catch {
    // Web mode
  }
  return null;
}

export function isNativeAndroidAudio(): boolean {
  return Boolean(getAudioNativeBridge()?.downloadBibleAudioFiles);
}

export async function checkOfflineAudioChapter(
  translation: string,
  narrator: string,
  bookAbbr: string,
  chapter: number
): Promise<{ exists: boolean; path: string; size: number; timingsJson?: string }> {
  const bridge = getAudioNativeBridge();
  if (!bridge?.getBibleAudioChapterPath) {
    return { exists: false, path: '', size: 0 };
  }
  try {
    const res = await bridge.getBibleAudioChapterPath({
      translation: translation.toUpperCase(),
      narrator,
      book: bookAbbr.toUpperCase(),
      chapter,
    });
    return {
      exists: Boolean(res?.exists),
      path: res?.path || '',
      size: Number(res?.size || 0),
      timingsJson: res?.timingsJson,
    };
  } catch {
    return { exists: false, path: '', size: 0 };
  }
}

export async function getOfflineBookChapters(
  translation: string,
  narrator: string,
  bookAbbr: string
): Promise<{ chapters: number[]; totalBytes: number }> {
  const bridge = getAudioNativeBridge();
  if (!bridge?.getBibleAudioBookStatus) {
    return { chapters: [], totalBytes: 0 };
  }
  try {
    const res = await bridge.getBibleAudioBookStatus({
      translation: translation.toUpperCase(),
      narrator,
      book: bookAbbr.toUpperCase(),
    });
    return {
      chapters: Array.isArray(res?.chapters) ? res.chapters.map(Number) : [],
      totalBytes: Number(res?.totalBytes || 0),
    };
  } catch {
    return { chapters: [], totalBytes: 0 };
  }
}

export async function getOfflineAudioPackSummary(): Promise<{
  packs: OfflineAudioPackSummaryItem[];
  totalBytes: number;
}> {
  const bridge = getAudioNativeBridge();
  if (!bridge?.getBibleAudioPackSummary) {
    return { packs: [], totalBytes: 0 };
  }
  try {
    const res = await bridge.getBibleAudioPackSummary();
    return {
      packs: Array.isArray(res?.packs) ? res.packs : [],
      totalBytes: Number(res?.totalBytes || 0),
    };
  } catch {
    return { packs: [], totalBytes: 0 };
  }
}

export async function downloadChapterOffline(
  narrator: HumanNarratorOption,
  bookId: number,
  bookAbbr: string,
  chapter: number,
  onProgress?: (p: AudioDownloadProgress) => void
): Promise<void> {
  const bridge = getAudioNativeBridge();
  if (!bridge?.downloadBibleAudioFiles) {
    throw new Error(
      'Offline MP3 download saves directly to device storage in the ScribePad Android app. Online streaming works right here in your browser.'
    );
  }
  const jobId = `${narrator.translationId}_${narrator.id}_${bookAbbr.toUpperCase()}_${chapter}`;
  const urls = resolveNarratorChapterUrls(narrator, bookId, bookAbbr, chapter);
  let listenerHandle: any = null;

  if (onProgress && bridge.addListener) {
    listenerHandle = await bridge.addListener('audioDownloadProgress', (ev: AudioDownloadProgress) => {
      if (ev?.jobId === jobId) onProgress(ev);
    });
  }

  try {
    await bridge.downloadBibleAudioFiles({
      jobId,
      files: [
        {
          translation: narrator.translationId.toUpperCase(),
          narrator: narrator.id,
          book: bookAbbr.toUpperCase(),
          chapter,
          url: urls.mp3Url,
          timingUrl: urls.timingUrl,
        },
      ],
    });
  } finally {
    await listenerHandle?.remove?.();
  }
}

export async function downloadBookOffline(
  narrator: HumanNarratorOption,
  bookId: number,
  bookAbbr: string,
  totalChapters: number,
  onProgress?: (p: AudioDownloadProgress) => void
): Promise<string> {
  const bridge = getAudioNativeBridge();
  if (!bridge?.downloadBibleAudioFiles) {
    throw new Error(
      'Offline MP3 download saves directly to device storage in the ScribePad Android app. Online streaming works right here in your browser.'
    );
  }
  const jobId = `${narrator.translationId}_${narrator.id}_${bookAbbr.toUpperCase()}_book`;
  const files = Array.from({ length: totalChapters }, (_, idx) => {
    const ch = idx + 1;
    const urls = resolveNarratorChapterUrls(narrator, bookId, bookAbbr, ch);
    return {
      translation: narrator.translationId.toUpperCase(),
      narrator: narrator.id,
      book: bookAbbr.toUpperCase(),
      chapter: ch,
      url: urls.mp3Url,
      timingUrl: urls.timingUrl,
    };
  });

  let listenerHandle: any = null;
  if (onProgress && bridge.addListener) {
    listenerHandle = await bridge.addListener('audioDownloadProgress', (ev: AudioDownloadProgress) => {
      if (ev?.jobId === jobId) onProgress(ev);
    });
  }

  try {
    await bridge.downloadBibleAudioFiles({ jobId, files });
    return jobId;
  } finally {
    await listenerHandle?.remove?.();
  }
}

export async function cancelOfflineAudioDownload(jobId = 'all'): Promise<void> {
  const bridge = getAudioNativeBridge();
  if (bridge?.cancelBibleAudioDownload) {
    await bridge.cancelBibleAudioDownload({ jobId }).catch(() => {});
  }
}

export async function deleteOfflineAudioScope(opts: {
  translation?: string;
  narrator?: string;
  book?: string;
  chapter?: number;
}): Promise<void> {
  const bridge = getAudioNativeBridge();
  if (bridge?.deleteBibleAudio) {
    await bridge.deleteBibleAudio({
      translation: opts.translation?.toUpperCase() || '',
      narrator: opts.narrator || '',
      book: opts.book?.toUpperCase() || '',
      chapter: opts.chapter || 0,
    });
  }
}

// -----------------------------------------------------------------------------
// Clean Text Preparation for Text-to-Speech
// -----------------------------------------------------------------------------

export function cleanVerseTextForSpeech(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/\[[^\]]{1,60}\]/g, '') // remove inline bracketed study footnotes
    .replace(/\s+/g, ' ')
    .trim();
}

export async function listDeviceTtsVoices(): Promise<DeviceTtsVoice[]> {
  const bridge = getAudioNativeBridge();
  if (bridge?.getTtsVoices) {
    try {
      const res = await bridge.getTtsVoices();
      const raw = Array.isArray(res?.voices) ? res.voices : [];
      return raw.map((v: any) => ({
        name: String(v.name || ''),
        locale: String(v.locale || 'en-US'),
        network: Boolean(v.network),
        quality: Number(v.quality || 0),
      }));
    } catch {
      return [];
    }
  }

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    const load = () =>
      window.speechSynthesis
        .getVoices()
        .filter((v) => v.lang.toLowerCase().startsWith('en'))
        .slice(0, 30)
        .map((v) => ({
          name: v.name,
          locale: v.lang,
          network: !v.localService,
        }));
    const immediate = load();
    if (immediate.length > 0) return immediate;
    return await new Promise<DeviceTtsVoice[]>((resolve) => {
      let done = false;
      const timer = setTimeout(() => {
        if (!done) {
          done = true;
          resolve(load());
        }
      }, 450);
      window.speechSynthesis.onvoiceschanged = () => {
        if (!done) {
          done = true;
          clearTimeout(timer);
          resolve(load());
        }
      };
    });
  }
  return [];
}

export function formatAudioTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (mb >= 1000) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

/**
 * Dual-backend Chapter Audio & TTS Session Controller.
 * Cleanly manages HTML5 <audio> (online streaming), Native Android MediaPlayer
 * (offline chapter MP3s), Android native TextToSpeech, and Web SpeechSynthesis.
 */
export type VerseSyncMode = 'exact' | 'estimated' | 'none';

export interface AudioSessionCallbacks {
  manageWakeLock?: boolean;
  onStateChange: (state: {
    playing: boolean;
    loading: boolean;
    currentTime: number;
    duration: number;
    activeVerse: number | null;
    isOfflineFile: boolean;
    sourceMode: AudioSourceMode;
    syncMode: VerseSyncMode;
    syncOffsetSec: number;
    error: string | null;
  }) => void;
  onChapterCompleted: () => void;
}

export class BibleAudioController {
  private callbacks: AudioSessionCallbacks;
  private htmlAudio: HTMLAudioElement | null = null;
  private nativeAudioHandle: any = null;
  private nativeTtsHandle: any = null;
  private playingNativeOffline = false;
  private isPlaying = false;
  private isLoading = false;
  private currentTime = 0;
  private duration = 0;
  private activeVerse: number | null = null;
  private isOfflineFile = false;
  private sourceMode: AudioSourceMode = 'human';
  private syncMode: VerseSyncMode = 'none';
  private syncOffsetSec = 0;
  private error: string | null = null;
  private verseTimings: number[] | null = null;
  private hasExactTimings = false;
  private pendingStartVerse: number | null = null;
  private fallbackVerses: Array<{ verse: number; text: string }> = [];
  private fallbackBookAbbr = '';
  private fallbackChapter = 1;
  private humanSessionToken = 0;

  // TTS sequential state
  private ttsVerses: Array<{ verse: number; text: string }> = [];
  private ttsCursor = 0;
  private ttsSessionToken = 0;
  private ttsRate = 1.0;
  private ttsVoiceName = '';
  private ttsUsingNative = false;

  constructor(callbacks: AudioSessionCallbacks) {
    this.callbacks = callbacks;
  }

  private setWakeLockIfManaged(enabled: boolean) {
    if (this.callbacks.manageWakeLock !== false) {
      void setKeepScreenOn(enabled);
    }
  }

  private emit() {
    this.callbacks.onStateChange({
      playing: this.isPlaying,
      loading: this.isLoading,
      currentTime: this.currentTime,
      duration: this.duration,
      activeVerse: this.activeVerse,
      isOfflineFile: this.isOfflineFile,
      sourceMode: this.sourceMode,
      syncMode: this.syncMode,
      syncOffsetSec: this.syncOffsetSec,
      error: this.error,
    });
  }

  private resolveVerseIndex(verseNum: number): number {
    const nums = this.fallbackVerses.map((v) => v.verse);
    if (nums.length > 0 && this.verseTimings && nums.length === this.verseTimings.length) {
      const idx = nums.indexOf(verseNum);
      if (idx >= 0) return idx;
    }
    return Math.max(0, verseNum - 1);
  }

  private getMappedVerseNumbers(): number[] | undefined {
    if (
      this.verseTimings &&
      this.fallbackVerses.length === this.verseTimings.length &&
      this.fallbackVerses.length > 0
    ) {
      return this.fallbackVerses.map((v) => v.verse);
    }
    return undefined;
  }

  private applyEstimatedTimingsIfNeeded(): number | null {
    if (
      !this.hasExactTimings &&
      (!this.verseTimings || this.verseTimings.length !== this.fallbackVerses.length) &&
      this.duration > 0 &&
      this.fallbackVerses.length > 0
    ) {
      this.verseTimings = estimateChapterVerseTimings(
        this.fallbackVerses,
        this.duration,
        this.fallbackBookAbbr,
        this.fallbackChapter
      );
      this.syncMode = this.verseTimings.length > 0 ? 'estimated' : 'none';
    }

    if (this.verseTimings && this.pendingStartVerse !== null) {
      const idx = Math.max(
        0,
        Math.min(this.verseTimings.length - 1, this.resolveVerseIndex(this.pendingStartVerse))
      );
      const jumpSec = this.verseTimings[idx];
      this.pendingStartVerse = null;
      if (Number.isFinite(jumpSec) && jumpSec > 0) {
        return jumpSec;
      }
    }

    if (this.verseTimings) {
      this.activeVerse = findActiveVerseAtTime(
        this.verseTimings,
        this.currentTime,
        this.syncOffsetSec,
        this.getMappedVerseNumbers()
      );
    }
    return null;
  }

  updateChapterVerses(verses: Array<{ verse: number; text: string }>): void {
    this.fallbackVerses = Array.isArray(verses) ? verses : [];
    if (this.sourceMode === 'human' && !this.hasExactTimings) {
      const jumpSec = this.applyEstimatedTimingsIfNeeded();
      if (jumpSec !== null) {
        void this.seekTo(jumpSec);
        return;
      }
      this.emit();
    }
  }

  setSyncOffset(offsetSec: number): void {
    this.syncOffsetSec = Math.max(-30, Math.min(30, offsetSec));
    if (this.verseTimings) {
      this.activeVerse = findActiveVerseAtTime(
        this.verseTimings,
        this.currentTime,
        this.syncOffsetSec,
        this.getMappedVerseNumbers()
      );
    }
    this.emit();
  }

  private async cleanupHuman() {
    this.humanSessionToken += 1;
    if (this.htmlAudio) {
      try {
        this.htmlAudio.pause();
        this.htmlAudio.removeAttribute('src');
        this.htmlAudio.load();
      } catch {
        // ignore
      }
      this.htmlAudio = null;
    }
    if (this.nativeAudioHandle) {
      await this.nativeAudioHandle.remove?.().catch(() => {});
      this.nativeAudioHandle = null;
    }
    if (this.playingNativeOffline) {
      this.playingNativeOffline = false;
      const bridge = getAudioNativeBridge();
      await bridge?.stopOfflineAudio?.().catch(() => {});
    }
  }

  private async cleanupTts() {
    this.ttsSessionToken += 1;
    if (this.nativeTtsHandle) {
      await this.nativeTtsHandle.remove?.().catch(() => {});
      this.nativeTtsHandle = null;
    }
    if (this.ttsUsingNative) {
      const bridge = getAudioNativeBridge();
      await bridge?.stopTts?.().catch(() => {});
      this.ttsUsingNative = false;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
  }

  async stop(): Promise<void> {
    await Promise.all([this.cleanupHuman(), this.cleanupTts()]);
    this.isPlaying = false;
    this.isLoading = false;
    this.currentTime = 0;
    this.duration = 0;
    this.activeVerse = null;
    this.verseTimings = null;
    this.hasExactTimings = false;
    this.pendingStartVerse = null;
    this.syncMode = 'none';
    this.syncOffsetSec = 0;
    this.error = null;
    this.setWakeLockIfManaged(false);
    this.emit();
  }

  async playHumanChapter(opts: {
    narrator: HumanNarratorOption;
    bookId: number;
    bookAbbr: string;
    chapter: number;
    verses?: Array<{ verse: number; text: string }>;
    speed: number;
    startTimeSec?: number;
    startVerse?: number;
    resolvedUrl?: { mp3Url: string; timingUrl: string };
  }): Promise<void> {
    await this.cleanupTts();
    await this.cleanupHuman();
    const myToken = ++this.humanSessionToken;

    this.sourceMode = 'human';
    this.isLoading = true;
    this.isPlaying = false;
    this.error = null;
    this.currentTime = 0;
    this.duration = 0;
    this.activeVerse = null;
    this.verseTimings = null;
    this.hasExactTimings = false;
    this.syncMode = 'none';
    this.syncOffsetSec = 0;
    this.fallbackVerses = Array.isArray(opts.verses) ? opts.verses : [];
    this.fallbackBookAbbr = opts.bookAbbr;
    this.fallbackChapter = opts.chapter;
    this.pendingStartVerse = opts.startTimeSec ? null : opts.startVerse ?? null;
    this.emit();

    const urls =
      opts.resolvedUrl ||
      resolveNarratorChapterUrls(opts.narrator, opts.bookId, opts.bookAbbr, opts.chapter);

    // Check offline cache first on Android APK
    const offline = await checkOfflineAudioChapter(
      opts.narrator.translationId,
      opts.narrator.id,
      opts.bookAbbr,
      opts.chapter
    );
    if (myToken !== this.humanSessionToken) return;

    // Load synced verse timings when supported (online or cached offline)
    const timings = await fetchChapterVerseTimings(urls.timingUrl, offline.timingsJson);
    if (myToken !== this.humanSessionToken) return;
    if (timings && timings.length > 0) {
      this.verseTimings = timings;
      this.hasExactTimings = true;
      this.syncMode = 'exact';
    }

    let initialTime = opts.startTimeSec ?? 0;
    if (!initialTime && opts.startVerse && timings) {
      const idx = this.resolveVerseIndex(opts.startVerse);
      if (timings[idx] !== undefined) {
        initialTime = timings[idx];
        this.pendingStartVerse = null;
      }
    }

    const syncVerseFromTime = (sec: number) => {
      this.currentTime = sec;
      const pendingJump = this.applyEstimatedTimingsIfNeeded();
      if (pendingJump !== null && pendingJump < (this.duration || Infinity)) {
        if (this.playingNativeOffline) {
          void getAudioNativeBridge()?.seekOfflineAudio?.({ time: pendingJump }).catch(() => {});
        } else if (this.htmlAudio) {
          this.htmlAudio.currentTime = pendingJump;
        }
        this.currentTime = pendingJump;
      }
      if (this.verseTimings) {
        this.activeVerse = findActiveVerseAtTime(
          this.verseTimings,
          this.currentTime,
          this.syncOffsetSec,
          this.getMappedVerseNumbers()
        );
      }
    };

    const bridge = getAudioNativeBridge();
    if (offline.exists && offline.path && bridge?.playOfflineAudioFile) {
      this.isOfflineFile = true;
      this.playingNativeOffline = true;
      this.nativeAudioHandle = await bridge.addListener('nativeAudioEvent', (ev: any) => {
        if (!this.playingNativeOffline) return;
        if (ev?.type === 'play' || ev?.type === 'timeupdate') {
          this.isLoading = false;
          this.isPlaying = Boolean(ev.playing);
          this.duration = Number(ev.duration || 0);
          syncVerseFromTime(Number(ev.currentTime || 0));
          this.emit();
        } else if (ev?.type === 'pause') {
          this.isLoading = false;
          this.isPlaying = false;
          this.currentTime = Number(ev.currentTime || 0);
          this.setWakeLockIfManaged(false);
          this.emit();
        } else if (ev?.type === 'ended') {
          this.isPlaying = false;
          this.isLoading = false;
          this.activeVerse = null;
          this.setWakeLockIfManaged(false);
          this.emit();
          this.callbacks.onChapterCompleted();
        } else if (ev?.type === 'error') {
          this.isPlaying = false;
          this.isLoading = false;
          this.error = ev.error || 'Offline audio playback error.';
          this.setWakeLockIfManaged(false);
          this.emit();
        }
      });

      try {
        await bridge.playOfflineAudioFile({
          path: offline.path,
          startTime: initialTime,
          speed: opts.speed,
        });
        this.setWakeLockIfManaged(true);
      } catch (e: any) {
        this.isLoading = false;
        this.error = e?.message || 'Failed to play offline chapter.';
        this.setWakeLockIfManaged(false);
        this.emit();
      }
      return;
    }

    // Stream directly via HTML5 Audio (works on both Android APK and Web browsers!)
    this.isOfflineFile = false;
    const audio = new Audio();
    audio.preload = 'auto';
    audio.src = urls.mp3Url;
    audio.playbackRate = opts.speed;
    this.htmlAudio = audio;

    audio.onloadedmetadata = () => {
      if (this.htmlAudio !== audio) return;
      this.duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      const pendingJump = this.applyEstimatedTimingsIfNeeded();
      const targetStart = initialTime > 0 ? initialTime : pendingJump ?? 0;
      if (targetStart > 0 && targetStart < (audio.duration || Infinity)) {
        audio.currentTime = targetStart;
        this.currentTime = targetStart;
        syncVerseFromTime(targetStart);
      }
      this.emit();
    };

    audio.ontimeupdate = () => {
      if (this.htmlAudio !== audio) return;
      if (Number.isFinite(audio.duration)) this.duration = audio.duration;
      syncVerseFromTime(audio.currentTime || 0);
      this.emit();
    };

    audio.onplaying = () => {
      if (this.htmlAudio !== audio) return;
      this.isLoading = false;
      this.isPlaying = true;
      if (Number.isFinite(audio.duration)) this.duration = audio.duration;
      syncVerseFromTime(audio.currentTime || 0);
      this.setWakeLockIfManaged(true);
      this.emit();
    };

    audio.onpause = () => {
      if (this.htmlAudio !== audio) return;
      // Don't mark paused if ended fired naturally
      if (!audio.ended) {
        this.isPlaying = false;
        this.setWakeLockIfManaged(false);
        this.emit();
      }
    };

    audio.onended = () => {
      if (this.htmlAudio !== audio) return;
      this.isPlaying = false;
      this.isLoading = false;
      this.activeVerse = null;
      this.setWakeLockIfManaged(false);
      this.emit();
      this.callbacks.onChapterCompleted();
    };

    audio.onerror = () => {
      if (this.htmlAudio !== audio) return;
      this.isPlaying = false;
      this.isLoading = false;
      this.error =
        typeof navigator !== 'undefined' && !navigator.onLine
          ? 'You are offline and this chapter has not been saved yet.'
          : 'Could not stream this chapter audio. Check your connection and retry.';
      this.setWakeLockIfManaged(false);
      this.emit();
    };

    try {
      await audio.play();
    } catch (e: any) {
      if (this.htmlAudio === audio) {
        this.isLoading = false;
        this.isPlaying = false;
        this.error = e?.name === 'NotAllowedError'
          ? 'Tap Play again to start audio playback.'
          : e?.message || 'Unable to start audio stream.';
        this.setWakeLockIfManaged(false);
        this.emit();
      }
    }
  }

  async playTtsChapter(opts: {
    verses: Array<{ verse: number; text: string }>;
    startVerse?: number;
    rate: number;
    voiceName: string;
  }): Promise<void> {
    await this.cleanupHuman();
    await this.cleanupTts();

    this.sourceMode = 'tts';
    this.isOfflineFile = true;
    this.verseTimings = null;
    this.hasExactTimings = false;
    this.syncMode = 'exact';
    this.error = null;
    this.ttsRate = opts.rate;
    this.ttsVoiceName = opts.voiceName;
    this.ttsVerses = opts.verses
      .map((v) => ({ verse: v.verse, text: cleanVerseTextForSpeech(v.text) }))
      .filter((v) => v.text.length > 0);

    if (this.ttsVerses.length === 0) {
      this.error = 'No readable verses loaded.';
      this.emit();
      return;
    }

    const startIdx = opts.startVerse
      ? Math.max(0, this.ttsVerses.findIndex((v) => v.verse >= (opts.startVerse || 1)))
      : 0;
    this.ttsCursor = startIdx;
    this.duration = this.ttsVerses.length;
    this.currentTime = startIdx;

    const token = ++this.ttsSessionToken;
    const bridge = getAudioNativeBridge();

    if (bridge?.speakText) {
      this.ttsUsingNative = true;
      this.isLoading = true;
      this.isPlaying = true;
      this.setWakeLockIfManaged(true);
      this.emit();

      const enqueueAt = async (idx: number, queueMode: 'flush' | 'add') => {
        if (token !== this.ttsSessionToken || idx >= this.ttsVerses.length) return;
        const v = this.ttsVerses[idx];
        const utteranceId = `t${token}_i${idx}_v${v.verse}`;
        await bridge.speakText({
          text: v.text,
          utteranceId,
          queueMode,
          rate: this.ttsRate,
          pitch: 1.0,
          voiceName: this.ttsVoiceName,
        });
      };

      this.nativeTtsHandle = await bridge.addListener('ttsEvent', async (ev: any) => {
        if (token !== this.ttsSessionToken) return;
        const uid = String(ev?.utteranceId || '');
        const match = uid.match(/^t(\d+)_i(\d+)_v(\d+)$/);
        if (!match || Number(match[1]) !== token) return;
        const idx = Number(match[2]);
        const verseNum = Number(match[3]);

        if (ev.type === 'start') {
          this.isLoading = false;
          this.isPlaying = true;
          this.ttsCursor = idx;
          this.currentTime = idx + 1;
          this.activeVerse = verseNum;
          this.emit();
          // Pre-queue the next verse (gapless) while allowing instant rate change on pause/resume
          if (idx + 1 < this.ttsVerses.length) {
            enqueueAt(idx + 1, 'add').catch(() => {});
          }
        } else if (ev.type === 'done') {
          if (idx >= this.ttsVerses.length - 1) {
            this.isPlaying = false;
            this.isLoading = false;
            this.activeVerse = null;
            this.setWakeLockIfManaged(false);
            this.emit();
            this.callbacks.onChapterCompleted();
          }
        } else if (ev.type === 'error') {
          this.isPlaying = false;
          this.isLoading = false;
          this.error = 'Device Text-to-Speech failed. Check TTS voices in Android settings.';
          this.setWakeLockIfManaged(false);
          this.emit();
        }
      });

      try {
        await enqueueAt(startIdx, 'flush');
      } catch (e: any) {
        if (token === this.ttsSessionToken) {
          this.isLoading = false;
          this.isPlaying = false;
          this.error = e?.message || 'Unable to start Android Text-to-Speech.';
          this.setWakeLockIfManaged(false);
          this.emit();
        }
      }
      return;
    }

    // Web browser fallback: window.speechSynthesis verse-by-verse
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      this.error = 'Device Text-to-Speech is not supported in this browser.';
      this.emit();
      return;
    }

    this.ttsUsingNative = false;
    this.isLoading = false;
    this.isPlaying = true;
    this.setWakeLockIfManaged(true);

    const voices = window.speechSynthesis.getVoices();
    const chosenVoice = this.ttsVoiceName
      ? voices.find((v) => v.name === this.ttsVoiceName) || null
      : voices.find((v) => v.lang.toLowerCase().startsWith('en')) || null;

    const speakWebIndex = (idx: number) => {
      if (token !== this.ttsSessionToken) return;
      if (idx >= this.ttsVerses.length) {
        this.isPlaying = false;
        this.activeVerse = null;
        this.setWakeLockIfManaged(false);
        this.emit();
        this.callbacks.onChapterCompleted();
        return;
      }

      const item = this.ttsVerses[idx];
      this.ttsCursor = idx;
      this.currentTime = idx + 1;
      this.activeVerse = item.verse;
      this.emit();

      const utt = new SpeechSynthesisUtterance(item.text);
      utt.rate = this.ttsRate;
      if (chosenVoice) utt.voice = chosenVoice;
      utt.onend = () => {
        if (token !== this.ttsSessionToken) return;
        speakWebIndex(idx + 1);
      };
      utt.onerror = (err) => {
        if (token !== this.ttsSessionToken) return;
        if (err.error === 'interrupted' || err.error === 'canceled') return;
        this.isPlaying = false;
        this.error = 'Browser speech synthesis stopped unexpectedly.';
        this.setWakeLockIfManaged(false);
        this.emit();
      };
      window.speechSynthesis.speak(utt);
    };

    speakWebIndex(startIdx);
  }

  async pause(): Promise<void> {
    if (this.sourceMode === 'tts') {
      await this.cleanupTts();
      this.isPlaying = false;
      this.isLoading = false;
      this.setWakeLockIfManaged(false);
      this.emit();
      return;
    }

    if (this.playingNativeOffline) {
      await getAudioNativeBridge()?.pauseOfflineAudio?.().catch(() => {});
      this.isPlaying = false;
      this.setWakeLockIfManaged(false);
      this.emit();
    } else if (this.htmlAudio) {
      this.htmlAudio.pause();
      this.isPlaying = false;
      this.setWakeLockIfManaged(false);
      this.emit();
    }
  }

  async resume(): Promise<void> {
    if (this.sourceMode === 'tts') {
      if (this.ttsVerses.length > 0) {
        const resumeVerse = this.ttsVerses[this.ttsCursor]?.verse ?? this.ttsVerses[0].verse;
        await this.playTtsChapter({
          verses: this.ttsVerses,
          startVerse: resumeVerse,
          rate: this.ttsRate,
          voiceName: this.ttsVoiceName,
        });
      }
      return;
    }

    if (this.playingNativeOffline) {
      await getAudioNativeBridge()?.resumeOfflineAudio?.().catch(() => {});
      this.isPlaying = true;
      this.setWakeLockIfManaged(true);
      this.emit();
    } else if (this.htmlAudio) {
      try {
        await this.htmlAudio.play();
      } catch (e: any) {
        this.error = e?.message || 'Unable to resume playback.';
        this.emit();
      }
    }
  }

  async seekTo(targetSecOrVerseIdx: number): Promise<void> {
    if (this.sourceMode === 'tts') {
      const idx = Math.max(0, Math.min(this.ttsVerses.length - 1, Math.round(targetSecOrVerseIdx) - 1));
      const verseNum = this.ttsVerses[idx]?.verse ?? 1;
      if (this.isPlaying) {
        await this.playTtsChapter({
          verses: this.ttsVerses,
          startVerse: verseNum,
          rate: this.ttsRate,
          voiceName: this.ttsVoiceName,
        });
      } else {
        this.ttsCursor = idx;
        this.currentTime = idx + 1;
        this.activeVerse = verseNum;
        this.emit();
      }
      return;
    }

    const clamped = Math.max(0, Math.min(this.duration || targetSecOrVerseIdx, targetSecOrVerseIdx));
    if (this.playingNativeOffline) {
      await getAudioNativeBridge()?.seekOfflineAudio?.({ time: clamped }).catch(() => {});
    } else if (this.htmlAudio) {
      this.htmlAudio.currentTime = clamped;
    }
    this.currentTime = clamped;
    if (this.verseTimings) {
      this.activeVerse = findActiveVerseAtTime(
        this.verseTimings,
        clamped,
        this.syncOffsetSec,
        this.getMappedVerseNumbers()
      );
    }
    this.emit();
  }

  async jumpToVerse(verseNum: number): Promise<boolean> {
    if (this.sourceMode === 'tts') {
      const idx = this.ttsVerses.findIndex((v) => v.verse === verseNum);
      if (idx >= 0) {
        await this.seekTo(idx + 1);
        return true;
      }
      return false;
    }
    if (this.verseTimings) {
      const idx = this.resolveVerseIndex(verseNum);
      if (this.verseTimings[idx] !== undefined) {
        await this.seekTo(this.verseTimings[idx]);
        return true;
      }
    }
    return false;
  }

  async setSpeed(speed: number): Promise<void> {
    const cleanSpeed = Math.max(0.5, Math.min(2.0, speed));
    if (this.sourceMode === 'tts') {
      this.ttsRate = cleanSpeed;
      if (this.isPlaying && this.ttsVerses.length > 0) {
        const currentV = this.ttsVerses[this.ttsCursor]?.verse ?? this.ttsVerses[0].verse;
        await this.playTtsChapter({
          verses: this.ttsVerses,
          startVerse: currentV,
          rate: cleanSpeed,
          voiceName: this.ttsVoiceName,
        });
      }
      return;
    }

    if (this.playingNativeOffline) {
      await getAudioNativeBridge()?.setOfflineAudioSpeed?.({ speed: cleanSpeed }).catch(() => {});
    } else if (this.htmlAudio) {
      this.htmlAudio.playbackRate = cleanSpeed;
    }
  }
}
