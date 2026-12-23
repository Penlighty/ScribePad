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

export interface SermonNote {
  id: string;
  title: string;
  speaker: string;
  series: string;
  date: string;            // ISO date string
  body: string;            // main freeform sermon notes / outline
  anchors: ScriptureAnchor[]; // scripture-linked highlights & commentary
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
  { label: string; bg: string; border: string; dot: string; text: string }
> = {
  yellow: {
    label: 'Amber',
    bg: 'bg-amber-200/45 dark:bg-amber-500/20',
    border: 'border-amber-400',
    dot: 'bg-amber-400',
    text: 'text-amber-800 dark:text-amber-300',
  },
  green: {
    label: 'Sage',
    bg: 'bg-emerald-200/45 dark:bg-emerald-500/20',
    border: 'border-emerald-500',
    dot: 'bg-emerald-500',
    text: 'text-emerald-800 dark:text-emerald-300',
  },
  blue: {
    label: 'Sky',
    bg: 'bg-sky-200/45 dark:bg-sky-500/20',
    border: 'border-sky-500',
    dot: 'bg-sky-500',
    text: 'text-sky-800 dark:text-sky-300',
  },
  purple: {
    label: 'Lavender',
    bg: 'bg-purple-200/45 dark:bg-purple-500/20',
    border: 'border-purple-500',
    dot: 'bg-purple-500',
    text: 'text-purple-800 dark:text-purple-300',
  },
  pink: {
    label: 'Rose',
    bg: 'bg-pink-200/45 dark:bg-pink-500/20',
    border: 'border-pink-500',
    dot: 'bg-pink-500',
    text: 'text-pink-800 dark:text-pink-300',
  },
  orange: {
    label: 'Terracotta',
    bg: 'bg-orange-200/45 dark:bg-orange-500/20',
    border: 'border-orange-500',
    dot: 'bg-orange-500',
    text: 'text-orange-800 dark:text-orange-300',
  },
};
