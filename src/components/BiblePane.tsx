import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Loader2,
  PenLine,
  Quote,
  Search,
  Sparkles,
  StickyNote,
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
import { HIGHLIGHT_COLORS, HighlightColor, ScriptureAnchor } from '@/types';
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
  onClose?: () => void;
}

export function BiblePane({
  activeVersion,
  onVersionChange,
  existingAnchors,
  jumpTarget,
  fontSize,
  isNoteSplitOpen = false,
  onToggleNoteSplit,
  onCreateAnchor,
  onSelectExistingAnchor,
  onClose,
}: BiblePaneProps) {
  const [bookId, setBookId] = useState<number>(43); // John
  const [chapter, setChapter] = useState<number>(3);
  const [verses, setVerses] = useState<ChapterVerse[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [retryCount, setRetryCount] = useState<number>(0);

  // Multi-verse selection for highlighting
  const [selectedVerses, setSelectedVerses] = useState<number[]>([]);
  const [selectedColor, setSelectedColor] = useState<HighlightColor>('yellow');
  const [expandColors, setExpandColors] = useState<boolean>(false);
  const [copied, setCopied] = useState<boolean>(false);
  const [flashVerses, setFlashVerses] = useState<number[]>([]);

  // Book selector popover / panel
  const [showBookPicker, setShowBookPicker] = useState(false);
  const [bookFilter, setBookFilter] = useState('');

  // Quick jump / search bar
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<BibleSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  const verseRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pendingScrollVerses = useRef<number[] | null>(null);

  const currentBook = useMemo(() => getBookById(bookId), [bookId]);

  // Handle explicit jump from clicking a scripture highlight in the Note pane
  useEffect(() => {
    if (!jumpTarget) return;
    if (jumpTarget.version && jumpTarget.version.toUpperCase() !== activeVersion.toUpperCase()) {
      onVersionChange(jumpTarget.version.toUpperCase());
    }
    setBookId(jumpTarget.bookId);
    setChapter(jumpTarget.chapter);
    setSelectedVerses([]);
    setFlashVerses(jumpTarget.verses);
    pendingScrollVerses.current = jumpTarget.verses;
  }, [jumpTarget]);

  // Load chapter whenever book, chapter, or translation changes
  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError('');
    setSelectedVerses([]);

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

  // Smoothly scroll to jumped verse once loaded
  useEffect(() => {
    if (isLoading || verses.length === 0 || !pendingScrollVerses.current) return;
    const first = Math.min(...pendingScrollVerses.current);
    const targetVerses = [...pendingScrollVerses.current];
    pendingScrollVerses.current = null;

    requestAnimationFrame(() => {
      const el = verseRefs.current[first];
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      setFlashVerses(targetVerses);
      setTimeout(() => setFlashVerses([]), 1900);
    });
  }, [isLoading, verses, jumpTarget]);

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
    if (!q) return BIBLE_BOOKS;
    return BIBLE_BOOKS.filter(
      (b) => b.name.toLowerCase().includes(q) || b.abbr.toLowerCase().includes(q)
    );
  }, [bookFilter]);

  return (
    <div className="relative flex flex-col h-full bg-background overflow-hidden select-text">
      {/* Bible Top Navigation Bar */}
      <div className="shrink-0 px-3 py-2.5 border-b border-border/70 bg-card/80 backdrop-blur-sm flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            onClick={() => {
              setShowBookPicker((v) => !v);
              setShowSearch(false);
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-sm font-semibold transition-colors truncate"
            title="Choose Book & Chapter"
          >
            <BibleIcon className="w-3.5 h-3.5 text-secondary dark:text-primary shrink-0" />
            <span className="truncate">
              {currentBook.name} {chapter}
            </span>
          </button>

          <select
            value={activeVersion}
            onChange={(e) => onVersionChange(e.target.value)}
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
            }}
            className={cn(
              'p-1.5 rounded-full transition-colors',
              showSearch ? 'bg-primary text-primary-foreground' : 'hover:bg-surface-mid text-muted-foreground'
            )}
            title="Search or jump to verse"
          >
            <Search className="w-4 h-4" />
          </button>
          <button
            onClick={handlePrevChapter}
            className="p-1.5 rounded-full hover:bg-surface-mid text-muted-foreground transition-colors"
            title="Previous chapter"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={handleNextChapter}
            className="p-1.5 rounded-full hover:bg-surface-mid text-muted-foreground transition-colors"
            title="Next chapter"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          {onToggleNoteSplit && (
            <button
              onClick={onToggleNoteSplit}
              className={cn(
                'p-1.5 rounded-full transition-colors ml-0.5',
                isNoteSplitOpen
                  ? 'bg-secondary text-secondary-foreground'
                  : 'hover:bg-surface-mid text-muted-foreground'
              )}
              title={isNoteSplitOpen ? 'Close note split' : 'Open note below'}
            >
              <NoteIcon className="w-4 h-4" />
            </button>
          )}
          {onClose && (
            <button
              onClick={onClose}
              className="p-1.5 rounded-full hover:bg-surface-mid text-muted-foreground transition-colors ml-0.5"
              title="Close Bible pane"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Book & Chapter Picker Drawer */}
      {showBookPicker && (
        <div className="shrink-0 max-h-[55%] overflow-y-auto border-b border-border bg-card p-3 space-y-3 shadow-sm z-20">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={bookFilter}
              onChange={(e) => setBookFilter(e.target.value)}
              placeholder="Filter books (e.g. Psalms, Romans)…"
              className="flex-1 px-3 py-1.5 rounded-full bg-surface-low text-sm outline-none focus:ring-2 focus:ring-primary/50"
              autoFocus
            />
            <button
              onClick={() => setShowBookPicker(false)}
              className="p-1.5 rounded-full hover:bg-surface-mid text-muted-foreground"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="space-y-2">
            <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
              Chapters for {currentBook.name}
            </p>
            <div className="grid grid-cols-8 sm:grid-cols-10 gap-1">
              {Array.from({ length: currentBook.chapters }, (_, i) => i + 1).map((ch) => (
                <button
                  key={ch}
                  onClick={() => {
                    setChapter(ch);
                    setShowBookPicker(false);
                    scrollContainerRef.current?.scrollTo({ top: 0 });
                  }}
                  className={cn(
                    'h-8 rounded-lg text-xs font-semibold transition-colors',
                    ch === chapter
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-surface-low hover:bg-surface-mid'
                  )}
                >
                  {ch}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-2 border-t border-border/50">
            {filteredBooks.map((b) => (
              <button
                key={b.id}
                onClick={() => {
                  setBookId(b.id);
                  setChapter(1);
                }}
                className={cn(
                  'px-2.5 py-1.5 rounded-lg text-left text-xs font-medium transition-colors truncate',
                  b.id === bookId
                    ? 'bg-secondary text-secondary-foreground font-semibold'
                    : 'hover:bg-surface-low'
                )}
              >
                {b.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search / Quick Jump Drawer */}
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
                      setBookId(r.book);
                      setChapter(r.chapter);
                      pendingScrollVerses.current = [r.verse];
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

      {/* Subtle hint bar */}
      <div className="shrink-0 px-4 py-1.5 bg-surface-low/60 text-[11px] text-muted-foreground flex items-center justify-between">
        <span className="flex items-center gap-1.5">
          <Sparkles className="w-3 h-3 text-secondary dark:text-primary" />
          Tap any verse to highlight it in your note area
        </span>
        <span className="font-semibold uppercase tracking-wider text-[10px] opacity-75">
          {activeVersion}
        </span>
      </div>

      {/* Chapter Reading Area */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-5 py-6 pb-28">
        <div className="max-w-xl mx-auto">
          <div className="mb-6">
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
              {currentBook.testament === 'OT' ? 'Old Testament' : 'New Testament'} · {activeVersion}
            </p>
            <h2 className="font-serif text-3xl font-bold tracking-tight mt-1">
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
            <div className="space-y-2.5" style={{ fontSize: `${fontSize}px`, lineHeight: 1.8 }}>
              {verses.map((v) => {
                const isSelected = selectedVerses.includes(v.verse);
                const linkedAnchor = verseAnchorMap.get(v.verse);
                const isFlashing = flashVerses.includes(v.verse);
                const colorMeta = linkedAnchor ? HIGHLIGHT_COLORS[linkedAnchor.color] : null;

                return (
                  <div
                    key={v.verse}
                    ref={(el) => {
                      verseRefs.current[v.verse] = el;
                    }}
                    onClick={() => toggleVerse(v.verse)}
                    className={cn(
                      'group relative px-1.5 py-0.5 rounded-lg cursor-pointer transition-colors font-serif',
                      isFlashing && 'verse-flash',
                      !linkedAnchor && !isSelected && 'hover:bg-surface-low/60'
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
