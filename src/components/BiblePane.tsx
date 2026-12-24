import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Moon,
  Search,
  Sun,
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
  searchBible,
} from '@/services/bible';
import { formatVerseRange, parseScriptureReference } from '@/lib/scripture-utils';
import {
  HIGHLIGHT_COLORS,
  HighlightColor,
  ReaderAlign,
  ReaderFont,
  ScriptureAnchor,
  ThemeMode,
} from '@/types';
import { cn } from '@/lib/utils';
import {
  AnnotateIcon,
  BibleIcon,
  CopyIcon,
  NoteIcon,
  QuoteIcon,
} from '@/components/icons/ScribeIcons';

export interface BibleJumpTarget {
  bookId: number;
  chapter: number;
  verses: number[];
  version: string;
  ts: number;
}

interface BiblePaneProps {
  activeVersion: string;
  onVersionChange: (version: string) => void;
  existingAnchors: ScriptureAnchor[];
  jumpTarget: BibleJumpTarget | null;
  fontSize: number;
  theme?: ThemeMode;
  readerFont?: ReaderFont;
  readerAlign?: ReaderAlign;
  readerBrightness?: number;
  onUpdatePrefs?: (patch: {
    theme?: ThemeMode;
    fontSize?: number;
    readerFont?: ReaderFont;
    readerAlign?: ReaderAlign;
    readerBrightness?: number;
  }) => void;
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
  onSelectExistingAnchor?: (anchorId: string) => void;
  onImmersiveChange?: (immersive: boolean) => void;
  onClose?: () => void;
}

export function BiblePane({
  activeVersion,
  onVersionChange,
  existingAnchors,
  jumpTarget,
  fontSize,
  theme = 'light',
  readerFont = 'serif',
  readerAlign = 'left',
  readerBrightness = 1,
  onUpdatePrefs,
  isNoteSplitOpen = false,
  onToggleNoteSplit,
  onCreateAnchor,
  onSelectExistingAnchor,
  onImmersiveChange,
  onClose,
}: BiblePaneProps) {
  const [bookId, setBookId] = useState<number>(43); // John
  const [chapter, setChapter] = useState<number>(3);
  const [verses, setVerses] = useState<ChapterVerse[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [retryCount, setRetryCount] = useState<number>(0);
  const [isImmersive, setIsImmersive] = useState<boolean>(false);
  const lastScrollTopRef = useRef<number>(0);

  // Multi-verse selection for highlighting
  const [selectedVerses, setSelectedVerses] = useState<number[]>([]);
  const [selectedColor, setSelectedColor] = useState<HighlightColor>('yellow');
  const [expandColors, setExpandColors] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [spotlightVerses, setSpotlightVerses] = useState<number[]>([]);
  const [scrollSignal, setScrollSignal] = useState<number>(0);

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

  // Keyword search state
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BibleSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const [showPrefs, setShowPrefs] = useState(false);

  const verseRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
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
  }, [jumpTarget]);

  // Load chapter whenever book, chapter, or translation changes
  useEffect(() => {
    let cancelled = false;
    const bookChapKey = `${bookId}_${chapter}`;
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
        setIsLoading(false);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        setError(err.message || 'Failed to load chapter. Check your connection.');
        setVerses([]);
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeVersion, bookId, chapter, retryCount]);

  // Smoothly scroll to jumped verse & spotlight it (works for BOTH new and already-loaded chapters)
  useEffect(() => {
    if (isLoading || verses.length === 0 || !pendingScrollVerses.current) return;
    const targetVerses = [...pendingScrollVerses.current];
    const first = Math.min(...targetVerses);
    pendingScrollVerses.current = null;

    setSpotlightVerses(targetVerses);
    spotlightLockUntilRef.current = Date.now() + 850;

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const el = verseRefs.current[first];
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    });
  }, [isLoading, verses, scrollSignal]);

  // Map verses in the current chapter to existing note anchors
  const verseAnchorMap = useMemo(() => {
    const map = new Map<number, ScriptureAnchor>();
    existingAnchors
      .filter((a) => a.bookId === bookId && a.chapter === chapter)
      .forEach((a) => {
        a.verses.forEach((v) => map.set(v, a));
      });
    return map;
  }, [existingAnchors, bookId, chapter]);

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

    onCreateAnchor({
      reference,
      bookId,
      bookName: currentBook.name,
      chapter,
      verses: sorted,
      version: activeVersion.toUpperCase(),
      textSnapshot,
      color: selectedColor,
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

    // 2. Check if the user typed just a book + chapter (e.g. "Romans 8")
    const bookChapMatch = q.match(/^([123]?\s?[a-zA-Z\s]+?)\s+(\d{1,3})$/);
    if (bookChapMatch) {
      const book = findBookByName(bookChapMatch[1]);
      if (book) {
        setBookId(book.id);
        setChapter(Math.min(Math.max(parseInt(bookChapMatch[2], 10), 1), book.chapters));
        setShowSearch(false);
        setSearchResults([]);
        return;
      }
    }

    // 3. Keyword search via Bolls.life API
    setIsSearching(true);
    try {
      const results = await searchBible(q, activeVersion);
      setSearchResults(results);
    } finally {
      setIsSearching(false);
    }
  };

  const filteredBooks = useMemo(() => {
    const q = bookFilter.trim().toLowerCase();
    return BIBLE_BOOKS.filter((b) => {
      if (testamentFilter !== 'ALL' && b.testament !== testamentFilter) return false;
      if (!q) return true;
      return b.name.toLowerCase().includes(q) || b.abbr.toLowerCase().includes(q);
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
    const chMatch = q.match(/^([123]?\s?[a-zA-Z\s]+?)\s+(\d{1,3})$/);
    if (chMatch) {
      const bk = findBookByName(chMatch[1]);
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
      {/* Bible Top Navigation Bar — slides away on scroll down for fullscreen reading */}
      <div
        className={cn(
          'shrink-0 border-border/70 bg-card/85 backdrop-blur-sm flex items-center justify-between gap-2 z-30 transition-all duration-300 ease-out overflow-hidden',
          isImmersive
            ? 'max-h-0 py-0 px-3 opacity-0 -translate-y-full border-b-0 pointer-events-none'
            : 'max-h-16 px-3 py-2.5 opacity-100 translate-y-0 border-b'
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

          <select
            value={activeVersion}
            onChange={(e) => handleVersionSelect(e.target.value)}
            className="px-2.5 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-bold tracking-wide outline-none cursor-pointer transition-colors"
            title="Bible translation"
          >
            {BIBLE_TRANSLATIONS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 shrink-0">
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
              setShowPrefs((v) => !v);
              setShowBookPicker(false);
              setShowSearch(false);
            }}
            className={cn(
              'px-2.5 py-1.5 rounded-full font-serif text-sm font-extrabold transition-colors',
              showPrefs ? 'bg-primary text-primary-foreground' : 'hover:bg-surface-mid text-muted-foreground hover:text-foreground'
            )}
            title="Reader Preferences (font, size, color)"
            aria-label="Bible reader preferences"
          >
            Aa
          </button>
          {onToggleNoteSplit && (
            <button
              onClick={onToggleNoteSplit}
              className={cn(
                'p-2 rounded-full transition-colors ml-0.5',
                isNoteSplitOpen
                  ? 'bg-secondary text-secondary-foreground'
                  : 'hover:bg-surface-mid text-muted-foreground'
              )}
              title={isNoteSplitOpen ? 'Close note split' : 'Open note below'}
            >
              <NoteIcon className="w-[19px] h-[19px]" />
            </button>
          )}
        </div>
      </div>

      {/* Scribera-Style Compact Bible Reader Preferences Popover */}
      {showPrefs && (
        <>
          <div
            className="absolute inset-0 z-20 bg-black/15 backdrop-blur-[1px]"
            onClick={() => setShowPrefs(false)}
          />
          <div className="absolute right-2.5 top-[54px] z-30 w-[min(320px,calc(100%-20px))] rounded-2xl bg-card border border-border/80 shadow-[0_18px_40px_rgba(40,35,31,0.16)] p-4 space-y-4 sheet-enter">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
                Reader Settings
              </h3>
              <button
                onClick={() => setShowPrefs(false)}
                className="p-1 rounded-full hover:bg-surface-mid text-muted-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Brightness Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-muted-foreground">Brightness</span>
                <span className="font-bold">{Math.round(readerBrightness * 100)}%</span>
              </div>
              <input
                type="range"
                min={65}
                max={100}
                step={5}
                value={Math.round(readerBrightness * 100)}
                onChange={(e) => onUpdatePrefs?.({ readerBrightness: Number(e.target.value) / 100 })}
                className="w-full accent-[#f9bd3b]"
              />
            </div>

            {/* Font Size Slider */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-muted-foreground">Text Size</span>
                <span className="font-bold">{fontSize}px</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold text-muted-foreground">A</span>
                <input
                  type="range"
                  min={13}
                  max={24}
                  step={1}
                  value={fontSize}
                  onChange={(e) => onUpdatePrefs?.({ fontSize: Number(e.target.value) })}
                  className="flex-1 accent-[#f9bd3b]"
                />
                <span className="text-base font-extrabold">A</span>
              </div>
            </div>

            {/* Font Family */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground">Font</span>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'serif', label: 'Serif', cls: 'font-serif' },
                  { id: 'sans', label: 'Sans', cls: 'font-sans' },
                  { id: 'mono', label: 'Mono', cls: 'font-mono' },
                ] as { id: ReaderFont; label: string; cls: string }[]).map((f) => (
                  <button
                    key={f.id}
                    onClick={() => onUpdatePrefs?.({ readerFont: f.id })}
                    className={cn(
                      'py-1.5 rounded-xl text-xs font-semibold border transition-colors',
                      f.cls,
                      readerFont === f.id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-surface-low border-transparent hover:border-border'
                    )}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Text Alignment */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground">Alignment</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  onClick={() => onUpdatePrefs?.({ readerAlign: 'left' })}
                  className={cn(
                    'flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors',
                    readerAlign === 'left'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-surface-low border-transparent hover:border-border'
                  )}
                >
                  <AlignLeft className="w-3.5 h-3.5" /> Left
                </button>
                <button
                  onClick={() => onUpdatePrefs?.({ readerAlign: 'center' })}
                  className={cn(
                    'flex items-center justify-center gap-1.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors',
                    readerAlign === 'center'
                      ? 'bg-primary text-primary-foreground border-primary'
                      : 'bg-surface-low border-transparent hover:border-border'
                  )}
                >
                  <AlignCenter className="w-3.5 h-3.5" /> Center
                </button>
              </div>
            </div>

            {/* Color Mode */}
            <div className="space-y-1.5">
              <span className="text-xs font-semibold text-muted-foreground">Color Mode</span>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'sepia', label: 'Sepia', icon: Sun },
                  { id: 'dark', label: 'Dark', icon: Moon },
                ] as { id: ThemeMode; label: string; icon: React.ElementType }[]).map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      onClick={() => onUpdatePrefs?.({ theme: m.id })}
                      className={cn(
                        'flex items-center justify-center gap-1 py-1.5 rounded-xl text-xs font-semibold border transition-colors',
                        theme === m.id
                          ? 'bg-primary text-primary-foreground border-primary'
                          : 'bg-surface-low border-transparent hover:border-border'
                      )}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {m.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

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
              {pickerStep === 'book' && (
                <div className="grid grid-cols-3 gap-1">
                  {filteredBooks.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => {
                        setPickerBookId(b.id);
                        setPickerChapter(b.id === bookId ? chapter : 1);
                        setPickerStep('chapter');
                        setBookFilter('');
                      }}
                      className={cn(
                        'px-2 py-2 rounded-xl text-center text-[11px] font-semibold transition-colors truncate',
                        b.id === bookId
                          ? 'bg-secondary text-secondary-foreground'
                          : 'bg-surface-low/65 hover:bg-surface-mid text-foreground'
                      )}
                      title={b.name}
                    >
                      {b.name}
                    </button>
                  ))}
                  {filteredBooks.length === 0 && (
                    <div className="col-span-3 py-5 text-center space-y-2">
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
                  )}
                </div>
              )}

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
        <div className="shrink-0 border-b border-border bg-card p-3 space-y-2.5 z-20 max-h-[50%] overflow-y-auto">
          <form onSubmit={handleSearchSubmit} className="flex gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder='Type "John 3:16" or keyword like "grace"…'
              className="flex-1 px-3 py-2 rounded-full bg-surface-low text-sm outline-none focus:ring-2 focus:ring-primary/50"
              autoFocus
            />
            <button
              type="submit"
              disabled={isSearching}
              className="px-4 py-2 rounded-full btn-honey text-xs font-bold shrink-0"
            >
              {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Go'}
            </button>
          </form>

          {searchResults.length > 0 && (
            <div className="space-y-1 max-h-52 overflow-y-auto">
              {searchResults.map((r) => {
                const bk = getBookById(r.book);
                return (
                  <button
                    key={r.pk}
                      onClick={() => {
                        applyJump(r.book, r.chapter, [r.verse]);
                        setShowSearch(false);
                        setSearchResults([]);
                      }}
                    className="w-full text-left p-2.5 rounded-xl hover:bg-surface-low transition-colors"
                  >
                    <p className="text-xs font-bold text-secondary dark:text-primary">
                      {bk.name} {r.chapter}:{r.verse}{' '}
                      <span className="text-[10px] font-normal text-muted-foreground">({activeVersion})</span>
                    </p>
                    <p className="text-xs text-muted-foreground line-clamp-2 mt-0.5">{r.text}</p>
                  </button>
                );
              })}
            </div>
          )}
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
          if (spotlightVerses.length > 0 && Date.now() > spotlightLockUntilRef.current) {
            clearSpotlight();
          }
          if (showBookPicker || showSearch || showPrefs || selectedVerses.length > 0) return;
          const el = e.currentTarget;
          const st = el.scrollTop;
          const delta = st - lastScrollTopRef.current;
          if (st <= 24) {
            setIsImmersive(false);
          } else if (delta > 8 && st > 56) {
            setIsImmersive(true);
          } else if (delta < -8) {
            setIsImmersive(false);
          }
          lastScrollTopRef.current = st;
        }}
        style={{ filter: `brightness(${readerBrightness})` }}
        className="flex-1 overflow-y-auto px-5 py-6 pb-20"
      >
        <div
          className={cn(
            'max-w-xl mx-auto',
            readerAlign === 'center' && 'text-center'
          )}
        >
          <div className="mb-6 text-center">
            <h2
              className={cn(
                'text-3xl font-bold tracking-tight',
                readerFont === 'sans' ? 'font-sans' : readerFont === 'mono' ? 'font-mono' : 'font-serif'
              )}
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
                readerFont === 'sans' ? 'font-sans' : readerFont === 'mono' ? 'font-mono' : 'font-serif'
              )}
              style={{ fontSize: `${fontSize}px`, lineHeight: 1.8 }}
            >
              {verses.map((v) => {
                const isSelected = selectedVerses.includes(v.verse);
                const linkedAnchor = verseAnchorMap.get(v.verse);
                const hasSpotlight = spotlightVerses.length > 0;
                const isSpotlighted = spotlightVerses.includes(v.verse);
                const colorMeta = linkedAnchor ? HIGHLIGHT_COLORS[linkedAnchor.color] : null;

                return (
                  <div
                    key={v.verse}
                    ref={(el) => {
                      verseRefs.current[v.verse] = el;
                    }}
                    onClick={() => {
                      if (hasSpotlight) clearSpotlight();
                      toggleVerse(v.verse);
                    }}
                    className={cn(
                      'group relative px-2 py-1 rounded-xl cursor-pointer transition-all duration-300',
                      hasSpotlight && !isSpotlighted && 'opacity-30',
                      hasSpotlight && isSpotlighted && 'opacity-100 bg-primary/12 shadow-[0_2px_14px_rgba(249,189,59,0.16)]',
                      !hasSpotlight && !linkedAnchor && !isSelected && 'hover:bg-surface-low/60'
                    )}
                  >
                    <sup className="font-sans font-bold text-[0.7em] text-amber-600/90 dark:text-amber-400 mr-1.5 select-none">
                      {v.verse}
                    </sup>
                    <span
                      className={cn(
                        'transition-all',
                        isSelected
                          ? 'underline decoration-dotted decoration-2 decoration-foreground/60 underline-offset-[5px] bg-primary/10 rounded px-0.5'
                          : linkedAnchor && colorMeta
                            ? `underline ${colorMeta.underline}`
                            : ''
                      )}
                    >
                      {v.text}
                    </span>
                    {linkedAnchor && colorMeta && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectExistingAnchor?.(linkedAnchor.id);
                        }}
                        className="inline-flex items-center gap-1 ml-1.5 px-1.5 py-0 rounded-full text-[9px] font-sans font-bold text-muted-foreground hover:text-foreground align-middle transition-colors"
                        title={`Open linked note (${linkedAnchor.version})`}
                      >
                        <span className={cn('w-1.5 h-1.5 rounded-full', colorMeta.dot)} />
                        {linkedAnchor.version}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Sleek Lower Previous / Next Chapter Footer (hidden when verse action sheet or fullscreen reading is active) */}
      {selectedVerses.length === 0 && (
        <div
          className={cn(
            'shrink-0 z-20 px-4 bg-background/95 backdrop-blur-sm border-border/40 flex items-center justify-between gap-3 transition-all duration-300 ease-out overflow-hidden',
            isImmersive
              ? 'max-h-0 py-0 opacity-0 translate-y-full border-t-0 pointer-events-none'
              : 'max-h-16 py-2 opacity-100 translate-y-0 border-t'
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

        return (
          <div className="shrink-0 z-30 rounded-t-[26px] bg-card border-t border-border/50 sheet-shadow sheet-enter">
            {/* Drag/Close handle */}
            <button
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
            <div className="flex items-stretch gap-2 px-3.5 pt-1 pb-3.5 overflow-x-auto hide-scrollbar">
              {/* Color Capsule */}
              <div className="shrink-0 flex items-center gap-2 px-3 py-2 rounded-2xl bg-surface-low">
                {(expandColors ? [...primaryColors, ...extraColors] : primaryColors).map((c) => (
                  <button
                    key={c}
                    onClick={() => setSelectedColor(c)}
                    className={cn(
                      'w-8 h-8 rounded-full shrink-0 transition-transform active:scale-90',
                      HIGHLIGHT_COLORS[c].dot,
                      selectedColor === c && 'ring-2 ring-offset-2 ring-foreground/60 scale-105'
                    )}
                    title={HIGHLIGHT_COLORS[c].label}
                  />
                ))}
                {!expandColors && (
                  <button
                    onClick={() => setExpandColors(true)}
                    className="flex items-center -space-x-2 pl-1 pr-0.5 py-1 hover:opacity-80 transition-opacity shrink-0"
                    title="More highlight colors"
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
