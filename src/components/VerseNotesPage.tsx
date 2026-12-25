import React from 'react';
import { ArrowLeft, ChevronRight } from 'lucide-react';
import { HIGHLIGHT_COLORS, HighlightColor, ReaderFont, ScriptureAnchor, SermonNote } from '@/types';
import { cn, formatRelativeDate } from '@/lib/utils';
import { NoteIcon } from '@/components/icons/ScribeIcons';

export interface VerseAnnotationMatch {
  note: SermonNote;
  anchor: ScriptureAnchor;
}

interface VerseNotesPageProps {
  reference: string;
  version: string;
  verseNumber: number;
  verseText: string;
  highlightColor?: HighlightColor;
  readerFont?: ReaderFont;
  readerFontWeight?: number;
  fontSize?: number;
  matches: VerseAnnotationMatch[];
  onOpenNoteAtAnchor: (noteId: string, anchorId: string) => void;
  onBack: () => void;
}

export function VerseNotesPage({
  reference,
  version,
  verseNumber,
  verseText,
  highlightColor,
  readerFont = 'serif',
  readerFontWeight = 400,
  fontSize = 16,
  matches,
  onOpenNoteAtAnchor,
  onBack,
}: VerseNotesPageProps) {
  const fontCls =
    readerFont === 'sans'
      ? 'font-sans'
      : readerFont === 'mono'
        ? 'font-mono'
        : 'font-serif';

  return (
    <div className="min-h-full bg-background flex flex-col">
      <header className="sticky top-0 z-20 bg-background/95 backdrop-blur-md border-b border-border/50">
        <div className="max-w-xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-surface-low text-sm font-semibold transition-colors"
            aria-label="Back to Bible"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Bible</span>
          </button>
          <h1 className="text-sm font-extrabold tracking-tight truncate">
            {reference} · {version}
          </h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="w-full max-w-xl mx-auto px-5 py-6 pb-20 space-y-6 flex-1">
        {/* Highlighted Scripture Card at Top */}
        <section
          className="rounded-3xl bg-card border border-border/60 p-5 sm:p-6 space-y-2.5"
          style={{ ['--sp-ui-scale' as any]: '1' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-muted-foreground">
              {reference} · {version}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-surface-low text-[10px] font-bold text-foreground/80">
              {matches.length} {matches.length === 1 ? 'note' : 'notes'}
            </span>
          </div>
          <p
            className={cn(fontCls, 'text-foreground leading-relaxed')}
            style={{ fontSize: `${fontSize}px`, fontWeight: readerFontWeight }}
          >
            <sup className="font-sans font-bold text-[0.7em] text-amber-600/90 dark:text-amber-400 mr-1.5">
              {verseNumber}
            </sup>
            <span
              className={cn(
                highlightColor && `bible-pen-highlight bible-pen-${highlightColor}`
              )}
            >
              {verseText}
            </span>
          </p>
        </section>

        {/* List of Every Note Referencing This Verse */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Annotated In
          </h2>
          <div className="space-y-2.5">
            {matches.map(({ note, anchor }) => {
              const colorMeta = HIGHLIGHT_COLORS[anchor.color] || HIGHLIGHT_COLORS.yellow;
              const preview =
                (anchor.note || '').trim() ||
                (note.body || '').replace(/\s+/g, ' ').trim() ||
                'Tap to view in note';

              return (
                <button
                  key={`${note.id}-${anchor.id}`}
                  onClick={() => onOpenNoteAtAnchor(note.id, anchor.id)}
                  className="w-full text-left rounded-2xl bg-card border border-border/60 hover:border-primary/60 p-4 flex items-center justify-between gap-3 transition-all active:scale-[0.99] shadow-[0_3px_12px_rgba(40,35,31,0.04)]"
                >
                  <div className="min-w-0 space-y-1.5 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={cn('w-2 h-2 rounded-full shrink-0', colorMeta.dot)} />
                      <h3 className="text-sm font-bold truncate">
                        {note.title || 'Untitled Note'}
                      </h3>
                    </div>
                    <p className="text-xs text-muted-foreground line-clamp-2 pl-4 leading-relaxed">
                      {preview}
                    </p>
                    <div className="flex items-center gap-2 pl-4 text-[10px] font-semibold text-muted-foreground">
                      <span className="inline-flex items-center gap-1">
                        <NoteIcon className="w-3 h-3" />
                        {anchor.reference} ({anchor.version})
                      </span>
                      <span>·</span>
                      <span>{formatRelativeDate(note.updatedAt)}</span>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
