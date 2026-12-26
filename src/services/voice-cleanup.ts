/**
 * On-Device Voice Draft Enhancement & Organization Service
 *
 * Lightly cleans up speech-to-text transcripts before inserting into a Note:
 * 1. Deterministic Bible-aware normalizer (0 MB, instant):
 *    - Converts spoken Bible citations ("james chapter two verse twenty six" -> "James 2:26")
 *    - Fixes capitalization of proper/sacred terms & Bible books
 *    - Removes verbal stutters ("um", "uh", accidental repeated words)
 *    - Detects oral list/point cues ("number one", "firstly", "secondly", etc.) into "- " points
 * 2. Optional CoEdIT Small (vikasghodke/quietchip-grammar-coedit-small-onnx, q8, ~93 MB):
 *    - Runs per segmented thought/bullet via Transformers.js WASM in ~0.8–1.2s per bullet
 *    - Polishes grammar, missing articles, contractions, and punctuation with a diff guard
 *      so original thoughts and Bible references are never dropped or hallucinated.
 */

import { BIBLE_BOOKS } from './bible';
import {
  VOICE_EDIT_MODEL_REPO,
  getAiPackStatus,
  loadTransformersRuntime,
} from './ai-runtime';

export interface VoiceEnhanceResult {
  text: string;
  modeUsed: 'ai' | 'smart-rules';
  bulletCount: number;
  durationMs: number;
}

const NUMBER_WORDS_ONES: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
  first: 1, second: 2, third: 3,
};

const NUMBER_WORDS_TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function parseSpokenNumberTokenList(words: string[]): number | null {
  if (words.length === 0) return null;
  if (words.length === 1 && /^\d{1,3}$/.test(words[0])) {
    return parseInt(words[0], 10);
  }
  let total = 0;
  let current = 0;
  let matchedAny = false;
  for (const raw of words) {
    const w = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!w || w === 'and') continue;
    if (/^\d{1,3}$/.test(w)) {
      current += parseInt(w, 10);
      matchedAny = true;
    } else if (NUMBER_WORDS_ONES[w] !== undefined) {
      current += NUMBER_WORDS_ONES[w];
      matchedAny = true;
    } else if (NUMBER_WORDS_TENS[w] !== undefined) {
      current += NUMBER_WORDS_TENS[w];
      matchedAny = true;
    } else if (w === 'hundred') {
      current = (current || 1) * 100;
      matchedAny = true;
    } else {
      return null;
    }
  }
  total += current;
  return matchedAny && total > 0 && total <= 200 ? total : null;
}

const BOOK_NAME_PATTERNS: Array<{ pattern: string; canonical: string }> = [
  ...BIBLE_BOOKS.map((b) => ({
    pattern: b.name.toLowerCase(),
    canonical: b.name,
  })),
  { pattern: 'psalm', canonical: 'Psalms' },
  { pattern: 'palms', canonical: 'Psalms' },
  { pattern: 'revelations', canonical: 'Revelation' },
  { pattern: 'phillipians', canonical: 'Philippians' },
  { pattern: 'colosians', canonical: 'Colossians' },
  { pattern: 'galations', canonical: 'Galatians' },
  { pattern: 'ephesian', canonical: 'Ephesians' },
  { pattern: 'song of songs', canonical: 'Song of Solomon' },
  { pattern: 'first samuel', canonical: '1 Samuel' },
  { pattern: 'second samuel', canonical: '2 Samuel' },
  { pattern: 'first kings', canonical: '1 Kings' },
  { pattern: 'second kings', canonical: '2 Kings' },
  { pattern: 'first chronicles', canonical: '1 Chronicles' },
  { pattern: 'second chronicles', canonical: '2 Chronicles' },
  { pattern: 'first corinthians', canonical: '1 Corinthians' },
  { pattern: 'second corinthians', canonical: '2 Corinthians' },
  { pattern: 'first thessalonians', canonical: '1 Thessalonians' },
  { pattern: 'second thessalonians', canonical: '2 Thessalonians' },
  { pattern: 'first timothy', canonical: '1 Timothy' },
  { pattern: 'second timothy', canonical: '2 Timothy' },
  { pattern: 'first peter', canonical: '1 Peter' },
  { pattern: 'second peter', canonical: '2 Peter' },
  { pattern: 'first john', canonical: '1 John' },
  { pattern: 'second john', canonical: '2 John' },
  { pattern: 'third john', canonical: '3 John' },
].sort((a, b) => b.pattern.length - a.pattern.length);

const NUM_PURE_ALT =
  '(?:\\d{1,3}|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)';

const NUM_GROUP_ALT = `${NUM_PURE_ALT}(?:\\s+(?:and\\s+)?${NUM_PURE_ALT}){0,3}`;

const BOOK_REGEX_ALT = BOOK_NAME_PATTERNS.map((x) =>
  x.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
).join('|');

const SPOKEN_REF_RE = new RegExp(
  `\\b(${BOOK_REGEX_ALT})\\s+(?:chapter\\s+)?(${NUM_GROUP_ALT})(?:\\s+(?:verses?|vs\\.?)\\s+(${NUM_GROUP_ALT})(?:\\s+(?:to|through|and|-)\\s+(${NUM_GROUP_ALT}))?)?\\b`,
  'gi'
);

function findCanonicalBook(rawBook: string): string {
  const norm = rawBook.trim().toLowerCase().replace(/\s+/g, ' ');
  return BOOK_NAME_PATTERNS.find((b) => b.pattern === norm)?.canonical || rawBook.trim();
}

export function normalizeSpokenScriptureRefs(input: string): string {
  // Handle "book chapter X verse Y" cleanly first
  let out = input.replace(SPOKEN_REF_RE, (full, bookRaw, chRaw, vStartRaw, vEndRaw) => {
    const chTokens = String(chRaw).trim().split(/\s+/);
    let chNum = parseSpokenNumberTokenList(chTokens);
    let vStartNum = vStartRaw ? parseSpokenNumberTokenList(String(vStartRaw).trim().split(/\s+/)) : null;
    const vEndNum = vEndRaw ? parseSpokenNumberTokenList(String(vEndRaw).trim().split(/\s+/)) : null;

    // Handle compact spoken ref without "verse" keyword, e.g., "john three sixteen" or "james two twenty six"
    if (!vStartRaw && chTokens.length >= 2) {
      for (let splitAt = 1; splitAt < chTokens.length; splitAt++) {
        const left = parseSpokenNumberTokenList(chTokens.slice(0, splitAt));
        const right = parseSpokenNumberTokenList(chTokens.slice(splitAt));
        if (left && right && left <= 150 && right <= 176) {
          chNum = left;
          vStartNum = right;
          break;
        }
      }
    }

    if (!chNum) return full;
    const canonical = findCanonicalBook(bookRaw);
    if (vStartNum && vEndNum && vEndNum > vStartNum) {
      return `${canonical} ${chNum}:${vStartNum}-${vEndNum}`;
    }
    if (vStartNum) {
      return `${canonical} ${chNum}:${vStartNum}`;
    }
    return `${canonical} ${chNum}`;
  });

  // Also fix lowercase existing refs like "james 2:26" -> "James 2:26"
  const refPrefixRe = new RegExp(`\\b(${BOOK_REGEX_ALT})\\s+(\\d{1,3}:\\d{1,3}(?:-\\d{1,3})?)\\b`, 'gi');
  out = out.replace(refPrefixRe, (_m, bk, nums) => `${findCanonicalBook(bk)} ${nums}`);
  return out;
}

function fixCommonTermsAndFillers(input: string): string {
  let out = input
    // Strip oral fillers cleanly
    .replace(/\b(?:um+|uh+|er+|ah+|hmm+)\b[,\s]*/gi, ' ')
    .replace(/^(?:okay|ok|alright|so|well)[,\s]+(?=[a-z0-9])/i, '')
    // Collapse accidental duplicate adjacent words ("the the", "is is")
    .replace(/\b([a-z]{1,10})\s+\1\b/gi, '$1')
    // Common contractions missed by speech engines
    .replace(/\bdont\b/gi, "don't")
    .replace(/\bcant\b/gi, "can't")
    .replace(/\bwont\b/gi, "won't")
    .replace(/\bim\b/gi, "I'm")
    .replace(/\bive\b/gi, "I've")
    .replace(/\bid\b/gi, "I'd")
    .replace(/\bill\b/gi, "I'll")
    .replace(/\bdoesnt\b/gi, "doesn't")
    .replace(/\bdidnt\b/gi, "didn't")
    .replace(/\bisnt\b/gi, "isn't")
    .replace(/\barent\b/gi, "aren't")
    .replace(/\bwasnt\b/gi, "wasn't")
    .replace(/\bwerent\b/gi, "weren't")
    .replace(/\bshouldnt\b/gi, "shouldn't")
    .replace(/\bcouldnt\b/gi, "couldn't")
    .replace(/\bwouldnt\b/gi, "wouldn't")
    .replace(/\bi\b/g, 'I')
    // Reverent & biblical casing
    .replace(/\bgod\b/gi, (m) => (m === m.toUpperCase() ? m : 'God'))
    .replace(/\bjesus christ\b/gi, 'Jesus Christ')
    .replace(/\bjesus\b/gi, 'Jesus')
    .replace(/\bchrist\b/gi, 'Christ')
    .replace(/\bholy spirit\b/gi, 'Holy Spirit')
    .replace(/\bbible\b/gi, 'Bible')
    .replace(/\bscripture\b/gi, 'Scripture')
    .replace(/\bamen\b/gi, 'Amen')
    .replace(/\bhallelujah\b/gi, 'Hallelujah')
    .replace(/\bchristian(s)?\b/gi, (_m, s) => `Christian${s || ''}`)
    .replace(/\s+/g, ' ')
    .trim();

  return out;
}

const SINGLE_POINT_CUE_ALT =
  '(?:(?:and|then)\\s+)?(?:' +
  '(?:also\\s+)?remember\\s+(?:that\\s+)?' +
  '|and\\s+also\\s+' +
  '|(?:next|another|first|second|third|fourth|final)\\s+point\\s*[:,]?\\s*' +
  '|(?:point|number)\\s+(?:one|two|three|four|five|six|seven|1|2|3|4|5|6|7)\\s*[:,]?\\s*' +
  '|(?:firstly|secondly|thirdly|fourthly|lastly|finally)\\s*[:,]?\\s*' +
  '|in\\s+addition\\s*[:,]?\\s*' +
  ')';

const POINT_CUE_RE = new RegExp(
  `(?:^|[\\s,.;:!?]+)(?:${SINGLE_POINT_CUE_ALT})+(?=[a-z0-9“"])`,
  'gi'
);

function splitIntoDraftSegments(cleaned: string): {
  intro: string | null;
  points: string[];
} {
  // Respect existing line breaks first if user already split lines
  const preLines = cleaned
    .split(/\n+/)
    .map((l) => l.replace(/^[\-•*]\s+/, '').trim())
    .filter(Boolean);

  const rawChunks: string[] = [];
  for (const line of preLines) {
    const marked = line.replace(POINT_CUE_RE, '\n||PT||\n');
    for (const part of marked.split('\n||PT||\n')) {
      const trimmed = part.trim();
      if (trimmed) rawChunks.push(trimmed);
    }
  }

  // Also split chunks cleanly by existing sentence delimiters if long (> 18 words & multiple sentences)
  const finalSegments: string[] = [];
  for (const ch of rawChunks) {
    const sentences = ch
      .split(/(?<=[.!?])\s+(?=[A-Z0-9“"])/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (sentences.length > 1) {
      finalSegments.push(...sentences);
    } else {
      finalSegments.push(ch);
    }
  }

  if (finalSegments.length <= 1) {
    // If single very long run-on (> 28 words) split politely on natural conjunction clauses ("also", "because" isn't split; "and remember", "and don't")
    const only = finalSegments[0] || cleaned;
    const conjSplit = only
      .split(/\s+(?=(?:also|then|and remember|and also)\b)/i)
      .map((s) => s.replace(/^(?:also|then|and)\s+/i, '').trim())
      .filter((s) => s.split(/\s+/).length >= 3);
    if (conjSplit.length >= 2) {
      return { intro: null, points: conjSplit };
    }
    return { intro: only, points: [] };
  }

  // When speech starts with framing before bullet markers ("Pastor said today... ||PT|| ... ||PT|| ..."), keep first line as concise lead-in if bullet markers split the rest
  const hasExplicitCues = POINT_CUE_RE.test(cleaned);
  POINT_CUE_RE.lastIndex = 0;
  if (hasExplicitCues && finalSegments.length >= 3 && !/^(?:point|number|firstly|first)/i.test(cleaned)) {
    return { intro: finalSegments[0], points: finalSegments.slice(1) };
  }
  return { intro: null, points: finalSegments };
}

function finalizeSegmentPolish(seg: string): string {
  let s = seg
    .trim()
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/[,;:\s]+\b(?:and|but|then|so)\s*$/i, '')
    .replace(/[,;:\s]+$/, '')
    .trim();
  if (!s) return '';
  s = s.charAt(0).toUpperCase() + s.slice(1);
  if (!/[.!?…]$/.test(s)) {
    // Heuristic question detection
    if (/^(?:what|why|how|who|when|where|did|do|does|is|are|can|could|will|would|have|has)\b/i.test(s) && s.split(/\s+/).length <= 14) {
      s += '?';
    } else {
      s += '.';
    }
  }
  return s;
}

// -----------------------------------------------------------------------------
// CoEdIT Small Neural Grammar & Punctuation Pipeline (~93 MB optional pack)
// -----------------------------------------------------------------------------

let cachedEditorPipeline: any | null = null;
let editorLoadPromise: Promise<any> | null = null;

async function loadVoiceEditorPipeline(): Promise<any> {
  if (cachedEditorPipeline) return cachedEditorPipeline;
  if (editorLoadPromise) return editorLoadPromise;

  editorLoadPromise = (async () => {
    const { pipeline } = await loadTransformersRuntime();
    const pipe = await pipeline('text2text-generation', VOICE_EDIT_MODEL_REPO, {
      dtype: 'q8',
      device: 'wasm',
    });
    cachedEditorPipeline = pipe;
    return pipe;
  })();

  try {
    return await editorLoadPromise;
  } catch (err) {
    editorLoadPromise = null;
    throw err;
  }
}

export async function isVoiceAiReady(): Promise<boolean> {
  try {
    const st = await getAiPackStatus('voice-edit');
    return st.downloaded;
  } catch {
    return false;
  }
}

async function polishSegmentWithAI(pipe: any, rawSeg: string): Promise<string> {
  const inputWords = rawSeg.trim().split(/\s+/).length;
  if (inputWords < 3) return rawSeg;

  // Preserve scripture references across model editing
  const refMatches = rawSeg.match(/\b(?:[123]\s+)?[A-Z][a-z]+(?:\s+of\s+[A-Z][a-z]+)?\s+\d{1,3}:\d{1,3}(?:-\d{1,3})?\b/g) || [];

  const promptSeg = rawSeg.trim();
  const cappedInput = promptSeg.charAt(0).toUpperCase() + promptSeg.slice(1);
  const prompt = `Fix the grammar and punctuation: ${cappedInput}`;
  const out = await pipe(prompt, {
    max_new_tokens: Math.min(96, Math.max(36, inputWords * 2 + 12)),
  });
  const candidate = String(out?.[0]?.generated_text || '').trim();
  if (!candidate) return rawSeg;

  const outWords = candidate.split(/\s+/).length;
  const ratio = outWords / Math.max(1, inputWords);
  // Hallucination / truncation safeguard
  if (ratio < 0.55 || ratio > 1.65) {
    return rawSeg;
  }

  for (const r of refMatches) {
    if (!candidate.includes(r)) {
      return rawSeg;
    }
  }
  return candidate;
}

/**
 * Cleans up and organizes voice-typed draft text.
 * Uses CoEdIT Small (~93 MB) when downloaded, or falls back cleanly to instant
 * deterministic grammar/punctuation/Bible-reference formatting.
 */
export async function enhanceVoiceDraft(
  rawText: string,
  options?: { organizeAsPoints?: boolean; preferAI?: boolean }
): Promise<VoiceEnhanceResult> {
  const t0 = performance.now();
  const original = rawText.trim();
  if (!original) {
    return { text: '', modeUsed: 'smart-rules', bulletCount: 0, durationMs: 0 };
  }

  const normalizedRefs = normalizeSpokenScriptureRefs(original);
  const preCleaned = fixCommonTermsAndFillers(normalizedRefs);
  const { intro, points } = splitIntoDraftSegments(preCleaned);

  const shouldTryAI = options?.preferAI !== false && (await isVoiceAiReady());
  let modeUsed: 'ai' | 'smart-rules' = 'smart-rules';
  let pipe: any = null;

  if (shouldTryAI) {
    try {
      pipe = await loadVoiceEditorPipeline();
    } catch {
      pipe = null;
    }
  }

  const cleanSegment = async (seg: string): Promise<string> => {
    if (pipe) {
      try {
        const aiText = await polishSegmentWithAI(pipe, seg);
        modeUsed = 'ai';
        return finalizeSegmentPolish(aiText);
      } catch {
        // fall through to deterministic polish
      }
    }
    return finalizeSegmentPolish(seg);
  };

  const organizeBullets = options?.organizeAsPoints !== false;

  if (points.length === 0) {
    const single = await cleanSegment(intro || preCleaned);
    return {
      text: single,
      modeUsed,
      bulletCount: 0,
      durationMs: Math.round(performance.now() - t0),
    };
  }

  const polishedPoints: string[] = [];
  for (const pt of points) {
    polishedPoints.push(await cleanSegment(pt));
  }

  let polishedIntro: string | null = null;
  if (intro) {
    polishedIntro = await cleanSegment(intro);
  }

  let combined: string;
  if (organizeBullets) {
    const bulletLines = polishedPoints.map((p) => `- ${p}`).join('\n');
    combined = polishedIntro ? `${polishedIntro}\n${bulletLines}` : bulletLines;
  } else {
    combined = [polishedIntro, ...polishedPoints].filter(Boolean).join(' ');
  }

  return {
    text: combined,
    modeUsed,
    bulletCount: organizeBullets ? polishedPoints.length : 0,
    durationMs: Math.round(performance.now() - t0),
  };
}
