export type ThemeMode = 'light' | 'sepia' | 'dark';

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
  body: string;            // main freeform sermon notes / outline
  anchors: ScriptureAnchor[]; // scripture-linked highlights & commentary
  highlights?: NoteHighlight[]; // inline colored phrase highlights inside body
  pinned?: boolean;
  tags: string[];
  defaultVersion: string;  // Bible version active for this sermon
  createdAt: string;
  updatedAt: string;
}

export interface AppSettings {
  theme: ThemeMode;
  fontSize: number;             // 14 - 22 px
  defaultVersion: string;       // e.g. "KJV", "ESV", "NIV", "NLT"
  floatingBubbleEnabled: boolean;
  floatingBubblePosition: { x: number; y: number };
  autoDetectRefs: boolean;
  splitRatio: number;           // 0.35 - 0.65 (Bible width ratio)
  widgetStyle: 'quick' | 'recent' | 'verse';
}

export const HIGHLIGHT_COLORS: Record<
  HighlightColor,
  {
    label: string;
    bg: string;
    pillBg: string;
    border: string;
    dot: string;
    text: string;
    cardTint: string;
  }
> = {
  orange: {
    label: 'Peach',
    bg: 'bg-[#ffe8d8] dark:bg-orange-500/20',
    pillBg: 'bg-[#ffe3d3] text-[#4e2a17] dark:bg-orange-500/30 dark:text-orange-100',
    border: 'border-[#f4a478]',
    dot: 'bg-[#f49b6c]',
    text: 'text-[#8c4319] dark:text-orange-200',
    cardTint: 'bg-[#fff0e6] dark:bg-orange-500/15',
  },
  blue: {
    label: 'Sky',
    bg: 'bg-[#dff0ff] dark:bg-sky-500/20',
    pillBg: 'bg-[#d5ecff] text-[#143754] dark:bg-sky-500/30 dark:text-sky-100',
    border: 'border-[#6db6f2]',
    dot: 'bg-[#63aef0]',
    text: 'text-[#1c5788] dark:text-sky-200',
    cardTint: 'bg-[#eaf5ff] dark:bg-sky-500/15',
  },
  pink: {
    label: 'Blush',
    bg: 'bg-[#ffe2ee] dark:bg-pink-500/20',
    pillBg: 'bg-[#ffd9ea] text-[#5c1b36] dark:bg-pink-500/30 dark:text-pink-100',
    border: 'border-[#f18db8]',
    dot: 'bg-[#ee75a9]',
    text: 'text-[#962a58] dark:text-pink-200',
    cardTint: 'bg-[#fceaf1] dark:bg-pink-500/15',
  },
  green: {
    label: 'Mint',
    bg: 'bg-[#dcf7e3] dark:bg-emerald-500/20',
    pillBg: 'bg-[#d2f5dc] text-[#14472a] dark:bg-emerald-500/30 dark:text-emerald-100',
    border: 'border-[#6ad089]',
    dot: 'bg-[#5ec67e]',
    text: 'text-[#1f6b3d] dark:text-emerald-200',
    cardTint: 'bg-[#e7f8ec] dark:bg-emerald-500/15',
  },
  purple: {
    label: 'Lavender',
    bg: 'bg-[#ece6ff] dark:bg-purple-500/20',
    pillBg: 'bg-[#e6ddff] text-[#35236b] dark:bg-purple-500/30 dark:text-purple-100',
    border: 'border-[#a78bfa]',
    dot: 'bg-[#9b7ef5]',
    text: 'text-[#4c3399] dark:text-purple-200',
    cardTint: 'bg-[#f1ecff] dark:bg-purple-500/15',
  },
  yellow: {
    label: 'Honey',
    bg: 'bg-[#fff2c6] dark:bg-amber-500/20',
    pillBg: 'bg-[#ffebb0] text-[#4d3500] dark:bg-amber-500/30 dark:text-amber-100',
    border: 'border-[#f7c948]',
    dot: 'bg-[#f5be36]',
    text: 'text-[#7a5400] dark:text-amber-200',
    cardTint: 'bg-[#fff6d9] dark:bg-amber-500/15',
  },
};
