import { AppSettings, SermonNote } from '@/types';

const NOTES_KEY = 'scribepad_notes_v2';
const SETTINGS_KEY = 'scribepad_settings_v1';

const todayISO = new Date().toISOString().slice(0, 10);
const twoDaysAgoISO = new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10);
const fiveDaysAgoISO = new Date(Date.now() - 5 * 86400000).toISOString().slice(0, 10);

export const DEFAULT_SETTINGS: AppSettings = {
  userName: 'Friend',
  homeViewMode: 'list',
  theme: 'light',
  appFontSize: 16,
  appFont: 'sans',
  studyPassageLayout: 'stack',
  fontSize: 16,
  readerFont: 'serif',
  readerFontWeight: 400,
  readerAlign: 'left',
  readerBrightness: 1,
  readerLineHeight: 1.8,
  noteFontSize: 16,
  noteLineHeight: 1.7,
  noteFont: 'sans',
  defaultVersion: 'NKJV',
  floatingBubbleEnabled: false,
  floatingBubblePosition: { x: 24, y: 120 },
  autoDetectRefs: true,
  splitRatio: 0.48,
  widgetStyle: 'recent',
  speechLocale: '',
};

const SEED_NOTES: SermonNote[] = [
  {
    id: 'sermon-1',
    title: 'Peace in the Valley',
    speaker: 'Pastor David Adeyemi',
    series: 'Songs of Trust',
    date: todayISO,
    defaultVersion: 'NKJV',
    pinned: true,
    tags: ['Sunday', 'Peace', 'Psalms'],
    body: `True peace has remained steady even when life feels loud. When David reads Psalms 23:1-3, notice that provision comes before direction—rest is not a reward for finishing everything.\n\nLater in Psalms 23:4 he shifts from speaking about God to speaking directly to God. When pressure hits this week, remember to pray slowly and choose stillness over panic.`,
    highlights: [
      {
        id: 'hl-1',
        phrase: 'steady',
        color: 'orange',
        annotation: 'Anchor word for the whole week.',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'hl-2',
        phrase: 'provision comes before direction',
        color: 'green',
        annotation: 'He leads us AFTER He lets us rest beside quiet waters.',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'hl-3',
        phrase: 'stillness over panic',
        color: 'pink',
        annotation: 'Personal action step every morning before checking phone.',
        createdAt: new Date().toISOString(),
      },
    ],
    anchors: [
      {
        id: 'anchor-101',
        reference: 'Psalms 23:1-3',
        bookId: 19,
        bookName: 'Psalms',
        chapter: 23,
        verses: [1, 2, 3],
        version: 'NKJV',
        textSnapshot:
          'The LORD is my shepherd; I shall not want. He makes me to lie down in green pastures; He leads me beside the still waters. He restores my soul.',
        color: 'green',
        note: 'Provision comes before direction. Rest is the posture from which God refreshes our soul.',
        createdAt: new Date().toISOString(),
      },
      {
        id: 'anchor-102',
        reference: 'Psalms 23:4',
        bookId: 19,
        bookName: 'Psalms',
        chapter: 23,
        verses: [4],
        version: 'KJV',
        textSnapshot:
          'Yea, though I walk through the valley of the shadow of death, I will fear no evil: for thou art with me; thy rod and thy staff they comfort me.',
        color: 'yellow',
        note: 'A shadow cannot harm you, only remind you there is a light nearby. KJV says "walk through"—movement, not permanence.',
        createdAt: new Date().toISOString(),
      },
    ],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'sermon-2',
    title: 'All Things Working Together',
    speaker: 'Minister Sarah Okafor',
    series: 'Unshakeable Hope',
    date: twoDaysAgoISO,
    defaultVersion: 'ESV',
    pinned: false,
    tags: ['Romans', 'Hope'],
    body: `Paul is not claiming every single event is good in isolation. In Romans 8:28 we learn that God weaves every season into a purposeful whole.\n\nHold on to Romans 8:31 whenever doubt creeps in—the verdict precedes the battle, and opposition loses its final say.`,
    highlights: [
      {
        id: 'hl-4',
        phrase: 'purposeful whole',
        color: 'blue',
        annotation: 'Cross-reference Genesis 50:20.',
        createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
      {
        id: 'hl-5',
        phrase: 'verdict precedes the battle',
        color: 'purple',
        annotation: 'Key quote from Minister Sarah.',
        createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
    ],
    anchors: [
      {
        id: 'anchor-201',
        reference: 'Romans 8:28',
        bookId: 45,
        bookName: 'Romans',
        chapter: 8,
        verses: [28],
        version: 'ESV',
        textSnapshot:
          'And we know that for those who love God all things work together for good, for those who are called according to his purpose.',
        color: 'blue',
        note: 'Recorded in ESV because "work together for good" captures the harmony of providence so clearly.',
        createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
      {
        id: 'anchor-202',
        reference: 'Romans 8:31',
        bookId: 45,
        bookName: 'Romans',
        chapter: 8,
        verses: [31],
        version: 'NLT',
        textSnapshot:
          'What shall we say about such wonderful things as these? If God is for us, who can ever be against us?',
        color: 'purple',
        note: 'When God is for you, opposition loses its final say.',
        createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
    ],
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
  },
  {
    id: 'sermon-3',
    title: 'Rooted in Quiet Faith',
    speaker: 'Pastor Samuel Bello',
    series: 'Foundations',
    date: fiveDaysAgoISO,
    defaultVersion: 'NLT',
    pinned: false,
    tags: ['Faith', 'Devotional'],
    body: `Read John 15:5 slowly today. Fruitfulness is a natural overflow of staying connected, not frantic striving.\n\nMake space for unhurried prayer every evening this week.`,
    highlights: [
      {
        id: 'hl-6',
        phrase: 'natural overflow',
        color: 'green',
        annotation: 'Branches never strain to produce fruit.',
        createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
      },
    ],
    anchors: [
      {
        id: 'anchor-301',
        reference: 'John 15:5',
        bookId: 43,
        bookName: 'John',
        chapter: 15,
        verses: [5],
        version: 'NLT',
        textSnapshot:
          'Yes, I am the vine; you are the branches. Those who remain in me, and I in them, will produce much fruit. For apart from me you can do nothing.',
        color: 'yellow',
        note: 'Abiding comes before producing.',
        createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
      },
    ],
    createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 5 * 86400000).toISOString(),
  },
];

export function loadNotes(): SermonNote[] {
  try {
    const raw = localStorage.getItem(NOTES_KEY);
    if (!raw) {
      localStorage.setItem(NOTES_KEY, JSON.stringify(SEED_NOTES));
      return SEED_NOTES;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return SEED_NOTES;
    return parsed.map((n: SermonNote) => ({
      ...n,
      defaultVersion: n.defaultVersion === 'NIV' ? 'NKJV' : n.defaultVersion,
      anchors: (n.anchors || []).map((a) => ({
        ...a,
        version: a.version === 'NIV' ? 'NKJV' : a.version,
      })),
    }));
  } catch {
    return SEED_NOTES;
  }
}

export function saveNotes(notes: SermonNote[]): void {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch {
    // ignore storage errors
  }
}

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const merged = { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    if (merged.defaultVersion === 'NIV') merged.defaultVersion = 'NKJV';
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

const APP_STATE_KEY = 'scribepad_app_state_v1';

export interface PersistedAppState {
  activeNoteId: string | null;
  isBibleOpen: boolean;
  activeVersion: string;
  showNotesPage: boolean;
  bibleOnlyMode: boolean;
  primaryTab: 'note' | 'bible';
  companionOpen: boolean;
  bottomSplitRatio: number;
  splitFlipped: boolean;
}

export function loadAppState(fallbackVersion: string): PersistedAppState {
  const defaults: PersistedAppState = {
    activeNoteId: null,
    isBibleOpen: true,
    activeVersion: fallbackVersion || 'NKJV',
    showNotesPage: false,
    bibleOnlyMode: false,
    primaryTab: 'note',
    companionOpen: false,
    bottomSplitRatio: 0.48,
    splitFlipped: false,
  };
  try {
    const raw = localStorage.getItem(APP_STATE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      ...defaults,
      ...parsed,
      activeVersion: parsed?.activeVersion === 'NIV' ? 'NKJV' : (parsed?.activeVersion || defaults.activeVersion),
      primaryTab: parsed?.primaryTab === 'bible' ? 'bible' : 'note',
      bottomSplitRatio:
        typeof parsed?.bottomSplitRatio === 'number' && parsed.bottomSplitRatio >= 0.25 && parsed.bottomSplitRatio <= 0.75
          ? parsed.bottomSplitRatio
          : defaults.bottomSplitRatio,
    };
  } catch {
    return defaults;
  }
}

export function saveAppState(state: PersistedAppState): void {
  try {
    localStorage.setItem(APP_STATE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function createNewNote(defaultVersion: string = 'NKJV'): SermonNote {
  const now = new Date().toISOString();
  return {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'Untitled Note',
    speaker: '',
    series: '',
    date: now.slice(0, 10),
    body: '',
    anchors: [],
    highlights: [],
    pinned: false,
    tags: [],
    defaultVersion,
    createdAt: now,
    updatedAt: now,
  };
}

export function exportNotesAsJSON(notes: SermonNote[]): void {
  const blob = new Blob(
    [JSON.stringify({ app: 'ScribePad', version: 2, exportedAt: new Date().toISOString(), notes }, null, 2)],
    { type: 'application/json' }
  );
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `scribepad-notes-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
