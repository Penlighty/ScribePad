import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  ScrollText,
  Search,
  X,
} from 'lucide-react';
import { getBookById } from '@/services/bible';
import {
  COMMENTARIES,
  type CommentaryChapterData,
  type CommentaryId,
  type DownloadedCommentaryMeta,
  formatCommentarySize,
  getActiveCommentaryId,
  getCommentaryChapter,
  getCommentaryInfo,
  getRecommendedCommentariesForBook,
  setActiveCommentaryId,
  splitCommentaryBlocks,
} from '@/services/commentaries';
import { type RecentStudyItem } from '@/services/study-data';
import { BibleReferencePicker } from '@/components/BibleReferencePicker';
import { AppSelect } from '@/components/ui/AppSelect';
import { cn } from '@/lib/utils';

export function CommentaryBlocks({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const blocks = useMemo(() => splitCommentaryBlocks(text), [text]);
  if (blocks.length === 0) return null;

  return (
    <div className={cn('space-y-2 text-xs sm:text-[13px] leading-relaxed text-foreground/90', className)}>
      {blocks.map((b, idx) =>
        b.kind === 'bullet' ? (
          <div key={idx} className="flex items-start gap-2 pl-1">
            <span
              className="mt-1.5 w-1.5 h-1.5 rounded-full bg-secondary/65 dark:bg-primary/75 shrink-0"
              aria-hidden="true"
            />
            <p className="min-w-0 flex-1">{b.text}</p>
          </div>
        ) : (
          <p key={idx}>{b.text}</p>
        )
      )}
    </div>
  );
}

interface BibleCommentariesTabProps {
  initialBookId: number;
  initialChapter: number;
  initialVerse?: number;
  initialCommentaryId?: CommentaryId;
  commentaryMeta: Partial<Record<CommentaryId, DownloadedCommentaryMeta>>;
  busyCommentaryId: CommentaryId | null;
  commentaryPct: number;
  onDownloadCommentary: (id: CommentaryId) => void;
  onCommentaryChange?: (id: CommentaryId) => void;
  onRecordRecent?: (item: Omit<RecentStudyItem, 'ts'>) => void;
  onOpenVerse?: (target: { bookId: number; chapter: number; verse: number }) => void;
  onSaveToNote: (payload: { topic: string; source: string; text: string }) => void;
}

export function BibleCommentariesTab({
  initialBookId,
  initialChapter,
  initialVerse = 1,
  initialCommentaryId,
  commentaryMeta,
  busyCommentaryId,
  commentaryPct,
  onDownloadCommentary,
  onCommentaryChange,
  onRecordRecent,
  onOpenVerse,
  onSaveToNote,
}: BibleCommentariesTabProps) {
  const [selectedId, setSelectedId] = useState<CommentaryId>(
    () => initialCommentaryId || getActiveCommentaryId()
  );
  const [bookId, setBookId] = useState<number>(initialBookId);
  const [chapter, setChapter] = useState<number>(initialChapter);
  const [focusVerse, setFocusVerse] = useState<number | undefined>(initialVerse);
  const [showPicker, setShowPicker] = useState(false);
  const [filterQuery, setFilterQuery] = useState('');

  const [chapterData, setChapterData] = useState<CommentaryChapterData | null>(null);
  const [fromOffline, setFromOffline] = useState(false);
  const [unavailableReason, setUnavailableReason] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [retryTick, setRetryTick] = useState(0);

  // Sync if caller switches target commentary/passage cleanly
  useEffect(() => {
    if (initialCommentaryId) {
      setSelectedId(initialCommentaryId);
      setActiveCommentaryId(initialCommentaryId);
    }
  }, [initialCommentaryId]);

  useEffect(() => {
    setBookId(initialBookId);
    setChapter(initialChapter);
    setFocusVerse(initialVerse);
  }, [initialBookId, initialChapter, initialVerse]);

  const book = getBookById(bookId);
  const info = getCommentaryInfo(selectedId);
  const isOfflineReady = Boolean(commentaryMeta[selectedId]);
  const isDownloadingThis = busyCommentaryId === selectedId;

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    setUnavailableReason('');

    getCommentaryChapter(selectedId, bookId, chapter)
      .then((res) => {
        if (cancelled) return;
        setChapterData(res.chapterData);
        setFromOffline(res.fromOffline);
        setUnavailableReason(res.unavailableReason || '');
        if (res.chapterData) {
          onRecordRecent?.({
            id: `commentary:${selectedId}:${bookId}:${chapter}`,
            kind: 'commentary',
            label: `${info.shortLabel} · ${book.name} ${chapter}`,
            sublabel: 'Commentary',
            bookId,
            chapter,
            verse: focusVerse || 1,
            commentaryId: selectedId,
          });
        }
      })
      .catch((err: any) => {
        if (cancelled) return;
        setChapterData(null);
        setLoadError(
          err?.message ||
            'Could not load commentary notes right now. Check connection or download for offline use.'
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId, bookId, chapter, retryTick, commentaryMeta[selectedId]]);

  const handleSelectCommentary = (nextId: CommentaryId) => {
    setSelectedId(nextId);
    setActiveCommentaryId(nextId);
    onCommentaryChange?.(nextId);
  };

  const handlePrevChapter = () => {
    setFilterQuery('');
    setFocusVerse(undefined);
    if (chapter > 1) {
      setChapter(chapter - 1);
      return;
    }
    if (bookId > 1) {
      const prevBook = getBookById(bookId - 1);
      setBookId(prevBook.id);
      setChapter(prevBook.chapters);
    }
  };

  const handleNextChapter = () => {
    setFilterQuery('');
    setFocusVerse(undefined);
    if (chapter < book.chapters) {
      setChapter(chapter + 1);
      return;
    }
    if (bookId < 66) {
      setBookId(bookId + 1);
      setChapter(1);
    }
  };

  const filteredSections = useMemo(() => {
    const sections = chapterData?.sections || [];
    const q = filterQuery.trim().toLowerCase();
    if (!q) return sections;
    return sections.filter(
      (s) =>
        String(s.v) === q ||
        `v${s.v}` === q ||
        s.text.toLowerCase().includes(q)
    );
  }, [chapterData, filterQuery]);

  const fallbackAlternatives = useMemo(
    () => getRecommendedCommentariesForBook(bookId).filter((c) => c.id !== selectedId).slice(0, 3),
    [bookId, selectedId]
  );

  const atCanonStart = bookId === 1 && chapter === 1;
  const atCanonEnd = bookId === 66 && chapter === book.chapters;

  return (
    <div className="space-y-3">
      {/* Commentary + Passage Controls Card */}
      <section className="rounded-2xl bg-card border border-border/60 p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="min-w-0 flex-1">
            <AppSelect
              value={selectedId}
              onChange={(val) => handleSelectCommentary(val as CommentaryId)}
              ariaLabel="Choose Bible commentary"
              menuTitle="Free Reputable Commentaries"
              align="left"
              menuMinWidth={305}
              triggerClassName="px-3 py-1.5 text-xs max-w-full"
              options={COMMENTARIES.map((c) => ({
                value: c.id,
                label: c.name,
                triggerLabel: `${c.shortLabel}${commentaryMeta[c.id] ? ' ✓' : ''}`,
                hint: `${c.coverageLabel} · ${c.description}`,
                badge: commentaryMeta[c.id] ? 'Offline' : c.tradition,
              }))}
            />
          </div>

          {/* Book/Chapter Picker & Prev/Next Stepper */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              disabled={atCanonStart}
              onClick={handlePrevChapter}
              className="w-7 h-7 rounded-full bg-surface-low hover:bg-surface-mid disabled:opacity-35 flex items-center justify-center transition-colors"
              aria-label="Previous chapter commentary"
              title="Previous chapter"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setShowPicker(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-extrabold transition-colors"
              title="Pick book or chapter"
            >
              <span>
                {book.name} {chapter}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
            </button>
            <button
              type="button"
              disabled={atCanonEnd}
              onClick={handleNextChapter}
              className="w-7 h-7 rounded-full bg-surface-low hover:bg-surface-mid disabled:opacity-35 flex items-center justify-center transition-colors"
              aria-label="Next chapter commentary"
              title="Next chapter"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Selected Commentary Metadata & Offline Pill */}
        <div className="flex items-center justify-between gap-2 flex-wrap text-[11px]">
          <div className="min-w-0 text-muted-foreground leading-snug">
            <span className="font-bold text-foreground">{info.name}</span>{' '}
            <span>· {info.tradition} · {info.coverageLabel}</span>
          </div>

          {isDownloadingThis ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-low text-[10px] font-bold tabular-nums shrink-0">
              <Loader2 className="w-3 h-3 animate-spin" />
              {commentaryPct}%
            </span>
          ) : isOfflineReady ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
              <Check className="w-3 h-3" />
              Offline Ready
            </span>
          ) : (
            <button
              type="button"
              disabled={busyCommentaryId !== null}
              onClick={() => onDownloadCommentary(selectedId)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-low hover:bg-surface-mid text-[10px] font-bold shrink-0 disabled:opacity-50 transition-colors"
              title={`Save ${info.shortLabel} for offline use`}
            >
              <Download className="w-3 h-3" />
              <span>Save Offline (~{formatCommentarySize(info.expectedBytes)})</span>
            </button>
          )}
        </div>

        {/* Filter Input within Chapter Commentary */}
        {chapterData && chapterData.sections.length > 0 && (
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={filterQuery}
              onChange={(e) => setFilterQuery(e.target.value)}
              placeholder={`Filter verse number or keyword in ${book.name} ${chapter}…`}
              className="w-full pl-8 pr-8 py-2 rounded-xl bg-surface-low/80 text-xs outline-none focus:ring-2 focus:ring-primary/50"
            />
            {filterQuery && (
              <button
                type="button"
                onClick={() => setFilterQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear commentary filter"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </section>

      {/* Content Area */}
      {loading ? (
        <div className="rounded-2xl bg-card border border-border/60 p-8 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin text-primary" />
          <span>
            Loading {info.shortLabel} on {book.name} {chapter}…
          </span>
        </div>
      ) : loadError ? (
        <div className="rounded-2xl bg-card border border-border/60 p-5 text-center space-y-3">
          <p className="text-xs text-muted-foreground">{loadError}</p>
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setRetryTick((t) => t + 1)}
              className="px-3.5 py-1.5 rounded-full bg-secondary text-secondary-foreground text-xs font-bold"
            >
              Retry
            </button>
            {!isOfflineReady && (
              <button
                type="button"
                disabled={busyCommentaryId !== null}
                onClick={() => onDownloadCommentary(selectedId)}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-bold disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Offline</span>
              </button>
            )}
          </div>
        </div>
      ) : unavailableReason || !chapterData ? (
        <div className="rounded-2xl bg-card border border-border/60 p-5 space-y-3">
          <div className="flex items-start gap-2.5">
            <ScrollText className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-xs font-extrabold">{book.name} {chapter} not in {info.shortLabel}</p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {unavailableReason || `${info.shortLabel} has no notes recorded for ${book.name} ${chapter}.`}
              </p>
            </div>
          </div>
          {fallbackAlternatives.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Switch commentary for {book.name}:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {fallbackAlternatives.map((alt) => (
                  <button
                    key={alt.id}
                    type="button"
                    onClick={() => handleSelectCommentary(alt.id)}
                    className="px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold transition-colors"
                  >
                    {alt.shortLabel}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Chapter Overview / Introduction */}
          {chapterData.intro && !filterQuery.trim() && (
            <article className="rounded-2xl bg-card border border-border/60 p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-secondary dark:text-primary">
                    Chapter Overview · {book.name} {chapter}
                  </h3>
                  <p className="text-[10px] text-muted-foreground">
                    {info.shortLabel} · {fromOffline ? 'Offline' : 'Live'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onSaveToNote({
                      topic: `${book.name} ${chapter} Overview`,
                      source: info.shortLabel,
                      text: chapterData.intro || '',
                    })
                  }
                  className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold shrink-0 transition-colors"
                >
                  + Note
                </button>
              </div>
              <CommentaryBlocks text={chapterData.intro} />
            </article>
          )}

          {/* Verse / Section Commentary Entries */}
          {filteredSections.length === 0 ? (
            <div className="rounded-2xl bg-card border border-border/60 p-5 text-center text-xs text-muted-foreground">
              No commentary notes matched &ldquo;{filterQuery}&rdquo; in {book.name} {chapter}.
            </div>
          ) : (
            filteredSections.map((sec, idx) => {
              const allSections = chapterData.sections;
              const fullIdx = allSections.findIndex((x) => x.v === sec.v);
              const nextSec = fullIdx >= 0 ? allSections[fullIdx + 1] : undefined;
              const rangeEnd = nextSec && nextSec.v > sec.v + 1 ? nextSec.v - 1 : null;
              const refLabel = rangeEnd
                ? `${book.name} ${chapter}:${sec.v}–${rangeEnd}`
                : `${book.name} ${chapter}:${sec.v}`;
              const isFocusedVerse =
                focusVerse !== undefined &&
                (sec.v === focusVerse ||
                  (rangeEnd !== null && focusVerse >= sec.v && focusVerse <= rangeEnd) ||
                  (!nextSec && focusVerse >= sec.v));

              return (
                <article
                  key={`${sec.v}-${idx}`}
                  className={cn(
                    'rounded-2xl bg-card border p-4 space-y-2 transition-colors',
                    isFocusedVerse
                      ? 'border-primary/70 ring-1 ring-primary/30'
                      : 'border-border/60'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="px-2 py-0.5 rounded-full bg-surface-low text-[11px] font-extrabold tracking-tight">
                        {rangeEnd ? `vv. ${sec.v}–${rangeEnd}` : `v. ${sec.v}`}
                      </span>
                      {isFocusedVerse && (
                        <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                          Selected
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          onSaveToNote({
                            topic: `${refLabel} (${info.shortLabel})`,
                            source: info.name,
                            text: sec.text,
                          })
                        }
                        className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold transition-colors"
                      >
                        + Note
                      </button>
                      {onOpenVerse && (
                        <button
                          type="button"
                          onClick={() => onOpenVerse({ bookId, chapter, verse: sec.v })}
                          className="inline-flex items-center gap-0.5 px-2.5 py-1 rounded-full bg-surface-low hover:bg-surface-mid text-[10px] font-bold transition-colors"
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>Read</span>
                          <ArrowUpRight className="w-3 h-3 opacity-65" />
                        </button>
                      )}
                    </div>
                  </div>

                  <CommentaryBlocks text={sec.text} />
                </article>
              );
            })
          )}

          {/* Attribution Footer */}
          <p className="text-[10px] text-muted-foreground text-center leading-relaxed px-2 pt-1">
            {info.attribution} · {fromOffline ? 'Loaded from device offline cache' : 'Free Use Bible API'}
          </p>
        </div>
      )}

      {showPicker && (
        <BibleReferencePicker
          bookId={bookId}
          chapter={chapter}
          verse={focusVerse || 1}
          onSelect={(bId, ch, vNum) => {
            setFilterQuery('');
            setBookId(bId);
            setChapter(ch);
            setFocusVerse(vNum);
            setShowPicker(false);
          }}
          onClose={() => setShowPicker(false)}
        />
      )}
    </div>
  );
}
