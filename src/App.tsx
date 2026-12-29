import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AppSettings, HighlightColor, ScriptureAnchor, SermonNote } from '@/types';
import {
  createNewNote,
  loadAppState,
  loadNotes,
  loadSettings,
  saveAppState,
  saveNotes,
  saveSettings,
} from '@/services/storage';
import { LibraryView } from '@/components/LibraryView';
import {
  NoteEditorPane,
  PendingScriptureInsert,
  buildScriptureBlockHTML,
  buildScriptureRefHTML,
} from '@/components/NoteEditorPane';
import { BibleJumpTarget, BiblePane, VerseAnnotationPayload } from '@/components/BiblePane';
import { WorkspaceTabBar } from '@/components/WorkspaceTabBar';
import {
  BibleHighlightMap,
  loadBibleHighlights,
  loadHighlightsFromDevice,
  makeHighlightKey,
  persistHighlightsLocally,
  saveBibleHighlights,
} from '@/services/bible-highlights';
import { QuickNoteOverlay } from '@/components/FloatingQuickNote';
import {
  loadNotesFromDevice,
  loadSettingsFromDevice,
  persistNotesLocally,
  persistSettingsLocally,
} from '@/services/local-device-storage';
import { hydrateOfflineBiblesFromDevice } from '@/services/offline-bible';
import {
  BibleIcon,
  NoteIcon,
  SplitHorizontalIcon,
  SwapHorizontalIcon,
  SwapIcon,
} from '@/components/icons/ScribeIcons';
import { getBookById } from '@/services/bible';
import { DailyThoughtSlide } from '@/services/daily-thoughts';
import { cn } from '@/lib/utils';

const SettingsPage = lazy(() =>
  import('@/components/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const ReaderSettingsPage = lazy(() =>
  import('@/components/ReaderSettingsPage').then((m) => ({ default: m.ReaderSettingsPage }))
);
const NoteSettingsPage = lazy(() =>
  import('@/components/NoteSettingsPage').then((m) => ({ default: m.NoteSettingsPage }))
);
const NotesPage = lazy(() =>
  import('@/components/NotesPage').then((m) => ({ default: m.NotesPage }))
);
const SearchResultsPage = lazy(() =>
  import('@/components/SearchResultsPage').then((m) => ({ default: m.SearchResultsPage }))
);
const OnboardingModal = lazy(() =>
  import('@/components/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
);
const BibleVersionsPage = lazy(() =>
  import('@/components/BibleVersionsPage').then((m) => ({ default: m.BibleVersionsPage }))
);
const CompareVersesPage = lazy(() =>
  import('@/components/CompareVersesPage').then((m) => ({ default: m.CompareVersesPage }))
);
const VerseNotesPage = lazy(() =>
  import('@/components/VerseNotesPage').then((m) => ({ default: m.VerseNotesPage }))
);
const DictionaryPage = lazy(() =>
  import('@/components/DictionaryPage').then((m) => ({ default: m.DictionaryPage }))
);

export function App() {
  const [notes, setNotes] = useState<SermonNote[]>(() => loadNotes());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [verseHighlights, setVerseHighlights] = useState<BibleHighlightMap>(() => loadBibleHighlights());
  const initialAppStateRef = useRef(loadAppState(settings.defaultVersion));

  const [activeNoteId, setActiveNoteId] = useState<string | null>(() => {
    const savedId = initialAppStateRef.current.activeNoteId;
    return savedId && notes.some((n) => n.id === savedId) ? savedId : null;
  });
  const [isBibleOpen, setIsBibleOpen] = useState<boolean>(initialAppStateRef.current.isBibleOpen);
  const [activeVersion, setActiveVersion] = useState<string>(
    initialAppStateRef.current.activeVersion || settings.defaultVersion
  );
  const [jumpTarget, setJumpTarget] = useState<BibleJumpTarget | null>(null);
  const [activeAnchorId, setActiveAnchorId] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'note' | 'bible'>('note');

  const [showSettings, setShowSettings] = useState(false);
  const [showReaderSettings, setShowReaderSettings] = useState(false);
  const [showNoteSettings, setShowNoteSettings] = useState(false);
  const [showVersionsPage, setShowVersionsPage] = useState(false);
  const [compareTarget, setCompareTarget] = useState<{
    bookId: number;
    chapter: number;
    verses: number[];
  } | null>(null);
  const [dictionaryTarget, setDictionaryTarget] = useState<{
    bookId: number;
    bookName: string;
    chapter: number;
    verse: number;
    text: string;
    version: string;
    mode?: 'global' | 'verse';
  } | null>(null);
  const [verseNotesTarget, setVerseNotesTarget] = useState<VerseAnnotationPayload | null>(null);
  const [settingsFocusProfile, setSettingsFocusProfile] = useState(false);
  const [showNotesPage, setShowNotesPage] = useState(initialAppStateRef.current.showNotesPage);
  const [searchResultsQuery, setSearchResultsQuery] = useState<string | null>(null);
  const [bibleOnlyMode, setBibleOnlyMode] = useState(initialAppStateRef.current.bibleOnlyMode);
  const [pendingBibleAnchor, setPendingBibleAnchor] = useState<{
    anchor: ScriptureAnchor;
    mode: 'quote' | 'annotate';
  } | null>(null);
  const [bibleImmersive, setBibleImmersive] = useState(false);
  const [showQuickNote, setShowQuickNote] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => {
    try {
      return !localStorage.getItem('scribepad_onboarding_done_v1');
    } catch {
      return false;
    }
  });

  const handleImmersiveChange = useCallback((immersive: boolean) => {
    setBibleImmersive(immersive);
  }, []);

  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const isResizingRef = useRef(false);

  // Sync theme class on document root
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'sepia', 'grayscale');
    if (settings.theme === 'dark') root.classList.add('dark');
    if (settings.theme === 'sepia') root.classList.add('sepia');
    if (settings.theme === 'grayscale') root.classList.add('grayscale');

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute(
        'content',
        settings.theme === 'dark'
          ? '#292623'
          : settings.theme === 'grayscale'
            ? '#f5f5f5'
            : settings.theme === 'sepia'
              ? '#f8f0df'
              : '#FBC341'
      );
    }
  }, [settings.theme]);

  // Sync global app font size (--sp-ui-scale) & global font family (--sp-app-font-family)
  useEffect(() => {
    const root = document.documentElement;
    const rawSize = settings.appFontSize ?? 16;
    const clampedSize = Math.max(13, Math.min(24, rawSize));
    root.style.setProperty('--sp-ui-scale', String(clampedSize / 16));

    const fontMap = {
      sans: 'Inter, system-ui, -apple-system, sans-serif',
      serif: 'Newsreader, Georgia, serif',
      mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
      script: '"Excalifont", cursive',
    } as const;
    const activeAppFont = settings.appFont ?? 'sans';
    root.style.setProperty('--sp-app-font-family', fontMap[activeAppFont] || fontMap.sans);
  }, [settings.appFontSize, settings.appFont]);

  // Hydrate notes, settings, and offline Bibles from Documents/ScribePad/ on Android/iOS APK
  useEffect(() => {
    loadNotesFromDevice().then((deviceNotes) => {
      if (deviceNotes && deviceNotes.length > 0) {
        setNotes(deviceNotes);
      }
    });
    loadSettingsFromDevice().then((deviceSettings) => {
      if (deviceSettings && Object.keys(deviceSettings).length > 0) {
        setSettings((prev) => ({ ...prev, ...deviceSettings }));
      }
    });
    loadHighlightsFromDevice().then((deviceHighlights) => {
      if (deviceHighlights && Object.keys(deviceHighlights).length > 0) {
        setVerseHighlights((prev) => ({ ...deviceHighlights, ...prev }));
      }
    });
    hydrateOfflineBiblesFromDevice().catch(() => {});
  }, []);

  // Persist notes locally (localStorage + native device storage when available)
  useEffect(() => {
    saveNotes(notes);
    persistNotesLocally(notes);
  }, [notes]);

  useEffect(() => {
    saveSettings(settings);
    persistSettingsLocally(settings);
  }, [settings]);

  useEffect(() => {
    saveBibleHighlights(verseHighlights);
    persistHighlightsLocally(verseHighlights);
  }, [verseHighlights]);

  // Handle widget / floating bubble deep links on launch & when resuming from background
  useEffect(() => {
    const applyAction = (action: string | null) => {
      if (!action) return;
      if (action === 'quick') {
        setShowQuickNote(true);
      } else if (action === 'new') {
        handleCreateNote();
      } else if (action === 'bible') {
        setShowQuickNote(false);
        setShowSettings(false);
        setShowReaderSettings(false);
        setShowNoteSettings(false);
        setShowVersionsPage(false);
        setShowNotesPage(false);
        setSearchResultsQuery(null);
        setBibleOnlyMode(true);
        setActiveNoteId(null);
        setPrimaryTab('bible');
      } else if (action === 'notes') {
        setShowQuickNote(false);
        setShowSettings(false);
        setShowReaderSettings(false);
        setShowNoteSettings(false);
        setShowVersionsPage(false);
        setSearchResultsQuery(null);
        setBibleOnlyMode(false);
        setActiveNoteId(null);
        setShowNotesPage(true);
      } else if (action === 'daily') {
        setShowQuickNote(false);
        setShowSettings(false);
        setShowReaderSettings(false);
        setShowNoteSettings(false);
        setShowVersionsPage(false);
        setSearchResultsQuery(null);
        setBibleOnlyMode(false);
        setShowNotesPage(false);
        setActiveNoteId(null);
      }
    };

    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const noteId = params.get('noteId');
    if (action) {
      applyAction(action);
    } else if (noteId && notes.some((n) => n.id === noteId)) {
      setActiveNoteId(noteId);
    }

    const onDeepLink = (ev: Event) => {
      const detail = (ev as CustomEvent<string>).detail;
      applyAction(detail);
    };
    window.addEventListener('scribepad-deeplink', onDeepLink);
    return () => window.removeEventListener('scribepad-deeplink', onDeepLink);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeNote = notes.find((n) => n.id === activeNoteId) || null;

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleAddCustomTag = (tag: string) => {
    const clean = tag.trim();
    if (!clean) return;
    setSettings((prev) => {
      const existing = prev.customTags || [];
      if (existing.some((t) => t.toLowerCase() === clean.toLowerCase())) return prev;
      return { ...prev, customTags: [...existing, clean] };
    });
  };

  const handleCreateNote = (initialTag?: string) => {
    const fresh = createNewNote(settings.defaultVersion);
    if (initialTag) fresh.tags = [initialTag];
    setNotes((prev) => [fresh, ...prev]);
    setActiveNoteId(fresh.id);
    setActiveVersion(settings.defaultVersion);
    setIsBibleOpen(true);
    setShowNotesPage(false);
    setShowSettings(false);
    setPrimaryTab('note');
    setCompanionOpen(false);
    setMobileTab('note');
  };

  const handleOpenNote = (noteId: string, jumpTo?: ScriptureAnchor) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    setActiveNoteId(noteId);
    setActiveVersion(jumpTo?.version || target.defaultVersion || settings.defaultVersion);
    setIsBibleOpen(true);
    setBibleOnlyMode(false);
    setShowNotesPage(false);
    setShowSettings(false);
    setShowReaderSettings(false);
    setShowNoteSettings(false);
    setBibleImmersive(false);
    setCompanionOpen(false);
    setSplitFlipped(false);
    if (jumpTo) {
      setJumpTarget({
        bookId: jumpTo.bookId,
        chapter: jumpTo.chapter,
        verses: jumpTo.verses,
        version: jumpTo.version,
        ts: Date.now(),
      });
      setActiveAnchorId(jumpTo.id);
      setPrimaryTab('bible');
      setMobileTab('bible');
    } else {
      setActiveAnchorId(null);
      setPrimaryTab('note');
      setMobileTab('note');
    }
  };

  const handleUpdateNote = (updated: SermonNote) => {
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
  };

  const handleDeleteNote = (noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    if (activeNoteId === noteId) {
      setActiveNoteId(null);
    }
  };

  const [bottomSplitRatio, setBottomSplitRatio] = useState<number>(
    initialAppStateRef.current.bottomSplitRatio
  );
  const [primaryTab, setPrimaryTab] = useState<'note' | 'bible'>(
    initialAppStateRef.current.primaryTab
  );
  const [companionOpen, setCompanionOpen] = useState<boolean>(
    initialAppStateRef.current.companionOpen
  );
  const [splitFlipped, setSplitFlipped] = useState<boolean>(
    initialAppStateRef.current.splitFlipped
  );
  const [showSplitSwap, setShowSplitSwap] = useState(false);
  const suppressCenterClickRef = useRef(false);

  // Persist app navigation & split state in localStorage so closing/reopening resumes seamlessly
  useEffect(() => {
    saveAppState({
      activeNoteId,
      isBibleOpen,
      activeVersion,
      showNotesPage,
      bibleOnlyMode,
      primaryTab,
      companionOpen,
      bottomSplitRatio,
      splitFlipped,
    });
  }, [
    activeNoteId,
    isBibleOpen,
    activeVersion,
    showNotesPage,
    bibleOnlyMode,
    primaryTab,
    companionOpen,
    bottomSplitRatio,
    splitFlipped,
  ]);
  const [pendingInsert, setPendingInsert] = useState<PendingScriptureInsert | null>(null);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);

  const [isSideBySide, setIsSideBySide] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.innerWidth >= 768 || (window.innerWidth > window.innerHeight && window.innerWidth >= 560)
      : true
  );

  // Native Android back button / gesture handler: pop in-app overlays & pages before exiting on Home
  useEffect(() => {
    const handleBack = (): boolean => {
      // Allow nested overlays (e.g. carousels/sheets) to intercept first
      const ev = new CustomEvent('scribepad-back', { cancelable: true });
      if (!window.dispatchEvent(ev)) {
        return true;
      }

      if (showQuickNote) {
        setShowQuickNote(false);
        return true;
      }
      if (showOnboarding) {
        try {
          localStorage.setItem('scribepad_onboarding_done_v1', '1');
        } catch {
          // ignore
        }
        setShowOnboarding(false);
        return true;
      }
      if (showVersionsPage) {
        setShowVersionsPage(false);
        return true;
      }
      if (searchResultsQuery !== null) {
        setSearchResultsQuery(null);
        return true;
      }
      if (verseNotesTarget) {
        setVerseNotesTarget(null);
        return true;
      }
      if (compareTarget) {
        setCompareTarget(null);
        return true;
      }
      if (showNoteSettings) {
        setShowNoteSettings(false);
        return true;
      }
      if (showReaderSettings) {
        setShowReaderSettings(false);
        return true;
      }
      if (showSettings) {
        setShowSettings(false);
        setSettingsFocusProfile(false);
        return true;
      }
      if (pendingBibleAnchor) {
        setPendingBibleAnchor(null);
        setShowNotesPage(false);
        setBibleOnlyMode(true);
        return true;
      }
      if (activeNoteId) {
        if (!isSideBySide && companionOpen) {
          setCompanionOpen(false);
          setBibleImmersive(false);
          return true;
        }
        if (!isSideBySide && primaryTab === 'bible') {
          setPrimaryTab('note');
          setBibleImmersive(false);
          return true;
        }
        setActiveNoteId(null);
        setBibleOnlyMode(false);
        setShowNotesPage(true);
        setBibleImmersive(false);
        return true;
      }
      if (bibleOnlyMode) {
        setBibleOnlyMode(false);
        setBibleImmersive(false);
        return true;
      }
      if (showNotesPage) {
        setShowNotesPage(false);
        return true;
      }
      return false;
    };

    (window as unknown as { __scribepadHandleBack?: () => boolean }).__scribepadHandleBack = handleBack;
    return () => {
      delete (window as unknown as { __scribepadHandleBack?: () => boolean }).__scribepadHandleBack;
    };
  }, [
    showQuickNote,
    showOnboarding,
    showVersionsPage,
    searchResultsQuery,
    verseNotesTarget,
    compareTarget,
    showNoteSettings,
    showReaderSettings,
    showSettings,
    pendingBibleAnchor,
    activeNoteId,
    isSideBySide,
    companionOpen,
    primaryTab,
    bibleOnlyMode,
    showNotesPage,
  ]);

  const handleCreateAnchorFromBible = (payload: {
    reference: string;
    bookId: number;
    bookName: string;
    chapter: number;
    verses: number[];
    version: string;
    textSnapshot: string;
    color: HighlightColor;
    mode: 'quote' | 'annotate';
  }) => {
    const { mode, ...anchorData } = payload;
    const newAnchor: ScriptureAnchor = {
      id: `anchor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...anchorData,
      note: '',
      createdAt: new Date().toISOString(),
    };

    // If no active note is open (Bible-first flow), ask the user which note to add this to
    if (!activeNote) {
      setPendingBibleAnchor({ anchor: newAnchor, mode });
      setBibleOnlyMode(false);
      setBibleImmersive(false);
      setShowNotesPage(true);
      return;
    }

    const snippet =
      mode === 'quote'
        ? buildScriptureBlockHTML(newAnchor)
        : buildScriptureRefHTML(newAnchor);

    // Save anchor immediately; NoteEditorPane inserts snippet at exact cursor (Annotate) or new line (Quote)
    const updated: SermonNote = {
      ...activeNote,
      anchors: [...activeNote.anchors, newAnchor],
      updatedAt: new Date().toISOString(),
    };
    handleUpdateNote(updated);
    setActiveAnchorId(newAnchor.id);
    setPendingInsert({ id: Date.now(), html: snippet, mode });

    // Seamless flow in portrait:
    // - From Bible tab: open Note pane underneath so user can keep typing immediately
    // - From Note tab: minimize Bible pane after annotating so Note has full screen
    if (!isSideBySide) {
      if (primaryTab === 'bible') {
        setCompanionOpen(true);
      } else if (mode === 'annotate') {
        setCompanionOpen(false);
      }
    }
  };

  const applyPendingAnchorToNote = (targetNoteId: string, initialTag?: string) => {
    if (!pendingBibleAnchor) return;
    const { anchor, mode } = pendingBibleAnchor;
    const snippet =
      mode === 'quote' ? buildScriptureBlockHTML(anchor) : buildScriptureRefHTML(anchor);

    if (targetNoteId === 'NEW') {
      const fresh = createNewNote(anchor.version || settings.defaultVersion);
      if (initialTag) fresh.tags = [initialTag];
      fresh.title = anchor.reference;
      fresh.anchors = [anchor];
      fresh.richContent = snippet;
      fresh.body = mode === 'quote' ? anchor.textSnapshot : anchor.reference;
      setNotes((prev) => [fresh, ...prev]);
      setActiveNoteId(fresh.id);
      setActiveVersion(anchor.version);
      setActiveAnchorId(anchor.id);
      setIsBibleOpen(true);
      setBibleOnlyMode(false);
      setShowNotesPage(false);
      setPendingBibleAnchor(null);
      setPrimaryTab('note');
      setCompanionOpen(false);
      return;
    }

    setNotes((prev) =>
      prev.map((n) =>
        n.id === targetNoteId
          ? {
              ...n,
              anchors: [...n.anchors, anchor],
              richContent: `${n.richContent || ''}${snippet}`,
              updatedAt: new Date().toISOString(),
            }
          : n
      )
    );
    setActiveNoteId(targetNoteId);
    setActiveVersion(anchor.version);
    setActiveAnchorId(anchor.id);
    setIsBibleOpen(true);
    setBibleOnlyMode(false);
    setShowNotesPage(false);
    setPendingBibleAnchor(null);
    setPrimaryTab('note');
    setCompanionOpen(false);
  };

  const handleJumpToScripture = (target: {
    bookId: number;
    chapter: number;
    verses: number[];
    version: string;
  }) => {
    setIsBibleOpen(true);
    setActiveVersion(target.version.toUpperCase());
    setJumpTarget({ ...target, ts: Date.now() });
    if (!isSideBySide) {
      setPrimaryTab('note');
      setCompanionOpen(true);
    }
  };

  const handleSaveQuickAnchor = (
    targetNoteId: string | 'NEW',
    anchor: ScriptureAnchor,
    titleIfNew: string
  ) => {
    const snippet = buildScriptureBlockHTML(anchor);
    if (targetNoteId === 'NEW') {
      const fresh = createNewNote(anchor.version);
      fresh.title = titleIfNew;
      fresh.anchors = [anchor];
      fresh.richContent = `${snippet}${anchor.note ? `<p>${anchor.note}</p>` : ''}`;
      fresh.body = anchor.note || anchor.reference;
      setNotes((prev) => [fresh, ...prev]);
      setActiveNoteId(fresh.id);
      setActiveVersion(anchor.version);
      setIsBibleOpen(true);
      setActiveAnchorId(anchor.id);
      setPrimaryTab('note');
      setCompanionOpen(false);
      return;
    }

    setNotes((prev) =>
      prev.map((n) =>
        n.id === targetNoteId
          ? {
              ...n,
              anchors: [...n.anchors, anchor],
              richContent: `${n.richContent || ''}${snippet}${anchor.note ? `<p>${anchor.note}</p>` : ''}`,
              updatedAt: new Date().toISOString(),
            }
          : n
      )
    );
    setActiveNoteId(targetNoteId);
    setActiveAnchorId(anchor.id);
    setActiveVersion(anchor.version);
    setIsBibleOpen(true);
    setPrimaryTab('note');
    setCompanionOpen(false);
  };

  // React to resize / phone orientation change (landscape => side-by-side)
  useEffect(() => {
    const updateLayout = () => {
      const side =
        window.innerWidth >= 768 ||
        (window.innerWidth > window.innerHeight && window.innerWidth >= 560);
      setIsSideBySide(side);
    };
    updateLayout();
    window.addEventListener('resize', updateLayout);
    window.addEventListener('orientationchange', updateLayout);
    return () => {
      window.removeEventListener('resize', updateLayout);
      window.removeEventListener('orientationchange', updateLayout);
    };
  }, []);

  // Reset and auto-dismiss the popped-up split swap button when closing split, pressing Escape, or tapping elsewhere
  useEffect(() => {
    if (!companionOpen && !isBibleOpen) {
      setShowSplitSwap(false);
    }
  }, [companionOpen, isBibleOpen, isSideBySide]);

  useEffect(() => {
    if (!showSplitSwap) return;
    const onPointerDownOutside = (ev: PointerEvent) => {
      const target = ev.target as HTMLElement | null;
      if (!target?.closest('[data-split-divider-root="true"]')) {
        setShowSplitSwap(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setShowSplitSwap(false);
      }
    };
    window.addEventListener('pointerdown', onPointerDownOutside, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDownOutside, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showSplitSwap]);

  // Drag-to-resize split divider (vertical in side-by-side, horizontal in portrait bottom sheet)
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('[data-split-swap-action="true"]')) return;
    const startedOnCenter = Boolean(
      (e.target as HTMLElement).closest('[data-split-center-point="true"]')
    );
    if (!startedOnCenter) {
      e.preventDefault();
    }
    const startX = e.clientX;
    const startY = e.clientY;
    let didDrag = false;
    isResizingRef.current = false;

    const onMove = (ev: PointerEvent) => {
      if (!didDrag) {
        if (Math.hypot(ev.clientX - startX, ev.clientY - startY) <= 6) return;
        didDrag = true;
        isResizingRef.current = true;
        suppressCenterClickRef.current = true;
        setShowSplitSwap(false);
      }
      if (!splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (isSideBySide) {
        const ratio = (ev.clientX - rect.left) / rect.width;
        const clamped = Math.max(0.3, Math.min(0.7, ratio));
        updateSettings({ splitRatio: clamped });
      } else {
        const ratio = (ev.clientY - rect.top) / rect.height;
        const clamped = Math.max(0.24, Math.min(0.76, ratio));
        setBottomSplitRatio(clamped);
      }
    };

    const onUp = () => {
      isResizingRef.current = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (didDrag) {
        window.setTimeout(() => {
          suppressCenterClickRef.current = false;
        }, 0);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // Seamless left/right touch swipe across Note/Notes ⇄ Bible ⇄ Study
  const handleSwipeStart = (
    e: React.TouchEvent<HTMLDivElement>,
    allowWhenSplitLayout = false
  ) => {
    if (!allowWhenSplitLayout && (isSideBySide || companionOpen)) return;
    if (e.touches.length !== 1) {
      swipeStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const hScroll = target?.closest('.overflow-x-auto, .overflow-x-scroll') as HTMLElement | null;
    if (
      !target ||
      target.closest(
        'input, textarea, select, dialog, [role="dialog"], [role="slider"], .openseadragon-container, [data-no-tab-swipe="true"]'
      ) ||
      (hScroll && hScroll.scrollWidth > hScroll.clientWidth + 4)
    ) {
      swipeStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    swipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleSwipeEnd = (
    e: React.TouchEvent<HTMLDivElement>,
    currentTab: 'note' | 'bible' | 'study',
    allowWhenSplitLayout = false
  ) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start) return;
    if (!allowWhenSplitLayout && (isSideBySide || companionOpen)) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.35) return;

    if (dx < 0) {
      // Swipe left: Note/Notes -> Bible -> Study
      if (currentTab === 'note') {
        setIsBibleOpen(true);
        if (activeNote) {
          setPrimaryTab('bible');
        } else {
          setPendingBibleAnchor(null);
          handleOpenBibleDirect();
        }
      } else if (currentTab === 'bible') {
        handleOpenSyncedStudy();
      }
    } else {
      // Swipe right: Study -> Bible -> Note/Notes
      if (currentTab === 'study') {
        setIsBibleOpen(true);
        setDictionaryTarget(null);
        if (activeNote) {
          setPrimaryTab('bible');
          setCompanionOpen(false);
          setSplitFlipped(false);
        } else {
          setBibleOnlyMode(true);
        }
      } else if (currentTab === 'bible') {
        if (activeNote) {
          setPrimaryTab('note');
        } else {
          setBibleOnlyMode(false);
          setBibleImmersive(false);
          setShowNotesPage(true);
        }
      }
    }
  };

  // Toggle Bible pane (side-by-side on landscape/desktop, bottom split on portrait)
  const handleToggleBiblePane = () => {
    if (isSideBySide) {
      setIsBibleOpen((v) => !v);
      return;
    }
    if (primaryTab === 'note') {
      setIsBibleOpen(true);
      setCompanionOpen((v) => !v);
    } else {
      setCompanionOpen((v) => !v);
    }
  };

  const renderBiblePane = () => (
    <BiblePane
      activeVersion={activeVersion}
      onVersionChange={(v) => {
        setJumpTarget(null);
        setActiveVersion(v);
        if (activeNote) handleUpdateNote({ ...activeNote, defaultVersion: v });
      }}
      onJumpConsumed={() => setJumpTarget(null)}
      existingAnchors={activeNote?.anchors || []}
      allNotes={notes}
      verseHighlights={verseHighlights}
      jumpTarget={jumpTarget}
      fontSize={settings.fontSize}
      theme={settings.theme}
      readerFont={settings.readerFont}
      readerFontWeight={settings.readerFontWeight ?? 400}
      readerLineHeight={settings.readerLineHeight ?? 1.8}
      readerAlign={settings.readerAlign}
      readerBrightness={settings.readerBrightness}
      onOpenReaderSettings={() => {
        setBibleImmersive(false);
        setShowReaderSettings(true);
      }}
      onOpenVersionsPage={() => {
        setBibleImmersive(false);
        setShowVersionsPage(true);
      }}
      onUpdatePrefs={(patch) => updateSettings(patch)}
      isNoteSplitOpen={isSideBySide ? true : primaryTab === 'bible' && companionOpen}
      onToggleNoteSplit={
        !isSideBySide && primaryTab === 'bible' ? () => setCompanionOpen((v) => !v) : undefined
      }
      onCreateAnchor={handleCreateAnchorFromBible}
      onApplyVerseHighlight={({ version, bookId, chapter, verses, color }) => {
        setVerseHighlights((prev) => {
          const next = { ...prev };
          verses.forEach((v) => {
            next[makeHighlightKey(version, bookId, chapter, v)] = color;
          });
          return next;
        });
      }}
      onOpenVerseNotes={(payload) => {
        setBibleImmersive(false);
        if (payload.matches.length === 1) {
          const { note: targetNote, anchor } = payload.matches[0];
          setActiveNoteId(targetNote.id);
          setActiveAnchorId(anchor.id);
          setActiveVersion(anchor.version || activeVersion);
          setBibleOnlyMode(false);
          setShowNotesPage(false);
          setPrimaryTab('note');
          setCompanionOpen(false);
        } else {
          setVerseNotesTarget(payload);
        }
      }}
      onSelectExistingAnchor={(id) => {
        setActiveAnchorId(id);
        if (!isSideBySide) setCompanionOpen(true);
      }}
      onRemoveHighlight={({ bookId, chapter, verses, version }) => {
        setVerseHighlights((prev) => {
          const next = { ...prev };
          verses.forEach((v) => {
            delete next[makeHighlightKey(version, bookId, chapter, v)];
          });
          return next;
        });
      }}
      onCompareVerses={(target) => {
        setBibleImmersive(false);
        setCompareTarget(target);
      }}
      onOpenDictionary={(target) => {
        setBibleImmersive(false);
        setDictionaryTarget(target);
      }}
      onImmersiveChange={handleImmersiveChange}
      onClose={() => {
        if (isSideBySide) {
          setIsBibleOpen(false);
        } else if (primaryTab === 'note') {
          setCompanionOpen(false);
        } else {
          setPrimaryTab('note');
          setCompanionOpen(false);
        }
      }}
    />
  );

  const renderNotePane = () =>
    activeNote ? (
      <NoteEditorPane
        note={activeNote}
        allNotes={notes}
        isBibleOpen={isSideBySide ? isBibleOpen : primaryTab === 'note' ? companionOpen : true}
        activeAnchorId={activeAnchorId}
        autoDetectRefs={settings.autoDetectRefs}
        fontSize={settings.noteFontSize ?? 16}
        noteLineHeight={settings.noteLineHeight ?? 1.7}
        noteFont={settings.noteFont ?? 'sans'}
        voiceEngine={settings.voiceEngine ?? 'native'}
        offlineSpeechModel={settings.offlineSpeechModel}
        speechLocale={settings.speechLocale}
        pendingInsert={pendingInsert}
        onInsertConsumed={() => setPendingInsert(null)}
        customTags={settings.customTags}
        onAddCustomTag={handleAddCustomTag}
        onBack={() => {
          setActiveNoteId(null);
          setBibleOnlyMode(false);
          setShowNotesPage(true);
          setBibleImmersive(false);
        }}
        onToggleBible={handleToggleBiblePane}
        onOpenNoteSettings={() => {
          setBibleImmersive(false);
          setShowNoteSettings(true);
        }}
        onUpdateNote={handleUpdateNote}
        onDeleteNote={handleDeleteNote}
        onOpenNoteById={(id) => handleOpenNote(id)}
        onJumpToScripture={handleJumpToScripture}
      />
    ) : null;

  const topPaneIsNote = primaryTab === 'note' ? !splitFlipped : splitFlipped;
  const leftPaneIsBible = !splitFlipped;

  const handleOpenBibleDirect = () => {
    // Remember active note if one is already open; otherwise open standalone Bible-only mode
    setShowNotesPage(false);
    setShowSettings(false);
    setShowReaderSettings(false);
    setShowNoteSettings(false);
    setBibleImmersive(false);
    setPendingBibleAnchor(null);
    if (activeNote) {
      setIsBibleOpen(true);
      setPrimaryTab('bible');
      setCompanionOpen(false);
    } else {
      setActiveVersion(settings.defaultVersion);
      setIsBibleOpen(true);
      setBibleOnlyMode(true);
      setPrimaryTab('bible');
      setCompanionOpen(false);
    }
  };

  const handleOpenNotesDirect = () => {
    setActiveNoteId(null);
    setBibleOnlyMode(false);
    setPendingBibleAnchor(null);
    setShowSettings(false);
    setShowReaderSettings(false);
    setShowNoteSettings(false);
    setShowNotesPage(true);
    setBibleImmersive(false);
  };

  const handleOpenSyncedStudy = () => {
    setBibleImmersive(false);
    setPendingBibleAnchor(null);
    let bId = 43;
    let ch = 3;
    let v = 16;
    try {
      const raw = localStorage.getItem('scribepad_bible_pos_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.bookId === 'number' && parsed.bookId >= 1 && parsed.bookId <= 66) {
          bId = parsed.bookId;
          ch = typeof parsed?.chapter === 'number' && parsed.chapter >= 1 ? parsed.chapter : 1;
          v = typeof parsed?.verse === 'number' && parsed.verse >= 1 ? parsed.verse : 1;
        }
      }
    } catch {
      // default John 3:16
    }
    const bk = getBookById(bId);
    setDictionaryTarget({
      bookId: bk.id,
      bookName: bk.name,
      chapter: ch,
      verse: v,
      text: '',
      version: activeVersion,
      mode: 'global',
    });
  };

  const pageFallback = (
    <div className="flex-1 flex items-center justify-center bg-background text-xs text-muted-foreground">
      Loading…
    </div>
  );

  return (
    <div className="h-screen w-screen overflow-hidden bg-background text-foreground flex flex-col pt-[env(safe-area-inset-top,0px)] pb-[env(safe-area-inset-bottom,0px)]">
      {showVersionsPage ? (
        <div className="flex-1 overflow-y-auto">
          <Suspense fallback={pageFallback}>
            <BibleVersionsPage
              activeVersion={activeVersion}
              onSelectVersion={(v) => {
                setJumpTarget(null);
                setActiveVersion(v);
                if (activeNote) handleUpdateNote({ ...activeNote, defaultVersion: v });
              }}
              onBack={() => setShowVersionsPage(false)}
            />
          </Suspense>
        </div>
      ) : searchResultsQuery !== null ? (
        <div className="flex-1 overflow-y-auto">
          <Suspense fallback={pageFallback}>
            <SearchResultsPage
              initialQuery={searchResultsQuery}
              notes={notes}
              activeVersion={activeVersion}
              onBack={() => setSearchResultsQuery(null)}
              onOpenNote={(noteId) => {
                setSearchResultsQuery(null);
                setShowNotesPage(false);
                setBibleOnlyMode(false);
                handleOpenNote(noteId);
              }}
              onJumpToBible={(target) => {
                setSearchResultsQuery(null);
                setShowNotesPage(false);
                setJumpTarget({ ...target, ts: Date.now() });
                setIsBibleOpen(true);
                if (activeNote) {
                  setPrimaryTab('bible');
                  setCompanionOpen(false);
                } else {
                  setBibleOnlyMode(true);
                }
              }}
            />
          </Suspense>
        </div>
      ) : verseNotesTarget ? (
        <div className="flex-1 overflow-y-auto">
          <Suspense fallback={pageFallback}>
            <VerseNotesPage
              reference={verseNotesTarget.reference}
              version={verseNotesTarget.version}
              verseNumber={verseNotesTarget.verseNumber}
              verseText={verseNotesTarget.verseText}
              highlightColor={verseNotesTarget.highlightColor}
              readerFont={settings.readerFont}
              readerFontWeight={settings.readerFontWeight ?? 400}
              fontSize={settings.fontSize}
              matches={verseNotesTarget.matches}
              onOpenNoteAtAnchor={(noteId, anchorId) => {
                setVerseNotesTarget(null);
                setActiveNoteId(noteId);
                setActiveAnchorId(anchorId);
                setBibleOnlyMode(false);
                setShowNotesPage(false);
                setPrimaryTab('note');
                setCompanionOpen(false);
              }}
              onBack={() => setVerseNotesTarget(null)}
            />
          </Suspense>
        </div>
      ) : compareTarget ? (
        <div className="flex-1 overflow-y-auto">
          <Suspense fallback={pageFallback}>
            <CompareVersesPage
              bookId={compareTarget.bookId}
              chapter={compareTarget.chapter}
              verses={compareTarget.verses}
              activeVersion={activeVersion}
              fontSize={settings.fontSize}
              readerFont={settings.readerFont}
              readerFontWeight={settings.readerFontWeight ?? 400}
              readerLineHeight={settings.readerLineHeight ?? 1.75}
              onSelectVersionAndJump={(ver) => {
                const target = compareTarget;
                setActiveVersion(ver);
                if (activeNote) handleUpdateNote({ ...activeNote, defaultVersion: ver });
                setJumpTarget({
                  bookId: target.bookId,
                  chapter: target.chapter,
                  verses: target.verses,
                  version: ver,
                  ts: Date.now(),
                });
                setIsBibleOpen(true);
                if (activeNote) {
                  setPrimaryTab('bible');
                  setCompanionOpen(false);
                } else {
                  setBibleOnlyMode(true);
                }
                setCompareTarget(null);
              }}
              onBack={() => setCompareTarget(null)}
            />
          </Suspense>
        </div>
      ) : dictionaryTarget ? (
        <div
          className="flex-1 flex flex-col overflow-hidden"
          onTouchStart={
            (dictionaryTarget.mode || 'global') === 'global'
              ? (e) => handleSwipeStart(e, true)
              : undefined
          }
          onTouchEnd={
            (dictionaryTarget.mode || 'global') === 'global'
              ? (e) => handleSwipeEnd(e, 'study', true)
              : undefined
          }
          onTouchCancel={() => {
            swipeStartRef.current = null;
          }}
        >
          {(dictionaryTarget.mode || 'global') === 'global' && (
            <WorkspaceTabBar
              activeTab="study"
              noteLabel={activeNote ? 'Note' : 'Notes'}
              bibleVersion={activeVersion}
              onSelectNote={() => {
                setDictionaryTarget(null);
                if (activeNote) {
                  setPrimaryTab('note');
                  setCompanionOpen(false);
                  setSplitFlipped(false);
                  setBibleImmersive(false);
                } else {
                  setBibleOnlyMode(false);
                  setBibleImmersive(false);
                  setShowNotesPage(true);
                }
              }}
              onSelectBible={() => {
                setIsBibleOpen(true);
                setDictionaryTarget(null);
                if (activeNote) {
                  setPrimaryTab('bible');
                  setCompanionOpen(false);
                  setSplitFlipped(false);
                } else {
                  setBibleOnlyMode(true);
                }
              }}
              onSelectStudy={() => {
                /* already on Study */
              }}
            />
          )}
          <div className="flex-1 overflow-y-auto">
            <Suspense fallback={pageFallback}>
              <DictionaryPage
                initialVerse={dictionaryTarget}
                mode={dictionaryTarget.mode || 'global'}
                embedded={(dictionaryTarget.mode || 'global') === 'global'}
                studyLayout={settings.studyPassageLayout || 'stack'}
                allNotes={notes}
                activeNoteTitle={activeNote?.title || null}
                onBack={() => setDictionaryTarget(null)}
                onOpenVerse={({ bookId, chapter, verse }) => {
                  const ver = dictionaryTarget.version || activeVersion;
                  setJumpTarget({
                    bookId,
                    chapter,
                    verses: [verse],
                    version: ver,
                    ts: Date.now(),
                  });
                  setIsBibleOpen(true);
                  if (activeNote) {
                    setPrimaryTab('bible');
                    setCompanionOpen(false);
                  } else {
                    setBibleOnlyMode(true);
                  }
                  setDictionaryTarget(null);
                }}
                onOpenNote={(noteId, anchorId) => {
                  setDictionaryTarget(null);
                  setShowNotesPage(false);
                  setBibleOnlyMode(false);
                  setActiveNoteId(noteId);
                  if (anchorId) setActiveAnchorId(anchorId);
                  setPrimaryTab('note');
                  setCompanionOpen(false);
                }}
                onOpenActiveNote={() => {
                  setDictionaryTarget(null);
                  setShowNotesPage(false);
                  setBibleOnlyMode(false);
                  setPrimaryTab('note');
                  setCompanionOpen(false);
                }}
                onInsertDefinition={({ topic, source, text, passageLabel }) => {
                  const safeTopic = topic.replace(/</g, '&lt;').replace(/>/g, '&gt;');
                  const safeSource = source.replace(/</g, '&lt;').replace(/>/g, '&gt;');
                  const safeText = text.replace(/</g, '&lt;').replace(/>/g, '&gt;');
                  const snippetHtml = `<blockquote><strong>${safeTopic} (${safeSource}):</strong> ${safeText}</blockquote><p><br></p>`;
                  const plainLine = `${topic} (${source}): ${text}`;

                  if (activeNote) {
                    const existingRich =
                      activeNote.richContent && activeNote.richContent.trim().length > 0
                        ? activeNote.richContent
                        : activeNote.body.trim()
                          ? activeNote.body
                              .split('\n')
                              .filter((l) => l.trim())
                              .map((l) => `<p>${l.replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`)
                              .join('')
                          : '';
                    handleUpdateNote({
                      ...activeNote,
                      richContent: `${existingRich}${snippetHtml}`,
                      body: activeNote.body ? `${activeNote.body}\n\n${plainLine}` : plainLine,
                      updatedAt: new Date().toISOString(),
                    });
                    return activeNote.title || 'Untitled Note';
                  }

                  // If no note is open, create a dedicated Study note seamlessly for the currently active passage
                  const fresh = createNewNote(dictionaryTarget.version || settings.defaultVersion);
                  fresh.title = `${passageLabel || `${dictionaryTarget.bookName} ${dictionaryTarget.chapter}:${dictionaryTarget.verse}`} Study`;
                  fresh.tags = ['Bible Study'];
                  fresh.richContent = snippetHtml;
                  fresh.body = plainLine;
                  setNotes((prev) => [fresh, ...prev]);
                  setActiveNoteId(fresh.id);
                  setActiveVersion(fresh.defaultVersion);
                  setIsBibleOpen(true);
                  return fresh.title;
                }}
              />
            </Suspense>
          </div>
        </div>
      ) : showNoteSettings ? (
        <div className="flex-1 overflow-y-auto">
          <Suspense fallback={pageFallback}>
            <NoteSettingsPage
              settings={settings}
              backLabel={showSettings ? 'Settings' : 'Note'}
              onUpdate={updateSettings}
              onBack={() => setShowNoteSettings(false)}
            />
          </Suspense>
        </div>
      ) : showReaderSettings ? (
        <div className="flex-1 overflow-y-auto">
          <Suspense fallback={pageFallback}>
            <ReaderSettingsPage
              settings={settings}
              activeVersion={activeVersion}
              backLabel={showSettings ? 'Settings' : 'Bible'}
              onVersionChange={(v) => {
                setActiveVersion(v);
                if (activeNote) handleUpdateNote({ ...activeNote, defaultVersion: v });
              }}
              onOpenVersionsPage={() => setShowVersionsPage(true)}
              onUpdate={updateSettings}
              onBack={() => setShowReaderSettings(false)}
            />
          </Suspense>
        </div>
      ) : showSettings ? (
        <div className="flex-1 overflow-y-auto">
          <Suspense fallback={pageFallback}>
            <SettingsPage
              settings={settings}
              notes={notes}
              focusProfile={settingsFocusProfile}
              onBack={() => {
                setShowSettings(false);
                setSettingsFocusProfile(false);
              }}
              onUpdate={updateSettings}
              onImportNotes={(imported) => {
                setNotes(imported);
                saveNotes(imported);
                persistNotesLocally(imported);
              }}
              onReplayOnboarding={() => {
                setShowSettings(false);
                setShowOnboarding(true);
              }}
              onOpenReaderSettings={() => setShowReaderSettings(true)}
              onOpenNoteSettings={() => setShowNoteSettings(true)}
            />
          </Suspense>
        </div>
      ) : !activeNote && showNotesPage ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          <WorkspaceTabBar
            activeTab="note"
            noteLabel="Notes"
            bibleVersion={activeVersion}
            onSelectNote={() => {
              /* already on Notes */
            }}
            onSelectBible={() => {
              setPendingBibleAnchor(null);
              handleOpenBibleDirect();
            }}
            onSelectStudy={handleOpenSyncedStudy}
          />
          <div
            className="flex-1 overflow-y-auto"
            onTouchStart={(e) => handleSwipeStart(e, true)}
            onTouchEnd={(e) => handleSwipeEnd(e, 'note', true)}
            onTouchCancel={() => {
              swipeStartRef.current = null;
            }}
          >
            <Suspense fallback={pageFallback}>
              <NotesPage
                notes={notes}
                viewMode={settings.homeViewMode}
                customTags={settings.customTags}
                pendingAnchorLabel={
                  pendingBibleAnchor
                    ? `${pendingBibleAnchor.anchor.reference} (${pendingBibleAnchor.anchor.version})`
                    : null
                }
                pendingAnchorMode={pendingBibleAnchor?.mode}
                onCancelPicker={() => {
                  setPendingBibleAnchor(null);
                  setShowNotesPage(false);
                  setBibleOnlyMode(true);
                }}
                onChangeViewMode={(mode) => updateSettings({ homeViewMode: mode })}
                onAddCustomTag={handleAddCustomTag}
                onCreateNote={(initialTag) => {
                  if (pendingBibleAnchor) {
                    applyPendingAnchorToNote('NEW', initialTag);
                  } else {
                    handleCreateNote(initialTag);
                  }
                }}
                onOpenNote={(noteId) => {
                  if (pendingBibleAnchor) {
                    applyPendingAnchorToNote(noteId);
                  } else {
                    setShowNotesPage(false);
                    setBibleOnlyMode(false);
                    handleOpenNote(noteId);
                  }
                }}
                onDeleteNotes={(ids) => {
                  const idSet = new Set(ids);
                  setNotes((prev) => prev.filter((n) => !idSet.has(n.id)));
                  if (activeNoteId && idSet.has(activeNoteId)) {
                    setActiveNoteId(null);
                  }
                }}
                onOpenHome={() => {
                  setPendingBibleAnchor(null);
                  setShowNotesPage(false);
                  setBibleOnlyMode(false);
                  setActiveNoteId(null);
                }}
                onOpenBible={handleOpenBibleDirect}
                onOpenSettings={() => {
                  setSettingsFocusProfile(false);
                  setShowSettings(true);
                }}
                onSubmitSearch={(q) => setSearchResultsQuery(q)}
              />
            </Suspense>
          </div>
        </div>
      ) : !activeNote && bibleOnlyMode ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Dynamic Workspace Switcher: only active tab shows label */}
          <WorkspaceTabBar
            activeTab="bible"
            noteLabel="Notes"
            bibleVersion={activeVersion}
            onSelectNote={() => {
              setBibleOnlyMode(false);
              setBibleImmersive(false);
              setShowNotesPage(true);
            }}
            onSelectBible={() => {
              /* already on Bible */
            }}
            onSelectStudy={handleOpenSyncedStudy}
          />
          <div
            className="flex-1 overflow-hidden"
            onTouchStart={(e) => handleSwipeStart(e, true)}
            onTouchEnd={(e) => handleSwipeEnd(e, 'bible', true)}
            onTouchCancel={() => {
              swipeStartRef.current = null;
            }}
          >
            {renderBiblePane()}
          </div>
        </div>
      ) : !activeNote ? (
        <div className="flex-1 overflow-y-auto">
          <LibraryView
            notes={notes}
            userName={settings.userName}
            homeViewMode={settings.homeViewMode}
            onChangeViewMode={(mode) => updateSettings({ homeViewMode: mode })}
            onCreateNote={() => handleCreateNote()}
            onCreateNoteFromThought={(slide: DailyThoughtSlide, date: string) => {
              const fresh = createNewNote(settings.defaultVersion);
              fresh.title = slide.title || slide.category;
              fresh.series = slide.category;
              fresh.date = date;
              fresh.richContent = `<blockquote>${slide.text}</blockquote><p><br></p>`;
              fresh.body = slide.text;
              setNotes((prev) => [fresh, ...prev]);
              setActiveNoteId(fresh.id);
              setActiveVersion(settings.defaultVersion);
              setIsBibleOpen(true);
              setShowNotesPage(false);
              setPrimaryTab('note');
              setCompanionOpen(false);
            }}
            onOpenNote={(noteId, jumpTo) => {
              setShowNotesPage(false);
              handleOpenNote(noteId, jumpTo);
            }}
            onOpenBible={handleOpenBibleDirect}
            onOpenNotes={handleOpenNotesDirect}
            onOpenProfile={() => {
              setSettingsFocusProfile(true);
              setShowSettings(true);
            }}
            onOpenSettings={() => {
              setSettingsFocusProfile(false);
              setShowSettings(true);
            }}
            onSubmitSearch={(q) => setSearchResultsQuery(q)}
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Portrait Mode Dynamic 3-Tab Switcher (Note | Bible | Study) + Split Icon Button */}
          {!isSideBySide && (
            <WorkspaceTabBar
              activeTab={primaryTab}
              noteLabel="Note"
              bibleVersion={activeVersion}
              showSplit
              splitActive={companionOpen}
              onSelectNote={() => {
                setPrimaryTab('note');
                setCompanionOpen(false);
                setSplitFlipped(false);
                setBibleImmersive(false);
              }}
              onSelectBible={() => {
                setIsBibleOpen(true);
                setPrimaryTab('bible');
                setCompanionOpen(false);
                setSplitFlipped(false);
              }}
              onSelectStudy={handleOpenSyncedStudy}
              onToggleSplit={() => {
                setIsBibleOpen(true);
                setBibleImmersive(false);
                setCompanionOpen((v) => !v);
              }}
            />
          )}

          {/* Split Container: Side-by-Side (Landscape / Desktop) OR Sliding Track / Resizable Bottom Pane (Portrait) */}
          <div
            ref={splitContainerRef}
            onTouchStart={(e) => handleSwipeStart(e)}
            onTouchEnd={(e) => handleSwipeEnd(e, primaryTab)}
            onTouchCancel={() => {
              swipeStartRef.current = null;
            }}
            className={cn(
              'flex-1 flex overflow-hidden relative',
              isSideBySide ? 'flex-row' : 'flex-col',
              ((isSideBySide && isBibleOpen) || (!isSideBySide && companionOpen)) && 'bg-surface-high/60'
            )}
          >
            {isSideBySide ? (
              <>
                {isBibleOpen && (
                  <>
                    <div
                      className="h-full overflow-hidden shrink-0 rounded-r-2xl bg-background"
                      style={{ width: `${Math.round(settings.splitRatio * 100)}%` }}
                    >
                      {leftPaneIsBible ? renderBiblePane() : renderNotePane()}
                    </div>
                    <div
                      data-split-divider-root="true"
                      onPointerDown={startResize}
                      style={{ touchAction: 'none' }}
                      className="relative w-2.5 h-full cursor-col-resize bg-transparent transition-colors shrink-0 flex items-center justify-center z-20 select-none"
                      title="Drag to resize · Click center point to switch panes"
                    >
                      <button
                        type="button"
                        data-split-center-point="true"
                        onClick={() => {
                          if (suppressCenterClickRef.current) return;
                          setShowSplitSwap((v) => !v);
                        }}
                        style={{ touchAction: 'none' }}
                        className="relative py-4 px-2 -mx-1.5 rounded-full flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 group"
                        aria-expanded={showSplitSwap}
                        aria-label={showSplitSwap ? 'Hide switch button' : 'Show pane switch button'}
                        title="Click center point to switch panes"
                      >
                        <span
                          className={cn(
                            'w-1 h-9 rounded-full transition-colors',
                            showSplitSwap
                              ? 'bg-primary'
                              : 'bg-muted-foreground/45 group-hover:bg-foreground/65'
                          )}
                        />
                      </button>
                      {showSplitSwap && (
                        <button
                          type="button"
                          data-split-swap-action="true"
                          onClick={() => {
                            setSplitFlipped((v) => !v);
                            setShowSplitSwap(false);
                          }}
                          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-11 h-12 rounded-2xl bg-card/95 backdrop-blur-md border border-border/80 shadow-lg flex items-center justify-center text-foreground hover:bg-surface-low active:scale-95 transition-all"
                          title="Swap left and right panes"
                          aria-label="Swap left and right panes"
                        >
                          <SwapHorizontalIcon className="w-5 h-5" />
                        </button>
                      )}
                    </div>
                  </>
                )}
                <div
                  className={cn(
                    'flex-1 h-full overflow-hidden bg-background',
                    isBibleOpen && 'rounded-l-2xl'
                  )}
                >
                  {!isBibleOpen || leftPaneIsBible ? renderNotePane() : renderBiblePane()}
                </div>
              </>
            ) : !companionOpen ? (
              /* Smooth Horizontal Sliding Track between Note and Bible (overflow-x-clip prevents browser scrollIntoView from shifting the track!) */
              <div className="relative flex-1 w-full h-full overflow-x-clip overflow-y-hidden">
                <div
                  className="flex w-[200%] h-full transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
                  style={{
                    transform: primaryTab === 'note' ? 'translateX(0%)' : 'translateX(-50%)',
                  }}
                >
                  <div
                    className={cn(
                      'w-1/2 h-full overflow-hidden shrink-0',
                      primaryTab !== 'note' && 'pointer-events-none'
                    )}
                    aria-hidden={primaryTab !== 'note'}
                  >
                    {renderNotePane()}
                  </div>
                  <div
                    className={cn(
                      'w-1/2 h-full overflow-hidden shrink-0',
                      primaryTab !== 'bible' && 'pointer-events-none'
                    )}
                    aria-hidden={primaryTab !== 'bible'}
                  >
                    {renderBiblePane()}
                  </div>
                </div>
              </div>
            ) : (
              /* Portrait Resizable Bottom Companion Split with clean center-point trigger */
              <>
                <div
                  className="w-full overflow-hidden shrink-0 rounded-b-2xl bg-background shadow-[0_1px_2px_rgba(0,0,0,0.04)]"
                  style={{ height: `${Math.round(bottomSplitRatio * 100)}%` }}
                >
                  {topPaneIsNote ? renderNotePane() : renderBiblePane()}
                </div>

                {/* Simple Separation Strip + Center Point (pops up Switch button on click) */}
                <div
                  data-split-divider-root="true"
                  onPointerDown={startResize}
                  style={{ touchAction: 'none' }}
                  className="relative shrink-0 h-2.5 w-full flex items-center justify-center cursor-row-resize select-none z-20"
                  title="Drag to resize · Tap center point to switch panes"
                >
                  <button
                    type="button"
                    data-split-center-point="true"
                    onClick={() => {
                      if (suppressCenterClickRef.current) return;
                      setShowSplitSwap((v) => !v);
                    }}
                    style={{ touchAction: 'none' }}
                    className="relative px-4 py-2 -my-1.5 rounded-full flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 group"
                    aria-expanded={showSplitSwap}
                    aria-label={showSplitSwap ? 'Hide switch button' : 'Show pane switch button'}
                    title="Tap center point to switch panes"
                  >
                    <span
                      className={cn(
                        'w-9 h-1 rounded-full transition-colors',
                        showSplitSwap
                          ? 'bg-primary'
                          : 'bg-muted-foreground/45 group-hover:bg-foreground/65'
                      )}
                    />
                  </button>

                  {showSplitSwap && (
                    <button
                      type="button"
                      data-split-swap-action="true"
                      onClick={() => {
                        setSplitFlipped((v) => !v);
                        setShowSplitSwap(false);
                      }}
                      className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-12 h-11 rounded-2xl bg-card/95 backdrop-blur-md border border-border/80 shadow-lg flex items-center justify-center text-foreground hover:bg-surface-low active:scale-95 transition-all"
                      title="Swap top and bottom panes"
                      aria-label="Swap top and bottom panes"
                    >
                      <SwapIcon className="w-5 h-5" />
                    </button>
                  )}
                </div>

                <div className="flex-1 w-full overflow-hidden sheet-enter rounded-t-2xl bg-background shadow-[0_-1px_2px_rgba(0,0,0,0.04)]">
                  {topPaneIsNote ? renderBiblePane() : renderNotePane()}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Quick Scripture Note Overlay (opened from Home Quick button or native Android/iOS draw-over widget) */}
      <QuickNoteOverlay
        open={showQuickNote}
        notes={notes}
        activeNoteId={activeNoteId}
        defaultVersion={activeNote?.defaultVersion || settings.defaultVersion}
        onClose={() => setShowQuickNote(false)}
        onSaveAnchorToNote={handleSaveQuickAnchor}
      />

      {/* First-Time Onboarding Tour */}
      {showOnboarding && (
        <Suspense fallback={null}>
          <OnboardingModal
            open={showOnboarding}
            notes={notes}
            notificationTime={settings.notificationTime || '07:00'}
            onEnableNotifications={(enabled) => updateSettings({ notificationsEnabled: enabled })}
            onEnableBubble={(enabled) => updateSettings({ floatingBubbleEnabled: enabled })}
            onComplete={() => {
              try {
                localStorage.setItem('scribepad_onboarding_done_v1', '1');
              } catch {
                // ignore
              }
              setShowOnboarding(false);
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
