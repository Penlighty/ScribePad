/**
 * Scripture Utilities — ported & enhanced from Playground (Scribera)
 * Detects and parses scripture references in sermon notes.
 */

export const SCRIPTURE_REGEX =
  /\b((?:[123]\s?)?(?:Genesis|Gen|Exodus|Ex|Leviticus|Lev|Numbers|Num|Deuteronomy|Deut|Joshua|Josh|Judges|Judg|Ruth|Samuel|Sam|Kings|Kgs|Chronicles|Chr|Ezra|Nehemiah|Neh|Esther|Est|Job|Psalms|Psalm|Ps|Proverbs|Prov|Ecclesiastes|Eccl|Ecc|Song of Solomon|Song|Isaiah|Isa|Jeremiah|Jer|Lamentations|Lam|Ezekiel|Ezek|Daniel|Dan|Hosea|Hos|Joel|Amos|Obadiah|Jonah|Micah|Mic|Nahum|Habakkuk|Hab|Zephaniah|Zeph|Haggai|Hag|Zechariah|Zech|Malachi|Mal|Matthew|Matt|Mt|Mark|Mk|Luke|Lk|John|Jn|Acts|Romans|Rom|Corinthians|Cor|Galatians|Gal|Ephesians|Eph|Philippians|Phil|Colossians|Col|Thessalonians|Thess|Timothy|Tim|Titus|Philemon|Phlm|Hebrews|Heb|James|Jas|Peter|Pet|Jude|Revelation|Rev)\.?)\s+(\d{1,3}):(\d{1,3}(?:(?:[-–—]|,\s?)\d{1,3})*)\b/gi;

export interface ParsedScriptureRef {
  raw: string;
  bookName: string;
  chapter: number;
  verseSpec: string;
  startVerse: number;
  endVerse: number;
}

export function extractScriptureRefs(text: string): string[] {
  if (!text) return [];
  const matches = new Set<string>();
  const regex = new RegExp(SCRIPTURE_REGEX.source, 'gi');
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    matches.add(m[0].trim());
  }
  return Array.from(matches);
}

export function parseScriptureReference(ref: string): ParsedScriptureRef | null {
  const clean = ref.replace(/\s*\([^)]+\)\s*$/, '').trim();
  const match = clean.match(
    /^(?:([1234]\s*)?([a-zA-Z\s]+))\.?\s*(\d+):\s*(\d+(?:(?:,\s?|[-–—])\s*\d+)*)$/i
  );
  if (!match) return null;
  const [, prefix = '', book = '', chapterStr, verseSpec] = match;
  const chapter = parseInt(chapterStr, 10);
  if (isNaN(chapter)) return null;

  const rangeMatch = verseSpec.match(/(\d+)\s*[-–—]\s*(\d+)/);
  const firstVerse = parseInt(verseSpec.split(/[-–—,]/)[0].trim(), 10) || 1;
  const lastVerse = rangeMatch ? parseInt(rangeMatch[2], 10) : firstVerse;

  return {
    raw: clean,
    bookName: `${prefix.trim()} ${book.trim()}`.trim(),
    chapter,
    verseSpec: verseSpec.trim(),
    startVerse: Math.min(firstVerse, lastVerse),
    endVerse: Math.max(firstVerse, lastVerse),
  };
}

export function formatVerseRange(bookTitle: string, chapter: number, verses: number[]): string {
  if (verses.length === 0) return '';
  const sorted = Array.from(new Set(verses)).sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}-${prev}`);
  return `${bookTitle} ${chapter}:${ranges.join(', ')}`;
}
