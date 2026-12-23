import { AppSettings, SermonNote } from '@/types';

const NOTES_KEY = 'scribepad_notes_v1';
const SETTINGS_KEY = 'scribepad_settings_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'light',
  fontSize: 16,
  defaultVersion: 'NIV',
  floatingBubbleEnabled: true,
  floatingBubblePosition: { x: 24, y: 120 },
  autoDetectRefs: true,
  splitRatio: 0.48,
  widgetStyle: 'recent',
};

const SEED_NOTES: SermonNote[] = [
  {
    id: 'sermon-1',
    title: 'Walking Through the Valley With Peace',
    speaker: 'Pastor David Adeyemi',
    series: 'Songs of Trust',
    date: new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
    defaultVersion: 'NIV',
    pinned: true,
    tags: ['Sunday Service', 'Peace', 'Psalms'],
    body: `Opening reflection:\nPeace isn't the absence of pressure—it's the presence of the Shepherd. Notice how David shifts from speaking *about* God ("He makes me lie down") to speaking *to* God ("You are with me") the moment the valley gets dark.\n\nKey takeaway for this week:\nWhen anxiety rises, pray Psalm 23:4 aloud and remember that the valley has an exit—we walk *through* it, we don't camp in it.`,
    anchors: [
      {
        id: 'anchor-101',
        reference: 'Psalms 23:1-3',
        bookId: 19,
        bookName: 'Psalms',
        chapter: 23,
        verses: [1, 2, 3],
        version: 'NIV',
        textSnapshot:
          'The LORD is my shepherd, I lack nothing. He makes me lie down in green pastures, he leads me beside quiet waters, he refreshes my soul.',
        color: 'green',
        note: 'Provision comes before direction. Rest is not a reward for finishing everything—it is the posture from which God refreshes our soul.',
        createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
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
        note: 'A shadow cannot harm you, only remind you there is a light nearby. The KJV phrasing "walk through" highlights movement, not permanence.',
        createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
      },
    ],
    createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
    updatedAt: new Date(Date.now() - 86400000).toISOString(),
  },
  {
    id: 'sermon-2',
    title: 'All Things Working Together',
    speaker: 'Minister Sarah Okafor',
    series: 'Unshakeable Hope',
    date: new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10),
    defaultVersion: 'ESV',
    pinned: false,
    tags: ['Bible Study', 'Romans', 'Faith'],
    body: `Paul is not claiming every single event is good in isolation. He says God *weaves* all things together for good for those who love Him.\n\nApplication:\nKeep a journal of moments that didn't make sense six months ago but now look like turning points.`,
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
        note: 'Recorded in ESV because "work together for good" captures the harmony of providence so clearly. Cross-reference with Genesis 50:20.',
        createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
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
        note: 'The verdict precedes the battle. When God is for you, opposition loses its final say.',
        createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
      },
    ],
    createdAt: new Date(Date.now() - 7 * 86400000).toISOString(),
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
    return Array.isArray(parsed) ? parsed : SEED_NOTES;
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
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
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

export function createNewNote(defaultVersion: string = 'NIV'): SermonNote {
  const now = new Date().toISOString();
  return {
    id: `note-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    title: 'Untitled Sermon Note',
    speaker: '',
    series: '',
    date: now.slice(0, 10),
    body: '',
    anchors: [],
    pinned: false,
    tags: [],
    defaultVersion,
    createdAt: now,
    updatedAt: now,
  };
}

export function exportNotesAsJSON(notes: SermonNote[]): void {
  const blob = new Blob([JSON.stringify({ app: 'ScribePad', version: 1, exportedAt: new Date().toISOString(), notes }, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `scribepad-notes-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
