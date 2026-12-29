import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookA,
  Check,
  ChevronLeft,
  ChevronRight,
  GitCompareArrows,
  Loader2,
  Search,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import {
  BIBLE_BOOKS,
  BIBLE_TRANSLATIONS,
  BibleSearchResult,
  ChapterVerse,
  fetchChapter,
  findBookByName,
  getBookById,
  getTranslationLabel,
  searchBible,
} from '@/services/bible';
import { BibleHighlightMap, makeHighlightKey } from '@/services/bible-highlights';
import { formatVerseRange, parseScriptureReference } from '@/lib/scripture-utils';
import {
  HIGHLIGHT_COLORS,
  HighlightColor,
  ReaderAlign,
  ReaderFont,
  ScriptureAnchor,
  SermonNote,
  ThemeMode,
} from '@/types';
import { cn } from '@/lib/utils';
import { setKeepScreenOn } from '@/services/wake-lock';
import {
  AnnotateIcon,
  BibleIcon,
  CopyIcon,
  NoteIcon,
  QuoteIcon,
} from '@/components/icons/ScribeIcons';
import { AppSelect } from '@/components/ui/AppSelect';
import { BibleAudioBar } from '@/components/BibleAudioBar';
import { hasHumanAudioTranslation } from '@/services/audio-bible';

export interface BibleJumpTarget {
  bookId: number;
  chapter: number;
  verses: number[];
  version: string;
  ts: number;
}

export interface VerseAnnotationPayload {
  reference: string;
  version: string;
  verseNumber: number;
  verseText: string;
  highlightColor?: HighlightColor;
  matches: { note: SermonNote; anchor: ScriptureAnchor }[];
}

interface BiblePaneProps {
  activeVersion: string;
  onVersionChange: (version: string) => void;
  existingAnchors: ScriptureAnchor[];
  allNotes?: SermonNote[];
  verseHighlights?: BibleHighlightMap;
  jumpTarget: BibleJumpTarget | null;
  fontSize: number;
  theme?: ThemeMode;
  readerFont?: ReaderFont;
  readerFontWeight?: number;
  readerAlign?: ReaderAlign;
  readerBrightness?: number;
  readerLineHeight?: number;
  onUpdatePrefs?: (patch: {
    theme?: ThemeMode;
    fontSize?: number;
    readerFont?: ReaderFont;
    readerFontWeight?: number;
    readerAlign?: ReaderAlign;
    readerBrightness?: number;
    readerLineHeight?: number;
  }) => void;
  onOpenReaderSettings?: () => void;
  onOpenVersionsPage?: () => void;
  onJumpConsumed?: () => void;
  isNoteSplitOpen?: boolean;
  onToggleNoteSplit?: () => void;
  onCreateAnchor: (payload: {
    reference: string;
    bookId: number;
    bookName: string;
    chapter: number;
    verses: number[];
    version: string;
    textSnapshot: string;
    color: HighlightColor;
    mode: 'quote' | 'annotate';
  }) => void;
  onApplyVerseHighlight?: (payload: {
    version: string;
    bookId: number;
    chapter: number;
    verses: number[];
    color: HighlightColor;
  }) => void;
  onOpenVerseNotes?: (payload: VerseAnnotationPayload) => void;
  onSelectExistingAnchor?: (anchorId: string) => void;
  onRemoveHighlight?: (payload: { bookId: number; chapter: number; verses: number[]; version: string }) => void;
  onCompareVerses?: (payload: { bookId: number; chapter: number; verses: number[] }) => void;
  onOpenDictionary?: (payload: {
    bookId: number;
    bookName: string;
    chapter: number;
    verse: number;
    text: string;
    version: string;
    mode?: 'global' | 'verse';
  }) => void;
  onImmersiveChange?: (immersive: boolean) => void;
  onClose?: () => void;
}

export function BiblePane({
  activeVersion,
  onVersionChange,
  existingAnchors,
  allNotes = [],
  verseHighlights = {},
  jumpTarget,
  fontSize,
  readerFont = 'serif',
  readerFontWeight = 400,
  readerAlign = 'left',
  readerBrightness = 1,
  readerLineHeight = 1.8,
  onOpenReaderSettings,
  onOpenVersionsPage,
  onJumpConsumed,
  isNoteSplitOpen = false,
  onToggleNoteSplit,
  onCreateAnchor,
  onApplyVerseHighlight,
  onOpenVerseNotes,
  onSelectExistingAnchor,
  onRemoveHighlight,
  onCompareVerses,
  onOpenDictionary,
  onImmersiveChange,
}: BiblePaneProps) {
  const [bookId, setBookId] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('scribepad_bible_pos_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.bookId === 'number' && parsed.bookId >= 1 && parsed.bookId <= 66) {
          return parsed.bookId;
        }
      }
    } catch {
      // ignore
    }
    return 43; // John
  });
  const [chapter, setChapter] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('scribepad_bible_pos_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.chapter === 'number' && parsed.chapter >= 1) {
          return parsed.chapter;
        }
      }
    } catch {
      // ignore
    }
    return 3;
  });

  const [verses, setVerses] = useState<ChapterVerse[]>([]);
  const [loadedKey, setLoadedKey] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [retryCount, setRetryCount] = useState<number>(0);
  const [isImmersive, setIsImmersive] = useState<boolean>(false);
  const lastScrollTopRef = useRef<number>(0);
  const immersiveLockUntilRef = useRef<number>(0);
  const scrollRafRef = useRef<number | null>(null);

  // Multi-verse selection for highlighting
  const [selectedVerses, setSelectedVerses] = useState<number[]>([]);
  const [selectedColor, setSelectedColor] = useState<HighlightColor>('yellow');
  const [expandColors, setExpandColors] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [spotlightVerses, setSpotlightVerses] = useState<number[]>([]);
  const [scrollSignal, setScrollSignal] = useState<number>(0);

  useEffect(() => {
    try {
      const currentV =
        selectedVerses.length > 0
          ? Math.min(...selectedVerses)
          : spotlightVerses.length > 0
            ? Math.min(...spotlightVerses)
            : 1;
      localStorage.setItem(
        'scribepad_bible_pos_v1',
        JSON.stringify({ bookId, chapter, verse: currentV })
      );
    } catch {
      // ignore
    }
  }, [bookId, chapter, selectedVerses, spotlightVerses]);

  // Unified compact reference picker state
  const [showBookPicker, setShowBookPicker] = useState(false);
  const [showPickerSearch, setShowPickerSearch] = useState(false);
  const [pickerStep, setPickerStep] = useState<'book' | 'chapter' | 'verse'>('book');
  const [pickerBookId, setPickerBookId] = useState<number>(43);
  const [pickerChapter, setPickerChapter] = useState<number>(3);
  const [testamentFilter, setTestamentFilter] = useState<'ALL' | 'OT' | 'NT'>('ALL');
  const [bookFilter, setBookFilter] = useState('');
  const [pickerVerseCount, setPickerVerseCount] = useState<number>(36);
  const [recentRefs, setRecentRefs] = useState<{ bookId: number; chapter: number; label: string }[]>(() => {
    try {
      const raw = localStorage.getItem('scribepad_recent_refs_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed.slice(0, 5);
      }
    } catch {
      // ignore
    }
    return [
      { bookId: 19, chapter: 23, label: 'Psalms 23' },
      { bookId: 43, chapter: 3, label: 'John 3' },
      { bookId: 45, chapter: 8, label: 'Romans 8' },
      { bookId: 20, chapter: 3, label: 'Proverbs 3' },
    ];
  });

  // Keyword + semantic search state
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BibleSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);

  const [showPrefs, setShowPrefs] = useState(false);
  const [showAudioBar, setShowAudioBar] = useState(false);
  const [audioSheetExpanded, setAudioSheetExpanded] = useState(true);
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [audioActiveVerse, setAudioActiveVerse] = useState<number | null>(null);
  const [audioJumpRequest, setAudioJumpRequest] = useState<{ verse: number; seq: number } | null>(null);

  const hasAudioBible = useMemo(() => hasHumanAudioTranslation(activeVersion), [activeVersion]);

  useEffect(() => {
    if (!hasAudioBible && showAudioBar) {
      setShowAudioBar(false);
      setAudioActiveVerse(null);
      setAudioPlaying(false);
    }
  }, [hasAudioBible, showAudioBar]);

  const verseRefs = useRef<Record<number, HTMLDivElement | null>>({});

  useEffect(() => {
    if (!showAudioBar || audioActiveVerse === null) return;
    const el = verseRefs.current[audioActiveVerse];
    if (el) {
      immersiveLockUntilRef.current = Date.now() + 900;
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [audioActiveVerse, showAudioBar]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const bibleSearchInputRef = useRef<HTMLInputElement | null>(null);
  const pendingScrollVerses = useRef<number[] | null>(null);
  const spotlightLockUntilRef = useRef<number>(0);
  const prevBookChapRef = useRef<string>(`${bookId}_${chapter}`);

  const currentBook = useMemo(() => getBookById(bookId), [bookId]);
  const pickerBook = useMemo(() => getBookById(pickerBookId), [pickerBookId]);

  const clearSpotlight = () => {
    if (spotlightVerses.length > 0) setSpotlightVerses([]);
  };

  useEffect(() => {
    if (showBookPicker || showSearch || showPrefs || selectedVerses.length > 0) {
      setIsImmersive(false);
    }
  }, [showBookPicker, showSearch, showPrefs, selectedVerses.length]);

  useEffect(() => {
    onImmersiveChange?.(isImmersive);
  }, [isImmersive, onImmersiveChange]);

  useEffect(() => {
    return () => {
      onImmersiveChange?.(false);
    };
  }, [onImmersiveChange]);

  // Keep the screen awake while reading the Bible page
  useEffect(() => {
    void setKeepScreenOn(true);
    return () => {
      void setKeepScreenOn(false);
    };
  }, []);

  const getTopVisibleVerse = (): number | null => {
    const container = scrollContainerRef.current;
    if (!container) return null;
    const containerRect = container.getBoundingClientRect();
    for (const v of verses) {
      const el = verseRefs.current[v.verse];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.bottom > containerRect.top + 12) return v.verse;
    }
    return null;
  };

  const handleVersionSelect = (newVersion: string) => {
    if (newVersion.toUpperCase() === activeVersion.toUpperCase()) return;
    // Preserve selected verse, or spotlighted verse, or current top visible verse
    const preserved =
      selectedVerses.length > 0
        ? [...selectedVerses]
        : spotlightVerses.length > 0
          ? [...spotlightVerses]
          : (() => {
              const topV = getTopVisibleVerse();
              return topV ? [topV] : [];
            })();
    if (preserved.length > 0) {
      pendingScrollVerses.current = preserved;
      setScrollSignal((n) => n + 1);
    }
    onVersionChange(newVersion);
  };

  const recordRecentRef = (bkId: number, ch: number) => {
    const label = `${getBookById(bkId).name} ${ch}`;
    setRecentRefs((prev) => {
      const next = [{ bookId: bkId, chapter: ch, label }, ...prev.filter((r) => !(r.bookId === bkId && r.chapter === ch))].slice(0, 5);
      try {
        localStorage.setItem('scribepad_recent_refs_v1', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Handle explicit jump from clicking a scripture highlight in the Note pane
  useEffect(() => {
    if (!jumpTarget) return;
    if (jumpTarget.version && jumpTarget.version.toUpperCase() !== activeVersion.toUpperCase()) {
      onVersionChange(jumpTarget.version.toUpperCase());
    }
    setBookId(jumpTarget.bookId);
    setChapter(jumpTarget.chapter);
    setSelectedVerses([]);
    pendingScrollVerses.current = jumpTarget.verses;
    setScrollSignal((n) => n + 1);
    onJumpConsumed?.();
  }, [jumpTarget]);

  // Load chapter whenever book, chapter, or translation changes
  useEffect(() => {
    let cancelled = false;
    const bookChapKey = `${bookId}_${chapter}`;
    const targetKey = `${activeVersion.toUpperCase()}_${bookChapKey}`;
    const changedLocation = prevBookChapRef.current !== bookChapKey;
    prevBookChapRef.current = bookChapKey;

    setIsLoading(true);
    setError('');
    // Only clear selected verses when moving to a different book/chapter;
    // keep them selected when merely switching Bible translations!
    if (changedLocation) {
      setSelectedVerses([]);
    }

    fetchChapter(activeVersion, bookId, chapter)
      .then((data) => {
        if (cancelled) return;
        setVerses(data);
        setLoadedKey(targetKey);
        setIsLoading(false);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message || 'Failed to load chapter. Check your connection.');
        setVerses([]);
        setLoadedKey('');
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeVersion, bookId, chapter, retryCount]);

  // Smoothly scroll to jumped/preserved verse & spotlight it once the EXACT requested chapter+translation is rendered
  useEffect(() => {
    const currentKey = `${activeVersion.toUpperCase()}_${bookId}_${chapter}`;
    if (isLoading || loadedKey !== currentKey || verses.length === 0 || !pendingScrollVerses.current) {
      return;
    }
    const targetVerses = [...pendingScrollVerses.current];
    const first = Math.min(...targetVerses);
    pendingScrollVerses.current = null;

    setSpotlightVerses(targetVerses);
    spotlightLockUntilRef.current = Date.now() + 900;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = verseRefs.current[first];
        const container = scrollContainerRef.current;
        if (el && container) {
          const targetTop =
            el.offsetTop - container.clientHeight / 2 + el.clientHeight / 2;
          container.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
        }
      });
    });
  }, [activeVersion, bookId, chapter, isLoading, loadedKey, verses, scrollSignal]);

  // Map verses in the current chapter to existing note anchors (active note)
  const verseAnchorMap = useMemo(() => {
    const map = new Map<number, ScriptureAnchor>();
    existingAnchors
      .filter((a) => a.bookId === bookId && a.chapter === chapter)
      .forEach((a) => {
        a.verses.forEach((v) => map.set(v, a));
      });
    return map;
  }, [existingAnchors, bookId, chapter]);

  // Map verses in the current chapter & EXACT active version to ALL notes that annotated them
  const verseAnnotationsMap = useMemo(() => {
    const activeUpper = activeVersion.toUpperCase();
    const map = new Map<number, { note: SermonNote; anchor: ScriptureAnchor }[]>();
    allNotes.forEach((n) => {
      (n.anchors || []).forEach((a) => {
        if (
          a.bookId === bookId &&
          a.chapter === chapter &&
          (a.version || '').toUpperCase() === activeUpper
        ) {
          a.verses.forEach((v) => {
            const list = map.get(v) || [];
            list.push({ note: n, anchor: a });
            map.set(v, list);
          });
        }
      });
    });
    return map;
  }, [allNotes, bookId, chapter, activeVersion]);

  const toggleVerse = (vNum: number) => {
    setSelectedVerses((prev) =>
      prev.includes(vNum) ? prev.filter((x) => x !== vNum) : [...prev, vNum].sort((a, b) => a - b)
    );
  };

  const handleHighlightSelection = (mode: 'quote' | 'annotate') => {
    if (selectedVerses.length === 0) return;
    const sorted = [...selectedVerses].sort((a, b) => a - b);
    const reference = formatVerseRange(currentBook.name, chapter, sorted);
    const textSnapshot = verses
      .filter((v) => sorted.includes(v.verse))
      .map((v) => (sorted.length > 1 ? `[${v.verse}] ${v.text}` : v.text))
      .join(' ');
    const appliedColor = sorted
      .map((v) => verseHighlights[makeHighlightKey(activeVersion, bookId, chapter, v)])
      .find((c): c is HighlightColor => Boolean(c));

    onCreateAnchor({
      reference,
      bookId,
      bookName: currentBook.name,
      chapter,
      verses: sorted,
      version: activeVersion.toUpperCase(),
      textSnapshot,
      color: appliedColor || selectedColor,
      mode,
    });

    setSelectedVerses([]);
    setExpandColors(false);
  };

  const handlePrevChapter = () => {
    if (chapter > 1) {
      setChapter((c) => c - 1);
      scrollContainerRef.current?.scrollTo({ top: 0 });
    } else if (bookId > 1) {
      const prevBook = getBookById(bookId - 1);
      setBookId(prevBook.id);
      setChapter(prevBook.chapters);
      scrollContainerRef.current?.scrollTo({ top: 0 });
    }
  };

  const handleNextChapter = () => {
    if (chapter < currentBook.chapters) {
      setChapter((c) => c + 1);
      scrollContainerRef.current?.scrollTo({ top: 0 });
    } else if (bookId < 66) {
      setBookId(bookId + 1);
      setChapter(1);
      scrollContainerRef.current?.scrollTo({ top: 0 });
    }
  };

  const handleSearchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;

    // 1. Check if the user typed a direct scripture reference (e.g. "John 3:16" or "Ps 23:1-4")
    const parsed = parseScriptureReference(q);
    if (parsed) {
      const book = findBookByName(parsed.bookName);
      if (book) {
        const clampedCh = Math.min(Math.max(parsed.chapter, 1), book.chapters);
        const list: number[] = [];
        for (let v = parsed.startVerse; v <= parsed.endVerse; v++) list.push(v);
        setBookId(book.id);
        setChapter(clampedCh);
        pendingScrollVerses.current = list;
        setShowSearch(false);
        setSearchResults([]);
        return;
      }
    }

    // 2. Check if the user typed just a book + chapter (e.g. "Romans 8", "Mat. 5", "1Jn 4")
    const bookChapMatch = q.match(
      /^((?:(?:III|II|I|Third|Second|First)\s+|(?:3rd|2nd|1st|[123])\s*)?[a-zA-Z][a-zA-Z.\s]*?)\.?\s*(\d{1,3})$/i
    );
    if (bookChapMatch) {
      const bookPrefix = `${bookChapMatch[1]}`.replace(/\.+$/, '').trim();
      const book = findBookByName(bookPrefix);
      if (book) {
        setBookId(book.id);
        setChapter(Math.min(Math.max(parseInt(bookChapMatch[2], 10), 1), book.chapters));
        setShowSearch(false);
        setSearchResults([]);
        return;
      }
    }

    // 3. Keyword + semantic/cross-translation search
    setIsSearching(true);
    setHasSearched(false);
    try {
      const results = await searchBible(q, activeVersion);
      setSearchResults(results);
      setHasSearched(true);
    } finally {
      setIsSearching(false);
    }
  };

  const filteredBooks = useMemo(() => {
    const q = bookFilter.trim().toLowerCase();
    const aliasMatch = q ? findBookByName(q.replace(/\s+\d.*$/, '')) : undefined;
    return BIBLE_BOOKS.filter((b) => {
      if (testamentFilter !== 'ALL' && b.testament !== testamentFilter) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.abbr.toLowerCase().includes(q) ||
        aliasMatch?.id === b.id
      );
    });
  }, [bookFilter, testamentFilter]);

  const smartJumpTarget = useMemo(() => {
    const q = bookFilter.trim();
    if (!q) return null;
    const parsed = parseScriptureReference(q);
    if (parsed) {
      const bk = findBookByName(parsed.bookName);
      if (bk) {
        const ch = Math.min(Math.max(parsed.chapter, 1), bk.chapters);
        const list: number[] = [];
        for (let v = parsed.startVerse; v <= parsed.endVerse; v++) list.push(v);
        return { bookId: bk.id, chapter: ch, verses: list, label: `${bk.name} ${ch}:${parsed.verseSpec}` };
      }
    }
    const chMatch = q.match(
      /^((?:(?:III|II|I|Third|Second|First)\s+|(?:3rd|2nd|1st|[123])\s*)?[a-zA-Z][a-zA-Z.\s]*?)\.?\s*(\d{1,3})$/i
    );
    if (chMatch) {
      const bk = findBookByName(chMatch[1].replace(/\.+$/, '').trim());
      if (bk) {
        const ch = Math.min(Math.max(parseInt(chMatch[2], 10), 1), bk.chapters);
        return { bookId: bk.id, chapter: ch, verses: [], label: `${bk.name} ${ch}` };
      }
    }
    return null;
  }, [bookFilter]);

  const applyJump = (bkId: number, ch: number, targetVerses: number[] = []) => {
    setBookId(bkId);
    setChapter(ch);
    recordRecentRef(bkId, ch);
    setShowBookPicker(false);
    setShowPickerSearch(false);
    setBookFilter('');
    if (targetVerses.length > 0) {
      pendingScrollVerses.current = targetVerses;
      setScrollSignal((n) => n + 1);
    } else {
      setSpotlightVerses([]);
      scrollContainerRef.current?.scrollTo({ top: 0 });
    }
  };

  const handlePickChapter = async (ch: number) => {
    setPickerChapter(ch);
    setBookId(pickerBookId);
    setChapter(ch);
    recordRecentRef(pickerBookId, ch);
    setSpotlightVerses([]);
    setPickerStep('verse');
    // Load chapter to know exact verse count for the Verse grid
    try {
      const chVerses = await fetchChapter(activeVersion, pickerBookId, ch);
      setPickerVerseCount(chVerses.length || 30);
    } catch {
      setPickerVerseCount(30);
    }
  };

  return (
    <div className="relative flex flex-col h-full bg-background overflow-hidden select-text">
      {/* Bible Top Navigation Bar — GPU overlay slides away on scroll down with ZERO layout shift */}
      <div
        className={cn(
          'absolute top-0 left-0 right-0 h-[56px] px-3 border-b border-border/70 bg-card/90 backdrop-blur-md flex items-center justify-between gap-2 z-30 transition-[transform,opacity] duration-200 ease-out will-change-transform',
          isImmersive
            ? 'opacity-0 -translate-y-full pointer-events-none'
            : 'opacity-100 translate-y-0'
        )}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            onClick={() => {
              const opening = !showBookPicker;
              setShowBookPicker(opening);
              setShowSearch(false);
              setShowPrefs(false);
              if (opening) {
                setPickerBookId(bookId);
                setPickerChapter(chapter);
                setPickerVerseCount(verses.length || 30);
                setPickerStep('book');
                setShowPickerSearch(false);
                setBookFilter('');
              }
            }}
            className={cn(
              'flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-semibold transition-colors truncate',
              showBookPicker
                ? 'bg-secondary text-secondary-foreground'
                : 'bg-surface-low hover:bg-surface-mid'
            )}
            title="Jump to Book, Chapter, or Verse"
          >
            <BibleIcon className="w-[18px] h-[18px] shrink-0" />
            <span className="truncate">
              {currentBook.name} {chapter}
            </span>
          </button>

          {onOpenVersionsPage ? (
            <button
              onClick={() => {
                // Save current verse before opening versions page so switching translation preserves it
                const preserved =
                  selectedVerses.length > 0
                    ? [...selectedVerses]
                    : spotlightVerses.length > 0
                      ? [...spotlightVerses]
                      : (() => {
                          const topV = getTopVisibleVerse();
                          return topV ? [topV] : [];
                        })();
                if (preserved.length > 0) {
                  pendingScrollVerses.current = preserved;
                  setScrollSignal((n) => n + 1);
                }
                onOpenVersionsPage();
              }}
              className="px-2.5 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-bold tracking-wide transition-colors shrink-0"
              title="Bible versions & offline downloads"
            >
              {getTranslationLabel(activeVersion)}
            </button>
          ) : (
            <AppSelect
              value={activeVersion}
              onChange={handleVersionSelect}
              ariaLabel="Bible translation"
              title="Bible translation"
              searchable
              searchPlaceholder="Search translation…"
              align="left"
              menuMinWidth={240}
              triggerClassName="px-2.5 py-1.5 text-xs font-bold tracking-wide"
              options={BIBLE_TRANSLATIONS.map((t) => ({
                value: t.id,
                label: t.label,
                hint: t.title,
                badge: hasHumanAudioTranslation(t.id) ? 'Audio' : undefined,
              }))}
            />
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {hasAudioBible && (
            <button
              type="button"
              onClick={() => {
                setShowSearch(false);
                setShowBookPicker(false);
                setShowPrefs(false);
                if (!showAudioBar) {
                  setShowAudioBar(true);
                  setAudioSheetExpanded(true);
                } else if (!audioSheetExpanded) {
                  setAudioSheetExpanded(true);
                } else {
                  setShowAudioBar(false);
                }
              }}
              className={cn(
                'p-2 rounded-full transition-colors',
                showAudioBar ? 'bg-primary text-primary-foreground' : 'hover:bg-surface-mid text-muted-foreground'
              )}
              title="Listen to audio Bible"
              aria-label="Listen to audio Bible"
              data-testid="bible-listen-btn"
            >
              <Volume2 className="w-[19px] h-[19px]" />
            </button>
          )}
          <button
            onClick={() => {
              setShowSearch((v) => !v);
              setShowBookPicker(false);
              setShowPrefs(false);
            }}
            className={cn(
              'p-2 rounded-full transition-colors',
              showSearch ? 'bg-primary text-primary-foreground' : 'hover:bg-surface-mid text-muted-foreground'
            )}
            title="Search keyword"
          >
            <Search className="w-[19px] h-[19px]" />
          </button>
          <button
            onClick={() => {
              setShowBookPicker(false);
              setShowSearch(false);
              if (onOpenReaderSettings) {
                onOpenReaderSettings();
              } else {
                setShowPrefs((v) => !v);
              }
            }}
            className="px-2.5 py-1.5 rounded-full font-serif text-sm font-extrabold transition-colors hover:bg-surface-mid text-muted-foreground hover:text-foreground"
            title="Reader Preferences (font, size, color)"
            aria-label="Bible reader preferences"
          >
            Aa
          </button>
          {onOpenDictionary && (
            <button
              onClick={() => {
                const topV = getTopVisibleVerse() || 1;
                const verseObj = verses.find((item) => item.verse === topV);
                onOpenDictionary({
                  bookId,
                  bookName: currentBook.name,
                  chapter,
                  verse: topV,
                  text: verseObj?.text || '',
                  version: activeVersion.toUpperCase(),
                  mode: 'global',
                });
              }}
              className="p-2 rounded-full transition-colors ml-0.5 hover:bg-surface-mid text-muted-foreground hover:text-foreground"
              title="Study Hub (Words, Related Verses, Maps & More)"
              aria-label="Open Study Hub"
            >
              <BookA className="w-[19px] h-[19px]" />
            </button>
          )}
        </div>
      </div>

      {/* Unified Compact Floating Stepped Reference Picker (Book → Ch → Verse) */}
      {showBookPicker && (
        <>
          <div
            className="absolute inset-0 z-20 bg-black/15 backdrop-blur-[1px]"
            onClick={() => setShowBookPicker(false)}
          />
          <div className="absolute left-2.5 right-2.5 top-[54px] z-30 max-w-md mx-auto rounded-2xl bg-card border border-border/80 shadow-[0_18px_40px_rgba(40,35,31,0.16)] overflow-hidden flex flex-col max-h-[68%]">
            {/* Compact Picker Header: 3-Step Tabs + Search Icon Toggle + Close */}
            <div className="shrink-0 p-2.5 pb-2 space-y-2 border-b border-border/50">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1 bg-surface-low p-0.5 rounded-full">
                  <button
                    onClick={() => setPickerStep('book')}
                    className={cn(
                      'px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors',
                      pickerStep === 'book'
                        ? 'bg-card shadow-sm text-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {pickerBook.abbr}
                  </button>
                  <button
                    onClick={() => setPickerStep('chapter')}
                    className={cn(
                      'px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors',
                      pickerStep === 'chapter'
                        ? 'bg-card shadow-sm text-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    Ch {pickerChapter}
                  </button>
                  <button
                    onClick={() => setPickerStep('verse')}
                    className={cn(
                      'px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors',
                      pickerStep === 'verse'
                        ? 'bg-card shadow-sm text-foreground'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    Verse
                  </button>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setShowPickerSearch((v) => !v)}
                    className={cn(
                      'p-1.5 rounded-full transition-colors',
                      showPickerSearch
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-surface-low hover:bg-surface-mid text-muted-foreground hover:text-foreground'
                    )}
                    title="Search or type a reference"
                    aria-label="Toggle search bar"
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowBookPicker(false);
                      setShowPickerSearch(false);
                    }}
                    className="p-1.5 rounded-full hover:bg-surface-mid text-muted-foreground"
                    title="Close picker"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Optional Search / Smart Jump Input — ONLY shown when user taps Search icon */}
              {showPickerSearch && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (smartJumpTarget) {
                      applyJump(smartJumpTarget.bookId, smartJumpTarget.chapter, smartJumpTarget.verses);
                    } else if (filteredBooks.length === 1) {
                      setPickerBookId(filteredBooks[0].id);
                      setPickerStep('chapter');
                      setBookFilter('');
                    } else if (bookFilter.trim()) {
                      setSearchQuery(bookFilter.trim());
                      setShowBookPicker(false);
                      setShowPickerSearch(false);
                      setShowSearch(true);
                    }
                  }}
                  className="flex items-center gap-1.5"
                >
                  <div className="relative flex-1">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={bookFilter}
                      onChange={(e) => {
                        setBookFilter(e.target.value);
                        if (e.target.value.trim() && pickerStep !== 'book') setPickerStep('book');
                      }}
                      placeholder='Type "Rom 8:28" or filter book…'
                      className="w-full pl-8 pr-7 py-1.5 rounded-full bg-surface-low text-xs outline-none focus:ring-2 focus:ring-primary/50"
                      autoFocus
                    />
                    {bookFilter && (
                      <button
                        type="button"
                        onClick={() => setBookFilter('')}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </form>
              )}

              {/* Instant Jump Chip when typing a valid reference */}
              {showPickerSearch && smartJumpTarget && (
                <button
                  onClick={() =>
                    applyJump(smartJumpTarget.bookId, smartJumpTarget.chapter, smartJumpTarget.verses)
                  }
                  className="w-full px-3 py-1.5 rounded-xl btn-honey text-xs font-bold flex items-center justify-between"
                >
                  <span>Jump to {smartJumpTarget.label}</span>
                  <span>→</span>
                </button>
              )}

              {/* Contextual Secondary Row: OT/NT Filter or Open Shortcut */}
              <div className="flex items-center justify-between gap-2">
                {pickerStep === 'book' ? (
                  <div className="flex items-center gap-0.5 bg-surface-low p-0.5 rounded-full">
                    {(['ALL', 'OT', 'NT'] as const).map((t) => (
                      <button
                        key={t}
                        onClick={() => setTestamentFilter(t)}
                        className={cn(
                          'px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors',
                          testamentFilter === t
                            ? 'bg-secondary text-secondary-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        {t === 'ALL' ? 'All' : t}
                      </button>
                    ))}
                  </div>
                ) : (
                  <button
                    onClick={() => applyJump(pickerBookId, pickerChapter)}
                    className="text-[10px] font-bold text-secondary dark:text-primary hover:underline px-1"
                  >
                    {pickerStep === 'chapter'
                      ? `Open ${pickerBook.abbr} ${pickerChapter}`
                      : `Top of Ch ${pickerChapter}`}
                  </button>
                )}

                {pickerStep === 'book' && !bookFilter && recentRefs.length > 0 && (
                  <div className="flex items-center gap-1 overflow-x-auto hide-scrollbar">
                    {recentRefs.slice(0, 4).map((r) => (
                      <button
                        key={`${r.bookId}-${r.chapter}`}
                        onClick={() => applyJump(r.bookId, r.chapter)}
                        className="shrink-0 px-2 py-0.5 rounded-full bg-surface-low hover:bg-surface-mid text-[10px] font-semibold text-foreground/80 transition-colors"
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Compact Scrollable Picker Grid */}
            <div className="flex-1 overflow-y-auto p-2.5">
              {pickerStep === 'book' && (() => {
                const getBookSectionClass = (id: number) => {
                  // Old Testament
                  if (id <= 5) return 'bg-amber-500/10 hover:bg-amber-500/20 text-foreground';
                  if (id <= 17) return 'bg-orange-500/10 hover:bg-orange-500/20 text-foreground';
                  if (id <= 22) return 'bg-emerald-500/10 hover:bg-emerald-500/20 text-foreground';
                  if (id <= 27) return 'bg-sky-500/10 hover:bg-sky-500/20 text-foreground';
                  if (id <= 39) return 'bg-violet-500/10 hover:bg-violet-500/20 text-foreground';
                  // New Testament
                  if (id <= 43) return 'bg-rose-500/10 hover:bg-rose-500/20 text-foreground';
                  if (id === 44) return 'bg-orange-500/10 hover:bg-orange-500/20 text-foreground';
                  if (id <= 57) return 'bg-teal-500/10 hover:bg-teal-500/20 text-foreground';
                  if (id <= 65) return 'bg-indigo-500/10 hover:bg-indigo-500/20 text-foreground';
                  return 'bg-fuchsia-500/10 hover:bg-fuchsia-500/20 text-foreground';
                };

                const otBooks = filteredBooks.filter((b) => b.id <= 39);
                const ntBooks = filteredBooks.filter((b) => b.id >= 40);

                const renderBookBtn = (b: (typeof filteredBooks)[number]) => (
                  <button
                    key={b.id}
                    onClick={() => {
                      setPickerBookId(b.id);
                      setPickerChapter(b.id === bookId ? chapter : 1);
                      setPickerStep('chapter');
                      setBookFilter('');
                    }}
                    className={cn(
                      'px-2 py-2 rounded-[6px] text-center text-[11px] font-semibold transition-colors truncate',
                      b.id === bookId
                        ? 'bg-secondary text-secondary-foreground ring-1 ring-primary/60'
                        : getBookSectionClass(b.id)
                    )}
                    title={b.name}
                  >
                    {b.name}
                  </button>
                );

                if (filteredBooks.length === 0) {
                  return (
                    <div className="py-5 text-center space-y-2">
                      <p className="text-xs text-muted-foreground">No book matches &ldquo;{bookFilter}&rdquo;</p>
                      <button
                        onClick={() => {
                          setSearchQuery(bookFilter.trim());
                          setShowBookPicker(false);
                          setShowSearch(true);
                        }}
                        className="px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-semibold"
                      >
                        Search keyword in {activeVersion} →
                      </button>
                    </div>
                  );
                }

                return (
                  <div className="space-y-3">
                    {otBooks.length > 0 && (
                      <div className="space-y-1.5">
                        {ntBooks.length > 0 && (
                          <div className="flex items-center gap-2 px-0.5">
                            <span className="h-px flex-1 bg-border/80" />
                            <span className="text-[9px] font-extrabold uppercase tracking-widest text-muted-foreground/80">
                              Old Testament
                            </span>
                            <span className="h-px flex-1 bg-border/80" />
                          </div>
                        )}
                        <div className="grid grid-cols-3 gap-1">
                          {otBooks.map(renderBookBtn)}
                        </div>
                      </div>
                    )}

                    {otBooks.length > 0 && ntBooks.length > 0 && (
                      <div className="pt-1 flex items-center gap-2 px-0.5">
                        <span className="h-[1.5px] flex-1 bg-primary/45 rounded-full" />
                        <span className="text-[9px] font-extrabold uppercase tracking-widest text-foreground/80 bg-primary/15 px-2.5 py-0.5 rounded-full">
                          New Testament
                        </span>
                        <span className="h-[1.5px] flex-1 bg-primary/45 rounded-full" />
                      </div>
                    )}

                    {ntBooks.length > 0 && (
                      <div className="grid grid-cols-3 gap-1">
                        {ntBooks.map(renderBookBtn)}
                      </div>
                    )}
                  </div>
                );
              })()}

              {pickerStep === 'chapter' && (
                <div className="grid grid-cols-7 gap-1">
                  {Array.from({ length: pickerBook.chapters }, (_, i) => i + 1).map((ch) => (
                    <button
                      key={ch}
                      onClick={() => handlePickChapter(ch)}
                      className={cn(
                        'h-9 rounded-xl text-xs font-bold transition-colors',
                        ch === chapter && pickerBookId === bookId
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-surface-low/75 hover:bg-surface-mid'
                      )}
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              )}

              {pickerStep === 'verse' && (
                <div className="grid grid-cols-7 gap-1">
                  {Array.from({ length: pickerVerseCount }, (_, i) => i + 1).map((vNum) => (
                    <button
                      key={vNum}
                      onClick={() => applyJump(pickerBookId, pickerChapter, [vNum])}
                      className="h-9 rounded-xl text-xs font-bold bg-surface-low/75 hover:bg-primary hover:text-primary-foreground transition-colors"
                    >
                      {vNum}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* Search Keyword Drawer */}
      {showSearch && (
        <div className="absolute top-[56px] left-0 right-0 border-b border-border bg-card shadow-lg p-3 space-y-2.5 z-30 max-h-[60%] overflow-y-auto">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                ref={bibleSearchInputRef}
                type="search"
                enterKeyHint="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (!e.target.value.trim()) {
                    setHasSearched(false);
                    setSearchResults([]);
                  }
                }}
                placeholder='Search "John 3:16", keyword, or phrase from any translation…'
                className="w-full pl-3.5 pr-8 py-2 rounded-full bg-surface-low text-sm outline-none focus:ring-2 focus:ring-primary/50 [&::-webkit-search-cancel-button]:hidden"
                autoFocus
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setHasSearched(false);
                    setSearchResults([]);
                    bibleSearchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={isSearching}
              className="px-4 py-2 rounded-full btn-honey text-xs font-bold shrink-0"
            >
              {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Go'}
            </button>
          </form>

          {searchResults.length > 0 ? (
            <div className="space-y-1 max-h-60 overflow-y-auto">
              {searchResults.map((r) => {
                const bk = getBookById(r.book);
                return (
                  <button
                    key={r.pk}
                    onClick={() => {
                      applyJump(r.book, r.chapter, [r.verse]);
                      setShowSearch(false);
                      setSearchResults([]);
                      setHasSearched(false);
                    }}
                    className="w-full text-left p-2.5 rounded-xl hover:bg-surface-low transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-bold text-secondary dark:text-primary">
                        {bk.name} {r.chapter}:{r.verse}{' '}
                        <span className="text-[10px] font-normal text-muted-foreground">({activeVersion})</span>
                      </p>
                      {r.matchType && r.matchType !== 'exact' && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-primary/15 text-[9px] font-bold text-foreground/80 shrink-0">
                          <Sparkles className="w-2.5 h-2.5 text-primary" />
                          {r.matchType === 'semantic' ? 'Meaning Match' : 'Cross-Translation'}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{r.text}</p>
                  </button>
                );
              })}
            </div>
          ) : hasSearched && !isSearching ? (
            <p className="text-xs text-muted-foreground px-1 py-2">
              No matching verses found. Tip: download <span className="font-semibold text-foreground">Smart Cross-Translation Search</span> in Settings to search by meaning across all translations offline.
            </p>
          ) : null}
        </div>
      )}

      {/* Chapter Reading Area — clears verse spotlight smoothly when user scrolls */}
      <div
        ref={scrollContainerRef}
        onWheel={() => {
          if (spotlightVerses.length > 0 && Date.now() > spotlightLockUntilRef.current - 550) {
            clearSpotlight();
          }
        }}
        onTouchMove={() => {
          if (spotlightVerses.length > 0 && Date.now() > spotlightLockUntilRef.current - 550) {
            clearSpotlight();
          }
        }}
        onScroll={(e) => {
          const el = e.currentTarget;
          if (scrollRafRef.current !== null) return;
          scrollRafRef.current = requestAnimationFrame(() => {
            scrollRafRef.current = null;
            if (spotlightVerses.length > 0 && Date.now() > spotlightLockUntilRef.current) {
              clearSpotlight();
            }
            if (showBookPicker || showSearch || showPrefs || selectedVerses.length > 0) return;
            const now = Date.now();
            if (now < immersiveLockUntilRef.current) {
              lastScrollTopRef.current = el.scrollTop;
              return;
            }
            const st = el.scrollTop;
            const delta = st - lastScrollTopRef.current;
            if (st <= 28) {
              if (isImmersive) {
                setIsImmersive(false);
                immersiveLockUntilRef.current = now + 260;
              }
            } else if (delta > 16 && st > 72) {
              if (!isImmersive) {
                setIsImmersive(true);
                immersiveLockUntilRef.current = now + 260;
              }
            } else if (delta < -16) {
              if (isImmersive) {
                setIsImmersive(false);
                immersiveLockUntilRef.current = now + 260;
              }
            }
            lastScrollTopRef.current = st;
          });
        }}
        style={readerBrightness < 1 ? { filter: `brightness(${readerBrightness})` } : undefined}
        className="flex-1 overflow-y-auto px-5 pt-[76px] pb-[88px] overscroll-contain"
      >
        <div
          className={cn(
            'max-w-xl mx-auto',
            readerAlign === 'center' && 'text-center'
          )}
          style={{ ['--sp-ui-scale' as any]: '1' }}
        >
          <div className="mb-6 text-center">
            <h2
              className={cn(
                'font-bold tracking-tight',
                readerFont === 'sans'
                  ? 'font-sans'
                  : readerFont === 'mono'
                    ? 'font-mono'
                    : readerFont === 'script'
                      ? 'font-script'
                      : 'font-serif'
              )}
              style={{
                fontSize: `${Math.round(fontSize * 1.75)}px`,
                fontWeight: Math.max(readerFontWeight, 700),
              }}
            >
              {currentBook.name} {chapter}
            </h2>
          </div>

          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3 text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin text-secondary dark:text-primary" />
              <p className="text-sm">Loading {currentBook.name} {chapter} ({activeVersion})…</p>
            </div>
          ) : error ? (
            <div className="p-5 rounded-2xl bg-destructive/10 text-destructive text-sm space-y-2">
              <p className="font-semibold">Couldn&apos;t load this chapter</p>
              <p className="opacity-80">{error}</p>
              <button
                onClick={() => {
                  setError('');
                  setRetryCount((n) => n + 1);
                }}
                className="underline text-xs font-semibold"
              >
                Try again
              </button>
            </div>
          ) : (
            <div
              className={cn(
                'space-y-2.5',
                readerFont === 'sans'
                  ? 'font-sans'
                  : readerFont === 'mono'
                    ? 'font-mono'
                    : readerFont === 'script'
                      ? 'font-script'
                      : 'font-serif'
              )}
              style={{
                fontSize: `${fontSize}px`,
                lineHeight: readerLineHeight,
                fontWeight: readerFontWeight,
              }}
            >
              {verses.map((v) => {
                const isSelected = selectedVerses.includes(v.verse);
                const linkedAnchor = verseAnchorMap.get(v.verse);
                const versionMatches = verseAnnotationsMap.get(v.verse) || [];
                const markerColor = verseHighlights[makeHighlightKey(activeVersion, bookId, chapter, v.verse)];
                const hasSpotlight = spotlightVerses.length > 0;
                const isSpotlighted = spotlightVerses.includes(v.verse);
                const hasAudioSpotlight =
                  hasAudioBible && showAudioBar && audioPlaying && audioActiveVerse !== null;
                const isAudioActive =
                  hasAudioBible && showAudioBar && audioActiveVerse === v.verse;
                const activeColor: HighlightColor | undefined = markerColor;

                return (
                  <React.Fragment key={v.verse}>
                    {v.heading && (
                      <p className="px-2 pt-0.5 pb-2 text-[0.86em] italic text-muted-foreground/85 leading-relaxed">
                        {v.heading}
                      </p>
                    )}
                    <div
                      ref={(el) => {
                        verseRefs.current[v.verse] = el;
                      }}
                      onClick={() => {
                        if (hasSpotlight) clearSpotlight();
                        toggleVerse(v.verse);
                      }}
                      className={cn(
                        'group relative px-2 py-1 rounded-xl cursor-pointer transition-all duration-200',
                        hasSpotlight && !isSpotlighted && 'opacity-30',
                        hasSpotlight && isSpotlighted && 'opacity-100 bg-primary/12 shadow-[0_2px_14px_rgba(249,189,59,0.16)]',
                        hasAudioSpotlight && !isAudioActive && !hasSpotlight && 'opacity-40',
                        isAudioActive &&
                          !isSelected &&
                          'opacity-100 border-l-[3px] border-foreground/90 dark:border-primary pl-3 rounded-l-none rounded-r-xl',
                        !hasSpotlight && !markerColor && !linkedAnchor && !isSelected && !isAudioActive && 'hover:bg-surface-low/60'
                      )}
                    >
                    <sup className="font-sans font-bold text-[0.7em] text-amber-600/90 dark:text-amber-400 mr-1.5 select-none">
                      {v.verse}
                    </sup>
                    <span
                      className={cn(
                        activeColor && `bible-pen-highlight bible-pen-${activeColor}`,
                        isSelected && 'underline decoration-dotted decoration-2 decoration-foreground/60 underline-offset-[5px]'
                      )}
                    >
                      {v.text}
                    </span>
                    {versionMatches.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onOpenVerseNotes) {
                            onOpenVerseNotes({
                              reference: `${currentBook.name} ${chapter}:${v.verse}`,
                              version: activeVersion.toUpperCase(),
                              verseNumber: v.verse,
                              verseText: v.text,
                              highlightColor: activeColor,
                              matches: versionMatches,
                            });
                          } else if (versionMatches[0]) {
                            onSelectExistingAnchor?.(versionMatches[0].anchor.id);
                          }
                        }}
                        className="inline-flex items-center gap-0.5 ml-1.5 px-1.5 py-0.5 rounded-full bg-surface-low hover:bg-primary/25 text-muted-foreground hover:text-foreground align-middle transition-colors border border-border/50"
                        title={
                          versionMatches.length === 1
                            ? `Open note: ${versionMatches[0].note.title || 'Untitled Note'}`
                            : `Annotated in ${versionMatches.length} notes — tap to view all`
                        }
                        aria-label={`View ${versionMatches.length} ${versionMatches.length === 1 ? 'note' : 'notes'} for ${currentBook.name} ${chapter}:${v.verse}`}
                      >
                        <NoteIcon className="w-3 h-3" />
                        {versionMatches.length > 1 && (
                          <span className="text-[9px] font-sans font-extrabold leading-none">
                            {versionMatches.length}
                          </span>
                        )}
                      </button>
                    )}
                  </div>
                  </React.Fragment>
                );
              })}
              {hasAudioBible && showAudioBar && (
                <div
                  className={cn('shrink-0', audioSheetExpanded ? 'h-80' : 'h-16')}
                  aria-hidden="true"
                />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Audio Bible Player Sheet & Read-Along Floating Pill (only for Audio Bible translations) */}
      {hasAudioBible && (
        <BibleAudioBar
          open={showAudioBar}
          expanded={audioSheetExpanded}
          onExpandedChange={setAudioSheetExpanded}
          onClose={() => setShowAudioBar(false)}
          version={activeVersion}
          bookId={bookId}
          bookName={currentBook.name}
          bookAbbr={currentBook.abbr}
          chapter={chapter}
          totalChapters={currentBook.chapters}
          verses={verses}
          onPrevChapter={handlePrevChapter}
          onNextChapter={handleNextChapter}
          onOpenBookPicker={() => {
            setPickerBookId(bookId);
            setPickerChapter(chapter);
            setPickerVerseCount(verses.length || 30);
            setPickerStep('chapter');
            setShowBookPicker(true);
            setShowPrefs(false);
            setShowSearch(false);
          }}
          onActiveVerseChange={setAudioActiveVerse}
          onPlayingChange={setAudioPlaying}
          jumpToVerseRequest={audioJumpRequest}
          isImmersive={isImmersive}
          hideVisual={selectedVerses.length > 0}
        />
      )}

      {/* Sleek Lower Previous / Next Chapter Footer — hidden while Audio Bible bar renders the bottom dock */}
      {selectedVerses.length === 0 && !(hasAudioBible && showAudioBar) && (
        <div
          className={cn(
            'absolute bottom-0 left-0 right-0 h-[58px] z-20 px-4 bg-background/92 backdrop-blur-md border-t border-border/40 flex items-center justify-between gap-3 transition-[transform,opacity] duration-200 ease-out will-change-transform',
            isImmersive
              ? 'opacity-0 translate-y-full pointer-events-none'
              : 'opacity-100 translate-y-0'
          )}
        >
          <button
            onClick={handlePrevChapter}
            disabled={bookId === 1 && chapter === 1}
            className="w-10 h-10 rounded-full bg-surface-low hover:bg-surface-mid disabled:opacity-35 flex items-center justify-center transition-all active:scale-95"
            title="Previous chapter"
            aria-label="Previous chapter"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <button
            onClick={() => {
              setPickerBookId(bookId);
              setPickerChapter(chapter);
              setPickerVerseCount(verses.length || 30);
              setPickerStep('chapter');
              setShowBookPicker(true);
              setShowPrefs(false);
              setShowSearch(false);
            }}
            className="text-xs font-bold text-muted-foreground hover:text-foreground transition-colors truncate"
          >
            {currentBook.name} {chapter} · {activeVersion}
          </button>

          <button
            onClick={handleNextChapter}
            disabled={bookId === 66 && chapter === currentBook.chapters}
            className="w-10 h-10 rounded-full bg-surface-low hover:bg-surface-mid disabled:opacity-35 flex items-center justify-center transition-all active:scale-95"
            title="Next chapter"
            aria-label="Next chapter"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* Sleek Rounded-Top Bottom Action Sheet (matching reference style) */}
      {selectedVerses.length > 0 && (() => {
        const refLabel = formatVerseRange(currentBook.name, chapter, selectedVerses);
        const handleCopy = () => {
          const sorted = [...selectedVerses].sort((a, b) => a - b);
          const text = verses
            .filter((v) => sorted.includes(v.verse))
            .map((v) => (sorted.length > 1 ? `[${v.verse}] ${v.text}` : v.text))
            .join(' ');
          navigator.clipboard?.writeText(`"${text}" — ${refLabel} (${activeVersion})`);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        };
        const primaryColors: HighlightColor[] = ['yellow', 'green', 'blue'];
        const extraColors: HighlightColor[] = ['orange', 'pink', 'purple'];
        const appliedHighlightColors = Array.from(
          new Set(
            selectedVerses
              .map((v) => verseHighlights[makeHighlightKey(activeVersion, bookId, chapter, v)])
              .filter((c): c is HighlightColor => Boolean(c))
          )
        );
        const allSelectedShareColor =
          appliedHighlightColors.length === 1 &&
          selectedVerses.every(
            (v) =>
              verseHighlights[makeHighlightKey(activeVersion, bookId, chapter, v)] ===
              appliedHighlightColors[0]
          );
        const hasExtraAppliedColor = appliedHighlightColors.some((c) => extraColors.includes(c));
        const showAllHighlightColors = expandColors || hasExtraAppliedColor;

        return (
          <div className="shrink-0 z-30 rounded-t-[26px] bg-card border-t border-border/50 sheet-shadow sheet-enter">
            {/* Drag/Close handle */}
            <button
              type="button"
              onClick={() => {
                setSelectedVerses([]);
                setExpandColors(false);
              }}
              className="w-full pt-2.5 pb-1 flex flex-col items-center gap-2 focus:outline-none"
              title="Close actions"
            >
              <span className="w-9 h-1 rounded-full bg-foreground/80" />
              <span className="text-[11px] font-semibold text-muted-foreground tracking-wide">
                {refLabel} · {activeVersion}
              </span>
            </button>

            {/* Horizontally scrollable single row of color capsule + rounded icon+label tiles */}
            <div
              role="toolbar"
              aria-label="Verse highlight and actions"
              className="flex items-stretch gap-2 px-3.5 pt-1 pb-3.5 overflow-x-auto hide-scrollbar"
            >
              {/* Color Capsule */}
              <div
                role="group"
                aria-label="Highlight colors"
                className="shrink-0 flex items-center gap-2 px-3 py-2 rounded-2xl bg-surface-low"
              >
                <button
                  type="button"
                  onClick={() => {
                    onRemoveHighlight?.({
                      bookId,
                      chapter,
                      verses: selectedVerses,
                      version: activeVersion,
                    });
                  }}
                  className={cn(
                    'w-8 h-8 rounded-full shrink-0 border bg-card hover:bg-surface-mid flex items-center justify-center transition-transform active:scale-90',
                    appliedHighlightColors.length > 0
                      ? 'border-foreground/55 text-foreground'
                      : 'border-foreground/25 text-foreground/65'
                  )}
                  title="Clear highlight"
                  aria-label="Clear highlight"
                >
                  <X className="w-3.5 h-3.5 stroke-[2.2]" aria-hidden="true" />
                </button>
                {(showAllHighlightColors ? [...primaryColors, ...extraColors] : primaryColors).map((c) => {
                  const isApplied = appliedHighlightColors.includes(c);
                  const canToggleOff = allSelectedShareColor && isApplied;
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={isApplied}
                      aria-label={
                        canToggleOff
                          ? `Remove ${HIGHLIGHT_COLORS[c].label} highlight`
                          : `Highlight ${HIGHLIGHT_COLORS[c].label}`
                      }
                      onClick={() => {
                        if (canToggleOff) {
                          onRemoveHighlight?.({
                            bookId,
                            chapter,
                            verses: selectedVerses,
                            version: activeVersion,
                          });
                        } else {
                          setSelectedColor(c);
                          onApplyVerseHighlight?.({
                            version: activeVersion,
                            bookId,
                            chapter,
                            verses: selectedVerses,
                            color: c,
                          });
                        }
                      }}
                      className={cn(
                        'w-8 h-8 rounded-full shrink-0 transition-transform active:scale-90 hover:scale-105 flex items-center justify-center',
                        HIGHLIGHT_COLORS[c].dot,
                        isApplied &&
                          'ring-2 ring-offset-2 ring-offset-surface-low ring-foreground scale-105'
                      )}
                      title={
                        canToggleOff
                          ? `Remove ${HIGHLIGHT_COLORS[c].label} highlight`
                          : `Highlight ${HIGHLIGHT_COLORS[c].label}`
                      }
                    >
                      {isApplied && (
                        <Check
                          className="w-3.5 h-3.5 text-foreground/90 stroke-[2.6]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
                {!showAllHighlightColors && (
                  <button
                    type="button"
                    onClick={() => setExpandColors(true)}
                    className="flex items-center -space-x-2 pl-1 pr-0.5 py-1 hover:opacity-80 transition-opacity shrink-0"
                    title="More highlight colors"
                    aria-label="More highlight colors"
                  >
                    <span className="w-4 h-4 rounded-full bg-[#e68a5c] ring-1 ring-surface-low" />
                    <span className="w-4 h-4 rounded-full bg-[#e26d9f] ring-1 ring-surface-low" />
                    <span className="w-4 h-4 rounded-full bg-[#8d6ee8] ring-1 ring-surface-low" />
                  </button>
                )}
              </div>

              {/* Action Tiles: Quote (full text) | Annotate (reference only) | Copy | Clear */}
              <button
                onClick={() => handleHighlightSelection('quote')}
                className="shrink-0 min-w-[68px] px-3 py-2 rounded-2xl bg-surface-low hover:bg-surface-mid flex flex-col items-center justify-center gap-1 transition-colors active:scale-95"
                title="Quote full verse text in your note"
              >
                <QuoteIcon className="w-4 h-4" />
                <span className="text-[11px] font-semibold">Quote</span>
              </button>

              <button
                onClick={() => handleHighlightSelection('annotate')}
                className="shrink-0 min-w-[68px] px-3 py-2 rounded-2xl bg-surface-low hover:bg-surface-mid flex flex-col items-center justify-center gap-1 transition-colors active:scale-95"
                title="Insert verse reference & version in your note"
              >
                <AnnotateIcon className="w-4 h-4" />
                <span className="text-[11px] font-semibold">Annotate</span>
              </button>

              {onCompareVerses && (
                <button
                  onClick={() => {
                    onCompareVerses({
                      bookId,
                      chapter,
                      verses: [...selectedVerses].sort((a, b) => a - b),
                    });
                  }}
                  className="shrink-0 min-w-[68px] px-3 py-2 rounded-2xl bg-surface-low hover:bg-surface-mid flex flex-col items-center justify-center gap-1 transition-colors active:scale-95"
                  title="Compare selected verse(s) across versions"
                >
                  <GitCompareArrows className="w-4 h-4" />
                  <span className="text-[11px] font-semibold">Compare</span>
                </button>
              )}

              {onOpenDictionary && (
                <button
                  onClick={() => {
                    const firstV = Math.min(...selectedVerses);
                    const verseObj = verses.find((item) => item.verse === firstV);
                    onOpenDictionary({
                      bookId,
                      bookName: currentBook.name,
                      chapter,
                      verse: firstV,
                      text: verseObj?.text || '',
                      version: activeVersion.toUpperCase(),
                      mode: 'verse',
                    });
                  }}
                  className="shrink-0 min-w-[64px] px-3 py-2 rounded-2xl bg-surface-low hover:bg-surface-mid flex flex-col items-center justify-center gap-1 transition-colors active:scale-95"
                  title="Word Study, Strong's Concordance & Bible Dictionary"
                >
                  <BookA className="w-4 h-4" />
                  <span className="text-[11px] font-semibold">Study</span>
                </button>
              )}

              {hasAudioBible && (
                <button
                  onClick={() => {
                    const firstV = Math.min(...selectedVerses);
                    setShowAudioBar(true);
                    setAudioSheetExpanded(false);
                    setAudioJumpRequest({ verse: firstV, seq: Date.now() });
                    setSelectedVerses([]);
                    setExpandColors(false);
                  }}
                  className="shrink-0 min-w-[64px] px-3 py-2 rounded-2xl bg-surface-low hover:bg-surface-mid flex flex-col items-center justify-center gap-1 transition-colors active:scale-95"
                  title="Listen from selected verse"
                >
                  <Volume2 className="w-4 h-4" />
                  <span className="text-[11px] font-semibold">Listen</span>
                </button>
              )}

              <button
                onClick={handleCopy}
                className="shrink-0 min-w-[64px] px-3 py-2 rounded-2xl bg-surface-low hover:bg-surface-mid flex flex-col items-center justify-center gap-1 transition-colors active:scale-95"
              >
                {copied ? <Check className="w-4 h-4 text-emerald-600" /> : <CopyIcon className="w-4 h-4" />}
                <span className="text-[11px] font-semibold">{copied ? 'Copied' : 'Copy'}</span>
              </button>

              <button
                onClick={() => {
                  setSelectedVerses([]);
                  setExpandColors(false);
                }}
                className="shrink-0 min-w-[64px] px-3 py-2 rounded-2xl bg-surface-low hover:bg-surface-mid flex flex-col items-center justify-center gap-1 transition-colors active:scale-95"
              >
                <X className="w-4 h-4" />
                <span className="text-[11px] font-semibold">Clear</span>
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
