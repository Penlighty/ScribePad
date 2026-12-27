import React, { useEffect, useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import { BIBLE_BOOKS, fetchChapter, findBookByName, getBookById } from '@/services/bible';
import { parseScriptureReference } from '@/lib/scripture-utils';
import { cn } from '@/lib/utils';

interface BibleReferencePickerProps {
  bookId: number;
  chapter: number;
  verse: number;
  onSelect: (bookId: number, chapter: number, verse: number) => void;
  onClose: () => void;
}

function getBookSectionClass(id: number): string {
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
}

export function BibleReferencePicker({
  bookId,
  chapter,
  verse,
  onSelect,
  onClose,
}: BibleReferencePickerProps) {
  const [pickerStep, setPickerStep] = useState<'book' | 'chapter' | 'verse'>('book');
  const [pickerBookId, setPickerBookId] = useState(bookId);
  const [pickerChapter, setPickerChapter] = useState(chapter);
  const [pickerVerseCount, setPickerVerseCount] = useState(36);
  const [testamentFilter, setTestamentFilter] = useState<'ALL' | 'OT' | 'NT'>('ALL');
  const [showPickerSearch, setShowPickerSearch] = useState(false);
  const [bookFilter, setBookFilter] = useState('');

  const pickerBook = useMemo(() => getBookById(pickerBookId), [pickerBookId]);

  // Fetch accurate verse count when stepping into verse grid
  useEffect(() => {
    if (pickerStep !== 'verse') return;
    let cancelled = false;
    fetchChapter('KJV', pickerBookId, pickerChapter)
      .then((list) => {
        if (!cancelled) setPickerVerseCount(Math.max(1, list.length));
      })
      .catch(() => {
        if (!cancelled) setPickerVerseCount(50);
      });
    return () => {
      cancelled = true;
    };
  }, [pickerStep, pickerBookId, pickerChapter]);

  const filteredBooks = useMemo(() => {
    const q = bookFilter.trim().toLowerCase();
    const aliasMatch = q ? findBookByName(q.replace(/\s+\d.*$/, '')) : undefined;
    return BIBLE_BOOKS.filter((b) => {
      if (testamentFilter === 'OT' && b.id > 39) return false;
      if (testamentFilter === 'NT' && b.id < 40) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.abbr.toLowerCase().includes(q) ||
        aliasMatch?.id === b.id
      );
    });
  }, [bookFilter, testamentFilter]);

  const smartJumpTarget = useMemo(() => {
    const raw = bookFilter.trim();
    if (!raw || !/\d/.test(raw)) return null;
    const parsed = parseScriptureReference(raw);
    if (!parsed) return null;
    const b = findBookByName(parsed.bookName);
    if (!b) return null;
    const ch = Math.max(1, Math.min(b.chapters, parsed.chapter));
    const v = parsed.startVerse || 1;
    return {
      bookId: b.id,
      chapter: ch,
      verse: v,
      label: `${b.name} ${ch}:${v}`,
    };
  }, [bookFilter]);

  const otBooks = filteredBooks.filter((b) => b.id <= 39);
  const ntBooks = filteredBooks.filter((b) => b.id >= 40);

  const renderBookBtn = (b: (typeof filteredBooks)[number]) => (
    <button
      key={b.id}
      type="button"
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

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-16 px-3">
      <div
        className="absolute inset-0 bg-black/25 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-md rounded-2xl bg-card border border-border/80 shadow-[0_18px_40px_rgba(40,35,31,0.22)] overflow-hidden flex flex-col max-h-[72vh]">
        {/* Compact Picker Header: 3-Step Tabs + Search Icon Toggle + Close */}
        <div className="shrink-0 p-2.5 pb-2 space-y-2 border-b border-border/50">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1 bg-surface-low p-0.5 rounded-full">
              <button
                type="button"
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
                type="button"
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
                type="button"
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
                onClick={onClose}
                className="p-1.5 rounded-full hover:bg-surface-mid text-muted-foreground"
                title="Close picker"
                aria-label="Close picker"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Optional Search / Smart Jump Input — only shown when user taps Search icon */}
          {showPickerSearch && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (smartJumpTarget) {
                  onSelect(smartJumpTarget.bookId, smartJumpTarget.chapter, smartJumpTarget.verse);
                } else if (filteredBooks.length === 1) {
                  setPickerBookId(filteredBooks[0].id);
                  setPickerStep('chapter');
                  setBookFilter('');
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

          {showPickerSearch && smartJumpTarget && (
            <button
              type="button"
              onClick={() =>
                onSelect(smartJumpTarget.bookId, smartJumpTarget.chapter, smartJumpTarget.verse)
              }
              className="w-full px-3 py-1.5 rounded-xl btn-honey text-xs font-bold flex items-center justify-between"
            >
              <span>Study {smartJumpTarget.label}</span>
              <span>→</span>
            </button>
          )}

          {/* Contextual OT/NT Filter */}
          {pickerStep === 'book' && (
            <div className="flex items-center gap-0.5 bg-surface-low p-0.5 rounded-full w-fit">
              {(['ALL', 'OT', 'NT'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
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
          )}
        </div>

        {/* Scrollable Picker Grid */}
        <div className="flex-1 overflow-y-auto p-2.5">
          {pickerStep === 'book' && (
            filteredBooks.length === 0 ? (
              <div className="py-5 text-center text-xs text-muted-foreground">
                No book matches &ldquo;{bookFilter}&rdquo;
              </div>
            ) : (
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
            )
          )}

          {pickerStep === 'chapter' && (
            <div className="grid grid-cols-7 gap-1">
              {Array.from({ length: pickerBook.chapters }, (_, i) => i + 1).map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => {
                    setPickerChapter(ch);
                    setPickerStep('verse');
                  }}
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
                  type="button"
                  onClick={() => onSelect(pickerBookId, pickerChapter, vNum)}
                  className={cn(
                    'h-9 rounded-xl text-xs font-bold transition-colors',
                    vNum === verse && pickerBookId === bookId && pickerChapter === chapter
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-surface-low/75 hover:bg-primary hover:text-primary-foreground'
                  )}
                >
                  {vNum}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
