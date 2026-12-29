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
  isKnownBiblicalProperNoun,
  repairBiblicalVocabulary,
} from './bible-voice-lexicon';
import {
  VOICE_EDIT_MODEL_REPO,
  getAiPackStatus,
  loadTransformersRuntime,
} from './ai-runtime';
import {
  enhanceTextWithGemini,
  hasGeminiApiKey,
} from './gemini-voice';

export interface VoiceEnhanceResult {
  text: string;
  modeUsed: 'ai' | 'smart-rules';
  bulletCount: number;
  durationMs: number;
  usedContextRecovery?: boolean;
  needsReview?: boolean;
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
  { pattern: 'philipians', canonical: 'Philippians' },
  { pattern: 'filippians', canonical: 'Philippians' },
  { pattern: 'colosians', canonical: 'Colossians' },
  { pattern: 'galations', canonical: 'Galatians' },
  { pattern: 'ephesian', canonical: 'Ephesians' },
  { pattern: 'ecclesiastics', canonical: 'Ecclesiastes' },
  { pattern: 'habakuk', canonical: 'Habakkuk' },
  { pattern: 'song of songs', canonical: 'Song of Solomon' },
  { pattern: 'songs of solomon', canonical: 'Song of Solomon' },
  ...(['Samuel', 'Kings', 'Chronicles', 'Corinthians', 'Thessalonians', 'Timothy', 'Peter'] as const).flatMap(
    (bk) => [
      { pattern: `first ${bk.toLowerCase()}`, canonical: `1 ${bk}` },
      { pattern: `1st ${bk.toLowerCase()}`, canonical: `1 ${bk}` },
      { pattern: `one ${bk.toLowerCase()}`, canonical: `1 ${bk}` },
      { pattern: `second ${bk.toLowerCase()}`, canonical: `2 ${bk}` },
      { pattern: `2nd ${bk.toLowerCase()}`, canonical: `2 ${bk}` },
      { pattern: `two ${bk.toLowerCase()}`, canonical: `2 ${bk}` },
    ]
  ),
  { pattern: 'first john', canonical: '1 John' },
  { pattern: '1st john', canonical: '1 John' },
  { pattern: 'one john', canonical: '1 John' },
  { pattern: 'second john', canonical: '2 John' },
  { pattern: '2nd john', canonical: '2 John' },
  { pattern: 'two john', canonical: '2 John' },
  { pattern: 'third john', canonical: '3 John' },
  { pattern: '3rd john', canonical: '3 John' },
  { pattern: 'three john', canonical: '3 John' },
].sort((a, b) => b.pattern.length - a.pattern.length);

const BOOK_META_BY_CANONICAL = new Map(
  BIBLE_BOOKS.map((b) => [b.name.toLowerCase(), b])
);

const NUM_PURE_ALT =
  '(?:\\d{1,3}|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)';

const NUM_GROUP_ALT = `${NUM_PURE_ALT}(?:\\s+(?:and\\s+)?${NUM_PURE_ALT}){0,3}`;

const BOOK_REGEX_ALT = BOOK_NAME_PATTERNS.map((x) =>
  x.pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
).join('|');

const SPOKEN_REF_RE = new RegExp(
  `\\b(${BOOK_REGEX_ALT})\\s+(?:(chapter|chap\\.?)\\s+)?(${NUM_GROUP_ALT})(?:(?:\\s*,\\s*|\\s+)(?:verses?|vs\\.?)\\s+(${NUM_GROUP_ALT})(?:\\s+(?:to|through|until|till|and|-)\\s+(${NUM_GROUP_ALT}))?)?\\b`,
  'gi'
);

const SINGLE_CHAPTER_VERSE_ONLY_RE = new RegExp(
  `\\b(Obadiah|Philemon|2\\s+John|Second\\s+John|2nd\\s+John|3\\s+John|Third\\s+John|3rd\\s+John|Jude)\\s+(?:verses?|vs\\.?)\\s+(${NUM_GROUP_ALT})(?:\\s+(?:to|through|until|till|and|-)\\s+(${NUM_GROUP_ALT}))?\\b`,
  'gi'
);

const COMMA_CHAPTER_VERSE_RE = new RegExp(
  `\\b(${BOOK_REGEX_ALT})\\s+(\\d{1,3})\\s*,\\s*(\\d{1,3})(?:\\s*[-–]\\s*(\\d{1,3}))?\\b(?!(?:\\s+(?:verses?|times|days|weeks|months|years|minutes|hours|chapters?|books?)\\b))`,
  'gi'
);

function findCanonicalBook(rawBook: string): string {
  const norm = rawBook.trim().toLowerCase().replace(/\s+/g, ' ');
  return BOOK_NAME_PATTERNS.find((b) => b.pattern === norm)?.canonical || rawBook.trim();
}

export function normalizeSpokenScriptureRefs(input: string): string {
  // 1. Single-chapter books cited without "chapter 1" ("Jude verse 24" -> "Jude 1:24")
  let out = input.replace(
    SINGLE_CHAPTER_VERSE_ONLY_RE,
    (full, bookRaw, vStartRaw, vEndRaw) => {
      const canonical = findCanonicalBook(bookRaw);
      const vStartNum = parseSpokenNumberTokenList(String(vStartRaw).trim().split(/\s+/));
      const vEndNum = vEndRaw ? parseSpokenNumberTokenList(String(vEndRaw).trim().split(/\s+/)) : null;
      if (!vStartNum || vStartNum > 176) return full;
      if (vEndNum && vEndNum > vStartNum && vEndNum <= 176) {
        return `${canonical} 1:${vStartNum}-${vEndNum}`;
      }
      return `${canonical} 1:${vStartNum}`;
    }
  );

  // 2. Spoken "Book 3, 16" comma-style ASR outputs ("Romans 8, 28-30" -> "Romans 8:28-30")
  out = out.replace(COMMA_CHAPTER_VERSE_RE, (full, bookRaw, chStr, vStartStr, vEndStr) => {
    const canonical = findCanonicalBook(bookRaw);
    const meta = BOOK_META_BY_CANONICAL.get(canonical.toLowerCase());
    const chNum = parseInt(chStr, 10);
    const vStart = parseInt(vStartStr, 10);
    const vEnd = vEndStr ? parseInt(vEndStr, 10) : null;
    if (!meta || chNum < 1 || chNum > meta.chapters || vStart < 1 || vStart > 176) {
      return full;
    }
    if (vEnd && vEnd > vStart && vEnd <= 176) {
      return `${canonical} ${chNum}:${vStart}-${vEnd}`;
    }
    return `${canonical} ${chNum}:${vStart}`;
  });

  // 3. Standard spoken citations ("Habakkuk chapter 2 verse 4", "John three sixteen", etc.)
  out = out.replace(SPOKEN_REF_RE, (full, bookRaw, chapterKw, chRaw, vStartRaw, vEndRaw, offset, whole) => {
    const chTokens = String(chRaw).trim().split(/\s+/);
    let chNum = parseSpokenNumberTokenList(chTokens);
    let vStartNum = vStartRaw ? parseSpokenNumberTokenList(String(vStartRaw).trim().split(/\s+/)) : null;
    const vEndNum = vEndRaw ? parseSpokenNumberTokenList(String(vEndRaw).trim().split(/\s+/)) : null;

    const afterMatch = whole.slice(offset + full.length);
    const hasTrailingUnit = /^\s+(?:times|days|weeks|months|years|minutes|hours|seconds|people|men|women|percent|dollars|naira|miles|kilometers|meters)\b/i.test(
      afterMatch
    );
    if (!chapterKw && !vStartRaw && hasTrailingUnit) {
      return full;
    }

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
    const meta = BOOK_META_BY_CANONICAL.get(canonical.toLowerCase());
    if (meta && !chapterKw && !vStartNum && chNum > meta.chapters) {
      return full;
    }

    if (vStartNum && vEndNum && vEndNum > vStartNum) {
      return `${canonical} ${chNum}:${vStartNum}-${vEndNum}`;
    }
    if (vStartNum) {
      return `${canonical} ${chNum}:${vStartNum}`;
    }
    return `${canonical} ${chNum}`;
  });

  // 4. Fix lowercase/ordinal existing colon refs like "1st corinthians 13:4" or "james 2:26"
  const refPrefixRe = new RegExp(`\\b(${BOOK_REGEX_ALT})\\s+(\\d{1,3}:\\d{1,3}(?:-\\d{1,3})?)\\b`, 'gi');
  out = out.replace(refPrefixRe, (_m, bk, nums) => `${findCanonicalBook(bk)} ${nums}`);
  return out;
}

function fixCommonTermsAndFillers(input: string): string {
  let out = input
    // Strip true oral fillers cleanly without deleting genuine conjunctions
    .replace(/\b(?:um+|uh+|uh-huh|er+|ah+|hmm+)\b[,\s]*/gi, ' ')
    .replace(/^(?:okay|ok|alright|so|well),\s+(?=[a-z0-9])/i, '')
    .replace(/^(?:okay|ok|alright)\s+(?=(?:pastor|so|we|i|today|let's|god|the|in)\b)/i, '')
    .replace(/,\s*(?:you know|i mean|like i said)\s*,/gi, ',')
    // Collapse accidental duplicate adjacent words ("the the", "is is", "that that")
    .replace(/\b([a-z]{1,10})\s+\1\b/gi, '$1')
    // Common sermon grammar & speech-to-text slips
    .replace(/\bfaith without work\b(?=\s+(?:is|are|dead))/gi, 'faith without works')
    .replace(/\bfaith without works\s+(?:dead|are dead)\b/gi, 'faith without works is dead')
    .replace(/\b(the\s+bible|scripture)\s+say\b/gi, '$1 says')
    .replace(/\b(pastor|preacher|speaker|he|she|david|paul|peter|john|jesus|moses|abraham|elijah|solomon)\s+say\s+(?=(?:yesterday|earlier|last|that|today|unto|to)\b)/gi, '$1 said ')
    .replace(/\bgod\s+provide\b(?!\s+(?:for|us|a|the)\b|\s*to\b)/gi, 'God provides')
    .replace(/\bgod\s+love\s+us\b/gi, 'God loves us')
    .replace(/\bhe\s+(call|talk|say|pray|walk|love|give|bless|teach|lead|make|know)\s+(?=(?:us|to|about|with|through|that|his|our|every)\b)/gi, (_m, v) => {
      if (v === 'teach') return 'he teaches ';
      if (v === 'bless') return 'he blesses ';
      return `he ${v}s `;
    })
    .replace(/\bin jesus name\b/gi, "in Jesus' name")
    .replace(/\bpraise the lord\b/gi, 'Praise the Lord')
    // Common contractions missed by speech engines
    .replace(/\bdont\b/gi, "don't")
    .replace(/\bcant\b/gi, "can't")
    .replace(/\bwont\b/gi, "won't")
    .replace(/\bthats\b/gi, "that's")
    .replace(/\btheres\b/gi, "there's")
    .replace(/\bhes\b/gi, "he's")
    .replace(/\bshes\b/gi, "she's")
    .replace(/\btheyre\b/gi, "they're")
    .replace(/\byoure\b/gi, "you're")
    .replace(/\bweve\b/gi, "we've")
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
    .replace(/\bholy ghost\b/gi, 'Holy Ghost')
    .replace(/\bbible\b/gi, 'Bible')
    .replace(/\bscriptures?\b/gi, (m) => (m.toLowerCase() === 'scriptures' ? 'Scriptures' : 'Scripture'))
    .replace(/\bamen\b/gi, 'Amen')
    .replace(/\bhallelujah\b/gi, 'Hallelujah')
    .replace(/\bchristian(s)?\b/gi, (_m, s) => `Christian${s || ''}`)
    .replace(/[ \t]+/g, ' ')
    .trim();

  return out;
}

/**
 * Adds natural sentence boundaries and clause commas to unpunctuated continuous ASR streams
 * without tearing cohesive prose apart.
 */
function smoothPunctuationAndRunOns(input: string): string {
  const processLine = (line: string): string => {
    let s = line.trim();
    if (!s) return '';

    const wordCount = s.split(/\s+/).length;
    const punctCount = (s.match(/[.!?]/g) || []).length;

    // If long continuous dictation lacks sentence breaks, insert periods before strong independent discourse shifts
    if (wordCount >= 14 && punctCount <= Math.floor(wordCount / 18)) {
      s = s.replace(
        /([^.!?]{24,}?)\s+(?=(?:therefore|however|meanwhile|furthermore|moreover|nevertheless|remember that|for example|for instance|that is why|because of this|in addition|in conclusion|above all)\b)/gi,
        (full, left: string) => {
          const leftTrim = left.trim();
          const lastWord = leftTrim.split(/\s+/).pop()?.toLowerCase() || '';
          if (/^(?:and|or|but|because|since|so|that|which|if|when|while|,)$/.test(lastWord)) {
            return full;
          }
          return `${leftTrim.replace(/[,;:\s]+$/, '')}. `;
        }
      );
    }

    // Comma after sentence-opening discourse transitions ("Therefore we..." -> "Therefore, we..."), avoiding "First point" / "Second point"
    s = s.replace(
      /(^|[.!?]\s+)(Therefore|However|Meanwhile|Furthermore|Moreover|Nevertheless|For example|For instance|In addition|In conclusion|Above all|Finally|First|Second|Third)(?!(?:,|\s+(?:point|points|lesson|lessons|thing|things|reason|reasons|step|steps|item|items)\b))\s+(?=[A-Za-z0-9“"])/gi,
      (_m, lead: string, adv: string) =>
        `${lead}${adv.charAt(0).toUpperCase()}${adv.slice(1).toLowerCase()}, `
    );

    // Comma before coordinating conjunctions joining substantial independent clauses
    s = s.replace(
      /([^.!?,;:\n]{28,}?)\s+\b(but|yet|so)\b(?=\s+(?:I|we|you|he|she|it|they|God|Jesus|the|this|that|there|many|some|most)\b)/gi,
      (_m, left: string, conj: string) => `${left.trimEnd()}, ${conj.toLowerCase()}`
    );

    // Capitalize character right after sentence-ending punctuation
    s = s.replace(/([.!?]\s+)([a-z])/g, (_m, sep: string, ch: string) => `${sep}${ch.toUpperCase()}`);
    return s;
  };

  return input
    .split(/\n+/)
    .map(processLine)
    .filter(Boolean)
    .join('\n');
}

const SINGLE_POINT_CUE_ALT =
  '(?:(?:and\\s+)?also\\s+|(?:and|then)\\s+)?(?:' +
  '(?:next|another|first|second|third|fourth|final)\\s+point\\s*[:,]?\\s*' +
  '|(?:point|number)\\s+(?:one|two|three|four|five|six|seven|1|2|3|4|5|6|7)\\s*[:,]?\\s*' +
  '|(?:firstly|secondly|thirdly|fourthly|lastly|finally)\\s*[:,]?\\s*' +
  '|in\\s+addition\\s*[:,]?\\s*' +
  ')';

const POINT_CUE_RE = new RegExp(
  `(?:^|[\\s,.;:!?]+)(?:${SINGLE_POINT_CUE_ALT})+(?=[a-z0-9“"])`,
  'gi'
);

function splitIntoDraftSegments(
  cleaned: string,
  options?: { allowExplicitBullets?: boolean }
): {
  intro: string | null;
  points: string[];
} {
  const preLines = cleaned
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);

  const hadExplicitListMarkers =
    preLines.filter((l) => /^(?:[-•*]|\d+[.)])\s+/.test(l)).length >= 2;
  const normalizedLines = preLines.map((l) => l.replace(/^(?:[-•*]|\d+[.)])\s+/, '').trim());

  POINT_CUE_RE.lastIndex = 0;
  const hasExplicitCues = POINT_CUE_RE.test(cleaned);
  POINT_CUE_RE.lastIndex = 0;

  // Only segment into bullet points when explicit sermon-point cues or list markers exist
  if ((hasExplicitCues || hadExplicitListMarkers) && options?.allowExplicitBullets !== false) {
    const rawChunks: string[] = [];
    for (const line of normalizedLines) {
      const marked = line.replace(POINT_CUE_RE, '\n||PT||\n');
      for (const part of marked.split('\n||PT||\n')) {
        const trimmed = part.trim();
        if (trimmed) rawChunks.push(trimmed);
      }
    }

    const finalPoints: string[] = [];
    for (const ch of rawChunks) {
      const sentences = ch
        .split(/(?<=[.!?])\s+(?=[A-Z0-9“"])/)
        .map((s) => s.trim())
        .filter(Boolean);
      if (sentences.length > 1 && rawChunks.length === 1) {
        finalPoints.push(...sentences);
      } else {
        finalPoints.push(ch);
      }
    }

    if (finalPoints.length >= 2) {
      // Keep lead-in framing before explicit cues as intro sentence above bullet points
      if (
        hasExplicitCues &&
        finalPoints.length >= 3 &&
        !/^(?:point|number|firstly|first\s+point|[-•*]|\d+[.)])/i.test(cleaned)
      ) {
        return { intro: finalPoints[0], points: finalPoints.slice(1) };
      }
      return { intro: null, points: finalPoints };
    }
  }

  // Cohesive narrative prose: preserve paragraph cohesion instead of chopping into bullets
  const cohesive = normalizedLines.join(' ');
  const sentences = cohesive
    .split(/(?<=[.!?])\s+(?=[A-Z0-9“"])/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 1) {
    return { intro: cohesive, points: [] };
  }
  return { intro: sentences.join(' '), points: [] };
}

function finalizeSegmentPolish(seg: string): string {
  const cleanSingleSentence = (raw: string): string => {
    let s = raw
      .trim()
      .replace(/\s+([,.;:!?])/g, '$1')
      .replace(/[,;:\s]+\b(?:and|but|then|so)\s*$/i, '')
      .replace(/[,;:\s]+$/, '')
      .trim();
    if (!s) return '';
    s = s.charAt(0).toUpperCase() + s.slice(1);
    if (!/[.!?…]$/.test(s)) {
      const words = s.split(/\s+/);
      const isClearQuestion =
        words.length >= 2 &&
        words.length <= 13 &&
        /^(?:what|why|how|who|whom|whose|which|where|when|did|do|does|is|are|was|were|can|could|will|would|shall|should|have|has)\b/i.test(
          s
        ) &&
        !/^(?:when|where|while)\b[^,]+,\s+/i.test(s) &&
        !/^(?:that|so|because|if|since|although)\b/i.test(s);
      s += isClearQuestion ? '?' : '.';
    }
    return s;
  };

  const sentences = seg
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-Z0-9“"])/)
    .map(cleanSingleSentence)
    .filter(Boolean);
  return sentences.join(' ');
}

// -----------------------------------------------------------------------------
// Context-Aware Scripture Quote Recovery (anchored quotes / open chapter)
// -----------------------------------------------------------------------------

function phoneticSkeleton(raw: string): string {
  let w = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!w) return '';
  w = w
    .replace(/ph/g, 'f')
    .replace(/(?:sh|ch|tion|sion)/g, 'x')
    .replace(/^kn/, 'n')
    .replace(/^wr/, 'r')
    .replace(/[sz]+/g, 's')
    .replace(/[td]+/g, 't')
    .replace(/[pb]+/g, 'p')
    .replace(/[kgqc]+/g, 'k')
    .replace(/[fv]+/g, 'f');
  const first = w[0];
  const rest = w.slice(1).replace(/[aeiouyh]/g, '');
  return (first + rest).replace(/(.)\1+/g, '$1');
}

function editDistanceAtMostOneOrTwo(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 2) return false;
  if (a.length < 3 || b.length < 3) return a === b;
  const maxDist = Math.min(a.length, b.length) >= 6 ? 2 : 1;
  const dp = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) dp[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const temp = dp[j];
      if (a[i - 1] === b[j - 1]) {
        dp[j] = prev;
      } else {
        dp[j] = 1 + Math.min(prev, dp[j], dp[j - 1]);
      }
      prev = temp;
    }
  }
  return dp[b.length] <= maxDist;
}

function wordSimilarityScore(rawWord: string, candWord: string): number {
  const a = rawWord.toLowerCase().replace(/[^a-z0-9]/g, '');
  const b = candWord.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (!a || !b) return 0;
  if (a === b) return 1.0;
  if (a.length >= 3 && b.length >= 3 && (a.startsWith(b) || b.startsWith(a)) && Math.abs(a.length - b.length) <= 2) {
    return 0.85;
  }
  const pa = phoneticSkeleton(a);
  const pb = phoneticSkeleton(b);
  if (pa && pb && pa === pb) return 0.72;
  if (editDistanceAtMostOneOrTwo(a, b) || (pa.length >= 3 && pb.length >= 3 && editDistanceAtMostOneOrTwo(pa, pb))) {
    return 0.65;
  }
  return 0;
}

function buildContextCandidates(contextTexts: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (t: string) => {
    const c = t.trim().replace(/\s+/g, ' ').replace(/[,;:\s]+$/, '');
    if (!c) return;
    const normalized = /[.!?]$/.test(c) ? c : `${c}.`;
    const wordCount = normalized.split(/\s+/).length;
    if (wordCount >= 6 && !seen.has(normalized)) {
      seen.add(normalized);
      out.push(normalized);
    }
  };

  for (const raw of contextTexts) {
    const cleaned = raw.replace(/\[\d+\]\s*/g, ' ').replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    if (cleaned.split(/\s+/).length <= 90) push(cleaned);
    const sentences = cleaned.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter(Boolean);
    for (let i = 0; i < sentences.length; i++) {
      push(sentences[i]);
      if (i + 1 < sentences.length) {
        const pair = `${sentences[i]} ${sentences[i + 1]}`;
        if (pair.split(/\s+/).length <= 85) push(pair);
      }
      if (i + 2 < sentences.length) {
        const triple = `${sentences[i]} ${sentences[i + 1]} ${sentences[i + 2]}`;
        if (triple.split(/\s+/).length <= 90) push(triple);
      }
    }

    // Also include contiguous clause spans ([,;:.!?] boundaries) so stopping at a clause break recovers accurately
    const clauses = cleaned.split(/(?<=[,;:.!?])\s+/).map((s) => s.trim()).filter(Boolean);
    if (clauses.length >= 2 && clauses.length <= 16) {
      for (let start = 0; start < clauses.length; start++) {
        let combined = clauses[start];
        if (combined.split(/\s+/).length >= 6) push(combined);
        for (let end = start + 1; end < Math.min(clauses.length, start + 12); end++) {
          combined = `${combined} ${clauses[end]}`;
          const wc = combined.split(/\s+/).length;
          if (wc > 85) break;
          if (wc >= 6) push(combined);
        }
      }
    }
  }
  return out;
}

const DISCOURSE_BOUNDARY_RE = /^(?:and|so|then|but|remember|note|also|finally|first|firstly|second|secondly|number|point|therefore)\b/i;

function alignWithNoteContext(
  input: string,
  contextTexts?: string[]
): { text: string; recovered: boolean } {
  if (!contextTexts || contextTexts.length === 0) {
    return { text: input, recovered: false };
  }
  const rawTokens = input.trim().split(/\s+/).filter(Boolean);
  if (rawTokens.length < 6 || rawTokens.length > 140) {
    return { text: input, recovered: false };
  }

  const candidates = buildContextCandidates(contextTexts);
  let bestScore = 0;
  let bestCand = '';
  let bestRawStart = 0;
  let bestRawEnd = rawTokens.length - 1;

  for (const cand of candidates) {
    const candTokens = cand.split(/\s+/).filter(Boolean);
    if (candTokens.length < 6) continue;

    // Order-preserving alignment (needleman/LCS weighted matrix)
    const m = rawTokens.length;
    const n = candTokens.length;
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        const sim = wordSimilarityScore(rawTokens[i - 1], candTokens[j - 1]);
        const diag = dp[i - 1][j - 1] + sim;
        dp[i][j] = Math.max(diag, dp[i - 1][j], dp[i][j - 1]);
      }
    }

    const totalAlignedWeight = dp[m][n];
    // Backtrack aligned pairs to inspect boundary anchors and distinct hits
    const matchedRawIdx: number[] = [];
    const matchedCandIdx: number[] = [];
    let exactHits = 0;
    let contentHits = 0;
    let i = m;
    let j = n;
    while (i > 0 && j > 0) {
      const sim = wordSimilarityScore(rawTokens[i - 1], candTokens[j - 1]);
      if (sim > 0 && Math.abs(dp[i][j] - (dp[i - 1][j - 1] + sim)) < 1e-6) {
        matchedRawIdx.push(i - 1);
        matchedCandIdx.push(j - 1);
        if (sim >= 0.99) exactHits++;
        const cw = candTokens[j - 1].toLowerCase().replace(/[^a-z0-9]/g, '');
        if (cw.length >= 4 && !STOPWORDS_KEEP.has(cw)) {
          contentHits++;
        }
        i--;
        j--;
      } else if (dp[i - 1][j] >= dp[i][j - 1]) {
        i--;
      } else {
        j--;
      }
    }

    if (matchedCandIdx.length < 6 || exactHits < 4 || contentHits < 3) continue;
    const firstCand = matchedCandIdx[matchedCandIdx.length - 1];
    const lastCand = matchedCandIdx[0];
    let firstRaw = matchedRawIdx[matchedRawIdx.length - 1];
    let lastRaw = matchedRawIdx[0];

    // Absorb trailing/leading garbled raw tokens if the candidate has 1-2 boundary words left
    const trailingCandLeft = n - 1 - lastCand;
    const trailingRawLeft = m - 1 - lastRaw;
    if (
      trailingCandLeft > 0 &&
      trailingCandLeft <= 2 &&
      trailingRawLeft > 0 &&
      trailingRawLeft <= trailingCandLeft + 1 &&
      !DISCOURSE_BOUNDARY_RE.test(rawTokens[lastRaw + 1] || '')
    ) {
      lastRaw = m - 1;
    }

    const leadingCandLeft = firstCand;
    const leadingRawLeft = firstRaw;
    if (
      leadingCandLeft > 0 &&
      leadingCandLeft <= 2 &&
      leadingRawLeft > 0 &&
      leadingRawLeft <= leadingCandLeft + 1 &&
      !DISCOURSE_BOUNDARY_RE.test(rawTokens[0] || '')
    ) {
      firstRaw = 0;
    }

    const rawSpanLen = lastRaw - firstRaw + 1;
    const candCoverage = totalAlignedWeight / n;
    const rawCoverage = totalAlignedWeight / Math.max(1, rawSpanLen);
    const lengthRatio = rawSpanLen / n;

    // Must anchor near start & end of candidate verse window and preserve high ordered content overlap
    const spansStart = firstCand <= Math.max(4, Math.floor(n * 0.22));
    const spansEnd = lastCand >= n - 4 || lastCand >= Math.floor(n * 0.78);
    const passesCoverage =
      candCoverage >= 0.42 || (candCoverage >= 0.34 && rawCoverage >= 0.5 && contentHits >= 4);

    if (passesCoverage && lengthRatio >= 0.5 && lengthRatio <= 1.35 && spansStart && spansEnd) {
      const rankScore = totalAlignedWeight * (0.5 + candCoverage * 0.5 + rawCoverage * 0.5);
      if (rankScore > bestScore) {
        bestScore = rankScore;
        bestCand = cand;
        bestRawStart = firstRaw;
        bestRawEnd = lastRaw;
      }
    }
  }

  if (!bestCand) {
    return { text: input, recovered: false };
  }

  const before = rawTokens.slice(0, bestRawStart).join(' ');
  const after = rawTokens.slice(bestRawEnd + 1).join(' ');
  const rebuilt = [before, bestCand, after].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  return { text: rebuilt, recovered: true };
}

function normalizeSpuriousAsrCaps(input: string, extraHints?: string[]): string {
  const preserveRe =
    /^(?:I|I'm|I've|I'd|I'll|God|Lord|Jesus|Christ|Father|Son|Spirit|Holy|Bible|Scripture|Scriptures|Testament|Gospel|Christian|Christians|Amen|Hallelujah|Mount|River|Sea|Garden|Valley|Covenant|Passover|Pentecost|Sabbath|Pastor|Apostle|Prophet|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|January|February|March|April|June|July|August|September|October|November|December|[A-Z]{2,}|[123]?[A-Z][a-z]+(?:\s+\d+:\d+))$/;
  const bookSet = new Set(BIBLE_BOOKS.map((b) => b.name.replace(/^[123]\s+/, '').toLowerCase()));
  return input.replace(
    /([.!?]\s+|\n+|^)|(\s+)([A-Z][a-z'’-]{1,20})\b/g,
    (full, boundary, space, word: string) => {
      if (boundary !== undefined) return boundary;
      if (!word) return full;
      const base = word.replace(/['’]s?$/i, '');
      if (
        preserveRe.test(base) ||
        bookSet.has(base.toLowerCase()) ||
        isKnownBiblicalProperNoun(base, extraHints)
      ) {
        return full;
      }
      return `${space}${word.toLowerCase()}`;
    }
  );
}

function detectLowCoherenceNoise(text: string): boolean {
  // Flag classic phonetic ASR breakdown patterns that slip past editing without context
  const trimmed = text.trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  if (words.length < 7) return false;
  const commaCount = (trimmed.match(/,/g) || []).length;
  if (commaCount >= Math.max(4, Math.floor(words.length / 4))) return true;
  if (/\b(?:sound machine|pay me now|friends,?\s+me\b|you're friends\s+me)\b/i.test(trimmed)) return true;
  return false;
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

const STOPWORDS_KEEP = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'is', 'are', 'was', 'were', 'be', 'been',
  'to', 'of', 'in', 'for', 'on', 'with', 'at', 'by', 'from', 'that', 'this', 'it',
  'as', 'so', 'we', 'he', 'she', 'they', 'you', 'my', 'your', 'our', 'his', 'her',
]);

function extractContentStems(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOPWORDS_KEEP.has(w));
}

async function polishSingleSentenceWithAI(
  pipe: any,
  rawSentence: string,
  contextTerms?: string[]
): Promise<string> {
  const inputWords = rawSentence.trim().split(/\s+/).length;
  if (inputWords < 3) return rawSentence;

  // Preserve scripture references & Biblical proper nouns across CoEdIT editing
  const refMatches =
    rawSentence.match(
      /\b(?:[123]\s+)?[A-Z][a-z]+(?:\s+of\s+[A-Z][a-z]+)?\s+\d{1,3}:\d{1,3}(?:-\d{1,3})?\b/g
    ) || [];
  const bibleNamesInInput = Array.from(
    new Set(
      (rawSentence.match(/\b[A-Z][a-z]{3,}\b/g) || []).filter((w) =>
        isKnownBiblicalProperNoun(w, contextTerms)
      )
    )
  );

  const promptSeg = rawSentence.trim();
  const cappedInput = promptSeg.charAt(0).toUpperCase() + promptSeg.slice(1);
  const prompt = `Fix grammatical errors in this sentence: ${cappedInput}`;
  const out = await pipe(prompt, {
    max_new_tokens: Math.min(112, Math.max(40, inputWords * 2 + 16)),
  });
  const generated = String(out?.[0]?.generated_text || '').trim();
  if (!generated) return rawSentence;

  // Re-apply Biblical spelling restoration immediately in case CoEdIT corrupted an uncommon name
  const candidate = normalizeSpokenScriptureRefs(
    repairBiblicalVocabulary(generated, contextTerms)
  );

  const outWords = candidate.split(/\s+/).length;
  const ratio = outWords / Math.max(1, inputWords);
  if (ratio < 0.72 || ratio > 1.45) {
    return rawSentence;
  }

  for (const r of refMatches) {
    if (!candidate.includes(r)) {
      return rawSentence;
    }
  }
  const candLower = candidate.toLowerCase();
  for (const bn of bibleNamesInInput) {
    if (!candLower.includes(bn.toLowerCase())) {
      return rawSentence;
    }
  }

  const inStems = extractContentStems(cappedInput);
  if (inStems.length >= 3) {
    let kept = 0;
    for (const stem of inStems) {
      const prefix = stem.slice(0, Math.min(4, stem.length));
      if (candLower.includes(prefix)) kept++;
    }
    if (kept / inStems.length < 0.78) {
      return rawSentence;
    }
  }

  const inCommas = (cappedInput.match(/,/g) || []).length;
  const outCommas = (candidate.match(/,/g) || []).length;
  if (outCommas - inCommas >= 3 && outCommas > inputWords / 3.5) {
    return rawSentence;
  }

  return candidate;
}

async function polishSegmentWithAI(
  pipe: any,
  rawSeg: string,
  contextTerms?: string[]
): Promise<string> {
  // Split multi-sentence segments so CoEdIT's output budget never truncates long notes
  const sentences = rawSeg
    .trim()
    .split(/(?<=[.!?])\s+(?=[A-Z0-9“"])/)
    .map((s) => s.trim())
    .filter(Boolean);

  if (sentences.length <= 1) {
    return polishSingleSentenceWithAI(pipe, rawSeg, contextTerms);
  }

  const outSentences: string[] = [];
  for (const sent of sentences) {
    outSentences.push(await polishSingleSentenceWithAI(pipe, sent, contextTerms));
  }
  return outSentences.join(' ');
}

/**
 * Cleans up and organizes voice-typed draft text.
 * Uses Google Gemini Smart Enhance (when API key is set) or Biblical lexicon repair +
 * note Scripture context recovery + flow punctuation + CoEdIT Small when downloaded.
 */
export async function enhanceVoiceDraft(
  rawText: string,
  options?: {
    organizeAsPoints?: boolean;
    preferAI?: boolean;
    contextTexts?: string[];
    contextTerms?: string[];
    noteContext?: string;
  }
): Promise<VoiceEnhanceResult> {
  const t0 = performance.now();
  const original = rawText.trim();
  if (!original) {
    return { text: '', modeUsed: 'smart-rules', bulletCount: 0, durationMs: 0 };
  }

  // Primary AI enhancer: Google Gemini Helium/Flash-Lite with active note context & Bible anchors
  if (options?.preferAI !== false && hasGeminiApiKey()) {
    const geminiPolished = await enhanceTextWithGemini({
      rawText: original,
      noteContext: options?.noteContext,
      contextTerms: options?.contextTerms,
      organizeAsPoints: options?.organizeAsPoints,
    });
    if (geminiPolished && geminiPolished.trim()) {
      const scriptureClean = normalizeSpokenScriptureRefs(
        repairBiblicalVocabulary(geminiPolished.trim(), options?.contextTerms)
      );
      const bulletCount = (scriptureClean.match(/^\s*(?:[-•*]|\d+\.)\s+/gm) || []).length;
      return {
        text: scriptureClean,
        modeUsed: 'ai',
        bulletCount,
        durationMs: Math.round(performance.now() - t0),
        needsReview: false,
      };
    }
  }

  // Stage 0: Repair spoken Biblical names & misheard Bible books first so Scripture citations & anchors align cleanly
  const vocabRepaired = repairBiblicalVocabulary(original, options?.contextTerms);

  // Stage 1: Check if the spoken draft corresponds phonetically to an anchored Scripture card in the current note
  const ctxAligned = alignWithNoteContext(vocabRepaired, options?.contextTexts);
  const workingText = ctxAligned.text;

  // Stage 2: Convert spoken references ("1st corinthians 13 verse 4"), repair grammar & flow punctuation
  const normalizedRefs = normalizeSpokenScriptureRefs(workingText);
  const termsFixed = fixCommonTermsAndFillers(normalizedRefs);
  const capsNormalized = normalizeSpuriousAsrCaps(termsFixed, options?.contextTerms);
  const flowSmoothed = smoothPunctuationAndRunOns(
    repairBiblicalVocabulary(capsNormalized, options?.contextTerms)
  );

  const { intro, points } = splitIntoDraftSegments(flowSmoothed, {
    allowExplicitBullets: options?.organizeAsPoints !== false && !ctxAligned.recovered,
  });

  // If clean exact Scripture context already recovered the whole draft cleanly, no need for noisy CoEdIT rewriting
  const shouldTryAI = !ctxAligned.recovered && options?.preferAI !== false && (await isVoiceAiReady());
  let modeUsed: 'ai' | 'smart-rules' = ctxAligned.recovered ? 'ai' : 'smart-rules';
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
        const aiText = await polishSegmentWithAI(pipe, seg, options?.contextTerms);
        modeUsed = 'ai';
        return finalizeSegmentPolish(repairBiblicalVocabulary(aiText, options?.contextTerms));
      } catch {
        // fall through to deterministic polish
      }
    }
    return finalizeSegmentPolish(repairBiblicalVocabulary(seg, options?.contextTerms));
  };

  const organizeBullets = options?.organizeAsPoints !== false;

  if (points.length === 0) {
    const single = await cleanSegment(intro || flowSmoothed);
    return {
      text: single,
      modeUsed,
      bulletCount: 0,
      durationMs: Math.round(performance.now() - t0),
      usedContextRecovery: ctxAligned.recovered,
      needsReview: !ctxAligned.recovered && detectLowCoherenceNoise(single),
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
    usedContextRecovery: ctxAligned.recovered,
    needsReview: !ctxAligned.recovered && detectLowCoherenceNoise(combined),
  };
}
