export type ThemeMode = 'light' | 'sepia' | 'grayscale' | 'dark';

export type HighlightColor = 'yellow' | 'green' | 'blue' | 'purple' | 'pink' | 'orange';

export interface ScriptureAnchor {
  id: string;
  reference: string;       // e.g. "Romans 8:28" or "Romans 8:28-30"
  bookId: number;          // Bolls 1-66 book ID
  bookName: string;        // e.g. "Romans"
  chapter: number;         // e.g. 8
  verses: number[];        // e.g. [28] or [28, 29, 30]
  version: string;         // exact version recorded, e.g. "ESV", "KJV", "NIV"
  textSnapshot: string;    // saved verse text for instant offline recall
  color: HighlightColor;
  note: string;            // sermon note written against this exact passage
  createdAt: string;
}

export interface NoteHighlight {
  id: string;
  phrase: string;          // exact phrase inside note.body to render as a colored pill
  color: HighlightColor;
  annotation?: string;     // optional user annotation/comment on that phrase
  createdAt: string;
}

export interface SermonNote {
  id: string;
  title: string;
  speaker: string;
  series: string;
  date: string;            // ISO YYYY-MM-DD
  body: string;            // plain text sermon notes (synced for search)
  richContent?: string;    // sanitized HTML for dedicated full-page rich text editor
  anchors: ScriptureAnchor[]; // scripture-linked highlights & commentary
  highlights?: NoteHighlight[]; // inline colored phrase highlights inside body
  pinned?: boolean;
  tags: string[];
  defaultVersion: string;  // Bible version active for this sermon
  createdAt: string;
  updatedAt: string;
}

export type ReaderFont = 'serif' | 'sans' | 'mono' | 'script';
export type NoteFont = 'serif' | 'sans' | 'mono' | 'script';
export type AppFont = 'sans' | 'serif' | 'mono' | 'script';
export type ReaderAlign = 'left' | 'center';
export type HomeViewMode = 'list' | 'grid';
export type NotesSortMode = 'modified' | 'created' | 'name' | 'size';
export type StudyPassageLayout = 'stack' | 'tabs';

export const PRESET_TAGS: string[] = [
  'Sermon',
  'Personal Devotion',
  'Bible Study',
  'Prayer Meeting',
  'Bible',
];

export interface AppSettings {
  userName?: string;
  homeViewMode?: HomeViewMode;
  customTags?: string[];
  theme: ThemeMode;
  appFontSize?: number;         // 13 - 24 px (Global App UI: Home, Study, Notes list, menus)
  appFont?: AppFont;            // sans | serif | mono | script (Global App UI)
  studyPassageLayout?: StudyPassageLayout; // 'stack' (accordion cards) | 'tabs' (compact icon tabs + swipe)
  fontSize: number;             // 13 - 24 px (Bible)
  readerFont: ReaderFont;
  readerFontWeight?: number;    // 400 - 700 (Bible)
  readerAlign: ReaderAlign;
  readerBrightness: number;     // 0.65 - 1.0
  readerLineHeight?: number;    // 1.3 - 2.4 (Bible)
  noteFontSize?: number;        // 13 - 24 px (Notes)
  noteLineHeight?: number;      // 1.3 - 2.4 (Notes)
  noteFont?: NoteFont;          // serif | sans | mono | script (Notes)
  defaultVersion: string;       // e.g. "NKJV", "KJV", "ESV", "NLT"
  floatingBubbleEnabled: boolean;
  floatingBubblePosition: { x: number; y: number };
  notificationsEnabled?: boolean;
  notificationTime?: string;    // "HH:MM" e.g. "07:00"
  autoDetectRefs: boolean;
  splitRatio: number;           // 0.35 - 0.65 (Bible width ratio)
  widgetStyle: 'quick' | 'recent' | 'verse';
  voiceEngine?: 'gemini' | 'native' | 'offline'; // Speech-to-text engine: Gemini Live AI, native OS/Web, or downloaded offline engine
  offlineSpeechModel?: 'moonshine-tiny' | 'whisper-base';
  speechLocale?: string; // Optional accent/locale override e.g. 'en-NG', 'en-GB', 'en-US'
}

export const HIGHLIGHT_COLORS: Record<
  HighlightColor,
  {
    label: string;
    bg: string;
    pillBg: string;
    underline: string;
    border: string;
    dot: string;
    text: string;
    cardTint: string;
  }
> = {
  orange: {
    label: 'Peach',
    bg: 'bg-[#ffe8d8] dark:bg-orange-500/20',
    pillBg: 'bg-[#ffe3d3]/75 text-[#4e2a17] dark:bg-orange-500/25 dark:text-orange-100',
    underline: 'decoration-[#e68a5c] decoration-2 underline-offset-[5px]',
    border: 'border-[#f4a478]',
    dot: 'bg-[#e68a5c]',
    text: 'text-[#8c4319] dark:text-orange-200',
    cardTint: 'bg-[#fff0e6] dark:bg-orange-500/15',
  },
  blue: {
    label: 'Sky',
    bg: 'bg-[#dff0ff] dark:bg-sky-500/20',
    pillBg: 'bg-[#d5ecff]/75 text-[#143754] dark:bg-sky-500/25 dark:text-sky-100',
    underline: 'decoration-[#4ea1ea] decoration-2 underline-offset-[5px]',
    border: 'border-[#6db6f2]',
    dot: 'bg-[#4ea1ea]',
    text: 'text-[#1c5788] dark:text-sky-200',
    cardTint: 'bg-[#eaf5ff] dark:bg-sky-500/15',
  },
  pink: {
    label: 'Blush',
    bg: 'bg-[#ffe2ee] dark:bg-pink-500/20',
    pillBg: 'bg-[#ffd9ea]/75 text-[#5c1b36] dark:bg-pink-500/25 dark:text-pink-100',
    underline: 'decoration-[#e26d9f] decoration-2 underline-offset-[5px]',
    border: 'border-[#f18db8]',
    dot: 'bg-[#e26d9f]',
    text: 'text-[#962a58] dark:text-pink-200',
    cardTint: 'bg-[#fceaf1] dark:bg-pink-500/15',
  },
  green: {
    label: 'Mint',
    bg: 'bg-[#dcf7e3] dark:bg-emerald-500/20',
    pillBg: 'bg-[#d2f5dc]/75 text-[#14472a] dark:bg-emerald-500/25 dark:text-emerald-100',
    underline: 'decoration-[#49b36b] decoration-2 underline-offset-[5px]',
    border: 'border-[#6ad089]',
    dot: 'bg-[#49b36b]',
    text: 'text-[#1f6b3d] dark:text-emerald-200',
    cardTint: 'bg-[#e7f8ec] dark:bg-emerald-500/15',
  },
  purple: {
    label: 'Lavender',
    bg: 'bg-[#ece6ff] dark:bg-purple-500/20',
    pillBg: 'bg-[#e6ddff]/75 text-[#35236b] dark:bg-purple-500/25 dark:text-purple-100',
    underline: 'decoration-[#8d6ee8] decoration-2 underline-offset-[5px]',
    border: 'border-[#a78bfa]',
    dot: 'bg-[#8d6ee8]',
    text: 'text-[#4c3399] dark:text-purple-200',
    cardTint: 'bg-[#f1ecff] dark:bg-purple-500/15',
  },
  yellow: {
    label: 'Honey',
    bg: 'bg-[#fff2c6] dark:bg-amber-500/20',
    pillBg: 'bg-[#ffebb0]/75 text-[#4d3500] dark:bg-amber-500/25 dark:text-amber-100',
    underline: 'decoration-[#e0a82e] decoration-2 underline-offset-[5px]',
    border: 'border-[#f7c948]',
    dot: 'bg-[#e0a82e]',
    text: 'text-[#7a5400] dark:text-amber-200',
    cardTint: 'bg-[#fff6d9] dark:bg-amber-500/15',
  },
};
