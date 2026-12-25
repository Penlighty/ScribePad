import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  FileText,
  Loader2,
} from 'lucide-react';
import { getBookById } from '@/services/bible';
import { getBookIntro } from '@/data/book-intros';
import { SermonNote } from '@/types';
import { cn } from '@/lib/utils';

interface StudyPassageBarProps {
  bookId: number;
  chapter: number;
  verse: number;
  verseCount: number;
  verseText: string;
  verseLoading: boolean;
  version: string;
  allowPicker?: boolean;
  allNotes?: SermonNote[];
  onOpenPicker: () => void;
  onPrevVerse: () => void;
  onNextVerse: () => void;
  onOpenInBible?: () => void;
  onOpenNote?: (noteId: string, anchorId?: string) => void;
}

export function StudyPassageBar({
  bookId,
  chapter,
  verse,
  verseCount,
  verseText,
  verseLoading,
  version,
  allowPicker = true,
  allNotes = [],
  onOpenPicker,
  onPrevVerse,
  onNextVerse,
  onOpenInBible,
  onOpenNote,
}: StudyPassageBarProps) {
  const [notesExpanded, setNotesExpanded] = useState(false);
  const book = getBookById(bookId);
  const intro = getBookIntro(bookId);

  const chapterNotes = useMemo(() => {
    const matches: {
      noteId: string;
      noteTitle: string;
      anchorId: string;
      reference: string;
      excerpt: string;
      isExactVerse: boolean;
    }[] = [];
    for (const n of allNotes) {
      for (const a of n.anchors || []) {
        if (a.bookId === bookId && a.chapter === chapter) {
          const isExactVerse = a.verses.includes(verse);
          matches.push({
            noteId: n.id,
            noteTitle: n.title || 'Untitled Note',
            anchorId: a.id,
            reference: a.reference,
            excerpt: a.note?.trim() || a.textSnapshot?.trim() || '',
            isExactVerse,
          });
        }
      }
    }
    return matches;
  }, [allNotes, bookId, chapter, verse]);

  const atCanonStart = bookId === 1 && chapter === 1 && verse <= 1;
  const atCanonEnd = bookId === 66 && chapter === book.chapters && verse >= verseCount;

  return (
    <section
      aria-label="Current study passage"
      className="rounded-2xl bg-card border border-border/60 p-3.5 space-y-2.5"
    >
      {/* Controls row: Reference Picker + ← → verse stepper + Open in Bible */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {allowPicker ? (
            <button
              type="button"
              onClick={onOpenPicker}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-xs sm:text-sm font-extrabold tracking-tight transition-colors min-w-0"
              title="Choose another Bible verse"
            >
              <span className="truncate">
                {book.name} {chapter}:{verse}
              </span>
              <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            </button>
          ) : (
            <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-surface-low text-xs sm:text-sm font-extrabold tracking-tight">
              {book.name} {chapter}:{verse}
            </span>
          )}

          <div className="inline-flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              disabled={atCanonStart}
              onClick={onPrevVerse}
              aria-label="Previous verse"
              title="Previous verse"
              className="w-7 h-7 rounded-full bg-surface-low hover:bg-surface-mid disabled:opacity-35 flex items-center justify-center transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={atCanonEnd}
              onClick={onNextVerse}
              aria-label="Next verse"
              title="Next verse"
              className="w-7 h-7 rounded-full bg-surface-low hover:bg-surface-mid disabled:opacity-35 flex items-center justify-center transition-colors"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="hidden sm:inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface-low text-muted-foreground">
            {intro.category}
          </span>
          {onOpenInBible && (
            <button
              type="button"
              onClick={onOpenInBible}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold text-foreground transition-colors"
              title={`Read ${book.name} ${chapter}:${verse} in ${version}`}
            >
              <BookOpen className="w-3 h-3" />
              <span>Read</span>
            </button>
          )}
        </div>
      </div>

      {/* Verse quote in active translation */}
      <div className="rounded-xl bg-surface-low/65 px-3 py-2.5">
        {verseLoading ? (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Loading {book.name} {chapter}:{verse} ({version})…</span>
          </div>
        ) : verseText ? (
          <p className="text-xs sm:text-[13px] leading-relaxed text-foreground/90 font-serif">
            “{verseText}”{' '}
            <span className="font-sans text-[10px] font-bold text-muted-foreground not-italic">
              · {version}
            </span>
          </p>
        ) : (
          <p className="text-xs text-muted-foreground italic">
            Verse preview unavailable offline for {version}.
          </p>
        )}
      </div>

      {/* Personal Notes link badge when user has notes on this chapter */}
      {chapterNotes.length > 0 && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setNotesExpanded((v) => !v)}
            aria-expanded={notesExpanded}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-primary/15 hover:bg-primary/25 text-foreground text-[11px] font-bold transition-colors"
          >
            <FileText className="w-3 h-3 text-amber-700 dark:text-amber-300" />
            <span>
              You have {chapterNotes.length} {chapterNotes.length === 1 ? 'note' : 'notes'} on {book.name} {chapter}
            </span>
            {notesExpanded ? (
              <ChevronUp className="w-3 h-3 text-muted-foreground" />
            ) : (
              <ChevronDown className="w-3 h-3 text-muted-foreground" />
            )}
          </button>

          {notesExpanded && (
            <div className="rounded-xl border border-border/50 bg-background/70 divide-y divide-border/40 overflow-hidden">
              {chapterNotes.map((cnItem) => (
                <div
                  key={`${cnItem.noteId}-${cnItem.anchorId}`}
                  className="px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-xs font-bold truncate">{cnItem.noteTitle}</p>
                      <span
                        className={cn(
                          'text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0',
                          cnItem.isExactVerse
                            ? 'bg-primary/25 text-foreground'
                            : 'bg-surface-low text-muted-foreground'
                        )}
                      >
                        {cnItem.reference}
                      </span>
                    </div>
                    {cnItem.excerpt && (
                      <p className="text-[11px] text-muted-foreground line-clamp-1 mt-0.5">
                        {cnItem.excerpt}
                      </p>
                    )}
                  </div>
                  {onOpenNote && (
                    <button
                      type="button"
                      onClick={() => onOpenNote(cnItem.noteId, cnItem.anchorId)}
                      className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-secondary hover:text-secondary-foreground text-[10px] font-bold shrink-0 transition-colors"
                    >
                      Open Note
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
