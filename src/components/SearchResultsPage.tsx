import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BookOpen, Loader2, Search, Sparkles, X } from 'lucide-react';
import { HIGHLIGHT_COLORS, HighlightColor, SermonNote } from '@/types';
import { cn, formatRelativeDate } from '@/lib/utils';
import { BibleSearchResult, getBookById, searchBible } from '@/services/bible';
import {
  SmartNoteMatch,
  getSmartNoteSnippet,
  searchNotesSmart,
} from '@/services/semantic-search';

interface SearchResultsPageProps {
  initialQuery: string;
  notes: SermonNote[];
  activeVersion?: string;
  onBack: () => void;
  onOpenNote: (noteId: string) => void;
  onJumpToBible?: (target: { bookId: number; chapter: number; verses: number[]; version: string }) => void;
}

const PASTEL_DOTS: HighlightColor[] = ['orange', 'green', 'pink', 'blue', 'purple', 'yellow'];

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
  activeVersion = 'NKJV',
  onBack,
  onOpenNote,
  onJumpToBible,
}: SearchResultsPageProps) {
  const [draft, setDraft] = useState(initialQuery);
  const [activeQuery, setActiveQuery] = useState(initialQuery.trim());
  const [noteMatches, setNoteMatches] = useState<SmartNoteMatch[]>([]);
  const [bibleMatches, setBibleMatches] = useState<BibleSearchResult[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [usedSemantic, setUsedSemantic] = useState(false);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    let cancelled = false;
    const q = activeQuery.trim();
    if (!q) {
      setNoteMatches([]);
      setBibleMatches([]);
      setUsedSemantic(false);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    Promise.all([
      searchNotesSmart(notes, q),
      searchBible(q, activeVersion).catch(() => [] as BibleSearchResult[]),
    ])
      .then(([notesRes, bibleRes]) => {
        if (cancelled) return;
        setNoteMatches(notesRes.matches);
        setBibleMatches(bibleRes.slice(0, 8));
        setUsedSemantic(
          notesRes.usedSemanticModel || bibleRes.some((r) => r.matchType === 'semantic')
        );
      })
      .finally(() => {
        if (!cancelled) setIsSearching(false);
      });

    return () => {
      cancelled = true;
    };
  }, [activeQuery, notes, activeVersion]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    setActiveQuery(cleaned);
    (document.activeElement as HTMLElement | null)?.blur?.();
  };

  const totalResults = noteMatches.length + bibleMatches.length;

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
              ref={searchInputRef}
              type="search"
              enterKeyHint="search"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Search notes, tags, or scripture meaning…"
              className="flex-1 min-w-0 bg-transparent py-1 text-sm outline-none placeholder:text-muted-foreground/60 [&::-webkit-search-cancel-button]:hidden"
            />
            {draft && (
              <button
                type="button"
                onClick={() => {
                  setDraft('');
                  searchInputRef.current?.focus();
                }}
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
              {isSearching ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Search className="w-4 h-4 stroke-[2.5]" />
              )}
            </button>
          </form>
        </div>
      </header>

      <main className="w-full max-w-xl mx-auto px-5 py-6 pb-20 space-y-5 flex-1">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h1 className="text-sm font-extrabold tracking-tight">
            {totalResults} {totalResults === 1 ? 'result' : 'results'}
            {activeQuery ? (
              <span className="text-muted-foreground font-semibold">
                {' '}for &ldquo;{activeQuery}&rdquo;
              </span>
            ) : null}
          </h1>
          {usedSemantic && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary/15 text-[10px] font-bold text-foreground">
              <Sparkles className="w-3 h-3 text-primary" />
              AI Semantic Match
            </span>
          )}
        </div>

        {isSearching && totalResults === 0 ? (
          <div className="rounded-3xl bg-card border border-border/50 p-10 text-center space-y-2">
            <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary" />
            <p className="text-xs text-muted-foreground">Searching notes and Scripture meaning…</p>
          </div>
        ) : totalResults === 0 ? (
          <div className="rounded-3xl bg-card border border-border/50 p-10 text-center space-y-2">
            <div className="w-11 h-11 rounded-full bg-surface-low mx-auto flex items-center justify-center text-muted-foreground">
              <Search className="w-5 h-5" />
            </div>
            <p className="text-sm font-bold">No matching notes or verses found</p>
            <p className="text-xs text-muted-foreground">
              Try a different keyword, speaker, tag, or download Smart Cross-Translation Search in Settings.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Matching Sermon Notes */}
            {noteMatches.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
                  Matching Notes ({noteMatches.length})
                </h2>
                <div className="space-y-3">
                  {noteMatches.map(({ note, matchKind }, idx) => {
                    const tint = HIGHLIGHT_COLORS[PASTEL_DOTS[idx % PASTEL_DOTS.length]];
                    const snippet = getSmartNoteSnippet(note, activeQuery);
                    return (
                      <button
                        key={note.id}
                        onClick={() => onOpenNote(note.id)}
                        className="w-full rounded-2xl bg-card border border-border/60 shadow-[0_4px_14px_rgba(40,35,31,0.04)] hover:border-primary/60 p-4 sm:p-5 flex flex-col gap-2.5 text-left transition-all active:scale-[0.99]"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className={cn('w-2 h-2 rounded-full shrink-0', tint.dot)} />
                            <h3 className="text-sm font-bold truncate">
                              <HighlightMatch text={note.title || 'Untitled Note'} query={activeQuery} />
                            </h3>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {matchKind === 'related' && (
                              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-primary/15 text-[9px] font-bold text-foreground">
                                <Sparkles className="w-2.5 h-2.5 text-primary" />
                                Related
                              </span>
                            )}
                            <span className="text-[10px] font-semibold text-muted-foreground">
                              {formatRelativeDate(note.updatedAt)}
                            </span>
                          </div>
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
              </section>
            )}

            {/* Cross-Translation / Semantic Bible Verses in user's active translation */}
            {bibleMatches.length > 0 && (
              <section className="space-y-3">
                <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
                  Matching Scriptures · {activeVersion} ({bibleMatches.length})
                </h2>
                <div className="space-y-2.5">
                  {bibleMatches.map((r) => {
                    const bk = getBookById(r.book);
                    return (
                      <button
                        key={`${r.book}_${r.chapter}_${r.verse}`}
                        type="button"
                        onClick={() =>
                          onJumpToBible?.({
                            bookId: r.book,
                            chapter: r.chapter,
                            verses: [r.verse],
                            version: activeVersion,
                          })
                        }
                        className="w-full rounded-2xl bg-card border border-border/60 hover:border-primary/60 p-4 text-left space-y-1.5 transition-all active:scale-[0.99]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-secondary dark:text-primary">
                            <BookOpen className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              {bk.name} {r.chapter}:{r.verse}
                            </span>
                            <span className="text-[10px] font-semibold text-muted-foreground">
                              ({activeVersion})
                            </span>
                          </span>
                          {r.matchType && r.matchType !== 'exact' && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/15 text-[9px] font-bold text-foreground shrink-0">
                              <Sparkles className="w-2.5 h-2.5 text-primary" />
                              {r.matchType === 'semantic' ? 'Meaning Match' : 'Cross-Translation'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs leading-relaxed text-foreground/85 font-serif line-clamp-3">
                          {r.text}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
