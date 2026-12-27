/**
 * Scripture Utilities — ported & enhanced from Playground (Scribera)
 * Detects and parses scripture references in sermon notes.
 */

const NUMBERED_PREFIX_ALT = '(?:[123]\\s*|(?:III|II|I|Third|Second|First)\\s+|(?:3rd|2nd|1st)\\s*)';

const NUMBERED_BOOK_NAMES_ALT =
  '(?:' +
  'Samuel|Sam|Sml|Sa|Sm|' +
  'Kings|King|Kgs|Kng|Ki|Kg|' +
  'Chronicles|Chronicle|Chron|Chrn|Chr|Ch|' +
  'Corinthians|Corinthian|Corinth|Cor|Co|' +
  'Thessalonians|Thessalonian|Thess|Thes|Ths|Th|' +
  'Timothy|Tim|Tm|Ti|' +
  'Peter|Pet|Ptr|Pt|Pe|' +
  'John|Jhn|Joh|Jno|Jn|Jo' +
  ')';

const NUMBERED_BOOKS_1_3 = `${NUMBERED_PREFIX_ALT}(?:John|Jhn|Joh|Jno|Jn|Jo)`;
const NUMBERED_BOOKS_1_2 =
  '(?:[12]\\s*|(?:II|I|Second|First)\\s+|(?:2nd|1st)\\s*)(?:' +
  'Samuel|Sam|Sml|Sa|Sm|' +
  'Kings|King|Kgs|Kng|Ki|Kg|' +
  'Chronicles|Chronicle|Chron|Chrn|Chr|Ch|' +
  'Corinthians|Corinthian|Corinth|Cor|Co|' +
  'Thessalonians|Thessalonian|Thess|Thes|Ths|Th|' +
  'Timothy|Tim|Tm|Ti|' +
  'Peter|Pet|Ptr|Pt|Pe' +
  ')';

// Multi-word and unambiguous single-word books (longest-first within group)
const UNNUMBERED_BOOKS_MAIN =
  '(?:' +
  'Song\\s+of\\s+Solomon|Song\\s+of\\s+Songs|Song\\s+of\\s+Sol|Canticle\\s+of\\s+Canticles|Acts\\s+of\\s+the\\s+Apostles|' +
  'S\\.o\\.S|Canticles|Cant|Song|SoS|Sng|Sol|Sg|' +
  'Deuteronomy|Ecclesiastes|Philippians|Thessalonians|Revelation|Revelations|Apocalypse|' +
  'Lamentations|Habakkuk|Zephaniah|Zechariah|Nehemiah|Leviticus|Chronicles|Galatians|Ephesians|Colossians|Philemon|' +
  'Genesis|Exodus|Numbers|Number|Joshua|Judges|Judge|Isaiah|Jeremiah|Ezekiel|Daniel|Obadiah|Malachi|Matthew|Romans|Roman|Hebrews|Hebrew|' +
  'Eccles|Philipp|Coloss|Jerem|Habak|Matth|Philip|Phili|Ephes|Galat|Esth|Deut|Josh|Judg|Jdgs|Psa(?:lm|lms)?|Prov|Eccl|Ezek|Zeph|Zech|Matt|Acts|Apoc|Philm|Philmn|Philem|Phlm|Hebr|Titu|' +
  'Genesis|Exodus|Esther|Psalms|Isaiah|Hosea|Amos|Jonah|Micah|Nahum|Haggai|Matthew|Luke|John|Acts|Titus|James|Jude|' +
  'Gen|Exo(?:d)?|Lev|Num|Deu|Jdg|Rut|Rth|Ezr|Neh|Est|Job|Psm|Pss|Prv|Pro|Ecc|Qoh|Isa|Jer|Lam|Ezk|Eze|Dan|Hos|Jol|Joe|Amo|Obad|Oba|Jon|Jnh|Mic|Nah|Nam|Hab|Zep|Hag|Zec|Mal|' +
  'Mat|Mt|Mrk|Mar|Mk|Mr|Luk|Lke|Lk|Lu|Lc|Jhn|Joh|Jno|Jn|Jo|Act|Ac|Rom|Rm|Ro|Gal|Ga|Eph|Ep|Phil|Php|Phl|Pp|Col|Cl|Tit|Tt|Phm|Heb|Jas|Jam|Jm|Ja|Jde|Jud|Jd|Rev|Rv|' +
  'Gn|Ge|Ex|Lv|Le|Nu|Nm|Nb|Dt|De|Jg|Ru|Ez|Ne|Es|Jb|Ps|Pr|Ec|Jr|Dn|Da|Ho|Jl|Ob|Mc|Mi|Na|Hb|Zp|Hg|Zc|Ml' +
  ')';

// Short 2-letter aliases that collide with common English prose words ("is", "am", "la", "re") require a trailing dot in free text
const DOTTED_ONLY_SHORT_BOOKS = '(?:Is|Am|La|Re)\\.';

export const SCRIPTURE_BOOK_FRAGMENT = `(?:${NUMBERED_BOOKS_1_3}|${NUMBERED_BOOKS_1_2}|${DOTTED_ONLY_SHORT_BOOKS}|${UNNUMBERED_BOOKS_MAIN}(?=\\.|\\s))`;

const NEXT_NUMBERED_REF_LOOKAHEAD = `(?!${NUMBERED_PREFIX_ALT}${NUMBERED_BOOK_NAMES_ALT}(?:\\.\\s*|\\s+)\\d{1,3}:)`;
const VERSE_RANGE_FRAGMENT = `(\\d{1,3}(?:(?:[-–—]|,\\s*${NEXT_NUMBERED_REF_LOOKAHEAD})\\d{1,3})*)`;

export const SCRIPTURE_REGEX = new RegExp(
  `\\b(${NUMBERED_BOOKS_1_3}|${NUMBERED_BOOKS_1_2}|${UNNUMBERED_BOOKS_MAIN})(?:\\.\\s*|\\s+)(\\d{1,3}):${VERSE_RANGE_FRAGMENT}\\b|` +
    `\\b((?:Is|Am|La|Re)\\.)\\s*(\\d{1,3}):${VERSE_RANGE_FRAGMENT}\\b`,
  'gi'
);

export interface ParsedScriptureRef {
  raw: string;
  bookName: string;
  chapter: number;
  verseSpec: string;
  startVerse: number;
  endVerse: number;
}

export function expandVerseSpec(verseSpec: string): number[] {
  const versesSet = new Set<number>();
  const segments = verseSpec
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const seg of segments) {
    const rangeParts = seg.split(/[-–—]/).map((n) => parseInt(n.trim(), 10));
    if (rangeParts.length === 2 && !isNaN(rangeParts[0]) && !isNaN(rangeParts[1])) {
      const lo = Math.min(rangeParts[0], rangeParts[1]);
      const hi = Math.min(Math.max(rangeParts[0], rangeParts[1]), lo + 40);
      for (let v = lo; v <= hi; v++) {
        if (v >= 1) versesSet.add(v);
      }
    } else if (!isNaN(rangeParts[0]) && rangeParts[0] >= 1) {
      versesSet.add(rangeParts[0]);
    }
  }
  return Array.from(versesSet).sort((a, b) => a - b);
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
    /^(?:((?:III|II|I|Third|Second|First)\s+|(?:3rd|2nd|1st|[123])\s*))?([a-zA-Z][a-zA-Z.\s]*?)\.?\s*(\d{1,3}):\s*(\d{1,3}(?:(?:,\s*|[-–—])\s*\d{1,3})*)$/i
  );
  if (!match) return null;
  const [, prefix = '', book = '', chapterStr, verseSpec] = match;
  const chapter = parseInt(chapterStr, 10);
  if (isNaN(chapter) || chapter < 1) return null;

  const verses = expandVerseSpec(verseSpec);
  const firstVerse = verses[0] || parseInt(verseSpec.split(/[-–—,]/)[0].trim(), 10) || 1;
  const lastVerse = verses[verses.length - 1] || firstVerse;

  return {
    raw: clean,
    bookName: `${prefix.trim()} ${book.replace(/\.+$/, '').trim()}`.trim(),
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
