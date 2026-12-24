import React, { useMemo, useState } from 'react';
import { ArrowLeft, Search, X } from 'lucide-react';
import { HIGHLIGHT_COLORS, HighlightColor, SermonNote } from '@/types';
import { cn, formatRelativeDate } from '@/lib/utils';

interface SearchResultsPageProps {
  initialQuery: string;
  notes: SermonNote[];
  onBack: () => void;
  onOpenNote: (noteId: string) => void;
}

const PASTEL_DOTS: HighlightColor[] = ['orange', 'green', 'pink', 'blue', 'purple', 'yellow'];

function getMatchSnippet(note: SermonNote, query: string): string {
  const plain = (note.body || '').replace(/\s+/g, ' ').trim();
  const q = query.trim().toLowerCase();
  if (q && plain) {
    const idx = plain.toLowerCase().indexOf(q);
    if (idx >= 0) {
      const start = Math.max(0, idx - 40);
      const end = Math.min(plain.length, idx + q.length + 88);
      return `${start > 0 ? '…' : ''}${plain.slice(start, end)}${end < plain.length ? '…' : ''}`;
    }
  }
  if (q) {
    const anchorMatch = note.anchors.find(
      (a) =>
        a.reference.toLowerCase().includes(q) ||
        (a.textSnapshot || '').toLowerCase().includes(q)
    );
    if (anchorMatch) {
      return `${anchorMatch.reference}: ${anchorMatch.textSnapshot || ''}`.trim();
    }
  }
  if (plain) return plain;
  if (note.anchors.length > 0) return `${note.anchors[0].reference}: ${note.anchors[0].textSnapshot}`;
  return 'Tap to open note';
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-primary/45 text-foreground rounded px-0.5 font-semibold">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export function SearchResultsPage({
  initialQuery,
  notes,
  onBack,
  onOpenNote,
}: SearchResultsPageProps) {
  const [draft, setDraft] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery.trim());

  const matches = useMemo(() => {
    const q = activeQuery.trim().toLowerCase();
    if (!q) return [];
    return [...notes]
      .filter(
        (n) =>
          (n.title || '').toLowerCase().includes(q) ||
          (n.body || '').toLowerCase().includes(q) ||
          (n.speaker || '').toLowerCase().includes(q) ||
          (n.series || '').toLowerCase().includes(q) ||
          (n.tags || []).some((t) => t.toLowerCase().includes(q)) ||
          n.anchors.some(
            (a) =>
              a.reference.toLowerCase().includes(q) ||
              a.version.toLowerCase().includes(q) ||
              (a.textSnapshot || '').toLowerCase().includes(q)
          )
      )
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [notes, activeQuery]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    setActiveQuery(cleaned);
    (document.activeElement as HTMLElement | null)?.blur?.();
  };

  return (
    <div className="min-h-full bg-background flex flex-col">
      {/* Sticky Search Header */}
      <header className="sticky top-0 z-20 bg-background/92 backdrop-blur-md border-b border-border/50">
        <div className="max-w-xl mx-auto px-4 py-3 flex items-center gap-2.5">
          <button
            onClick={onBack}
            className="w-9 h-9 rounded-full hover:bg-surface-low flex items-center justify-center shrink-0 transition-colors"
            aria-label="Back"
            title="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <form
            onSubmit={handleSubmit}
            className="flex-1 min-w-0 flex items-center gap-1.5 rounded-2xl bg-card border border-border/70 shadow-sm pl-3.5 pr-1 py-1 focus-within:ring-2 focus-within:ring-primary/60"
          >
            <input
              type="search"
              enterKeyHint="search"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Search notes, tags, or verses…"
              className="flex-1 min-w-0 bg-transparent py-1 text-sm outline-none placeholder:text-muted-foreground/60 [&::-webkit-search-cancel-button]:hidden"
            />
            {draft && (
              <button
                type="button"
                onClick={() => setDraft('')}
                className="p-1.5 rounded-full hover:bg-surface-low text-muted-foreground shrink-0"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="submit"
              aria-label="Search"
              title="Search"
              className="w-8 h-8 rounded-xl btn-honey flex items-center justify-center shrink-0 active:scale-95 transition-transform"
            >
              <Search className="w-4 h-4 stroke-[2.5]" />
            </button>
          </form>
        </div>
      </header>

      <main className="w-full max-w-xl mx-auto px-5 py-6 pb-20 space-y-4 flex-1">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-sm font-extrabold tracking-tight">
            {matches.length} {matches.length === 1 ? 'result' : 'results'}
            {activeQuery ? (
              <span className="text-muted-foreground font-semibold">
                {' '}for &ldquo;{activeQuery}&rdquo;
              </span>
            ) : null}
          </h1>
        </div>

        {matches.length === 0 ? (
          <div className="rounded-3xl bg-card border border-border/50 p-10 text-center space-y-2">
            <div className="w-11 h-11 rounded-full bg-surface-low mx-auto flex items-center justify-center text-muted-foreground">
              <Search className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold">No matching notes found</p>
            <p className="text-xs text-muted-foreground">
              Try a different keyword, speaker, tag, or scripture reference.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {matches.map((note, idx) => {
              const tint = HIGHLIGHT_COLORS[PASTEL_DOTS[idx % PASTEL_DOTS.length]];
              const snippet = getMatchSnippet(note, activeQuery);
              return (
                <button
                  key={note.id}
                  onClick={() => onOpenNote(note.id)}
                  className="w-full rounded-2xl bg-card border border-border/60 shadow-[0_4px_14px_rgba(40,35,31,0.04)] hover:border-primary/60 p-4 sm:p-5 flex flex-col gap-2.5 text-left transition-all active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={cn('w-2 h-2 rounded-full shrink-0', tint.dot)} />
                      <h2 className="text-sm font-bold truncate">
                        <HighlightMatch text={note.title || 'Untitled Note'} query={activeQuery} />
                      </h2>
                    </div>
                    <span className="text-[10px] font-semibold text-muted-foreground shrink-0">
                      {formatRelativeDate(note.updatedAt)}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-muted-foreground line-clamp-3 pl-[18px]">
                    <HighlightMatch text={snippet} query={activeQuery} />
                  </p>

                  <div className="flex items-center justify-between gap-2 pl-[18px] pt-1">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      {(note.tags || []).slice(0, 3).map((t) => (
                        <span
                          key={t}
                          className="px-2.5 py-0.5 rounded-full bg-surface-low text-[10px] font-semibold text-foreground/80"
                        >
                          <HighlightMatch text={t} query={activeQuery} />
                        </span>
                      ))}
                      {note.anchors.length > 0 && (
                        <span className="text-[10px] font-semibold text-muted-foreground">
                          {note.anchors.length} {note.anchors.length === 1 ? 'verse' : 'verses'}
                        </span>
                      )}
                    </div>
                    <span className="text-[10px] font-semibold text-muted-foreground shrink-0">
                      {note.date}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
