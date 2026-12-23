import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  FileText,
  Pin,
  Plus,
  Search,
  Settings,
  User,
} from 'lucide-react';
import { HIGHLIGHT_COLORS, ScriptureAnchor, SermonNote } from '@/types';
import { cn, formatRelativeDate } from '@/lib/utils';

interface LibraryViewProps {
  notes: SermonNote[];
  floatingBubbleEnabled: boolean;
  onCreateNote: () => void;
  onOpenNote: (noteId: string, jumpTo?: ScriptureAnchor) => void;
  onOpenSettings: () => void;
  onOpenQuickNote: () => void;
}

export function LibraryView({
  notes,
  floatingBubbleEnabled,
  onCreateNote,
  onOpenNote,
  onOpenSettings,
  onOpenQuickNote,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');

  const allTags = useMemo(() => {
    const set = new Set<string>();
    notes.forEach((n) => n.tags.forEach((t) => set.add(t)));
    return Array.from(set).sort();
  }, [notes]);

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return notes
      .filter((n) => {
        if (selectedTag !== 'ALL' && !n.tags.includes(selectedTag)) return false;
        if (!q) return true;
        return (
          n.title.toLowerCase().includes(q) ||
          n.speaker.toLowerCase().includes(q) ||
          n.series.toLowerCase().includes(q) ||
          n.body.toLowerCase().includes(q) ||
          n.anchors.some(
            (a) =>
              a.reference.toLowerCase().includes(q) ||
              a.note.toLowerCase().includes(q) ||
              a.version.toLowerCase().includes(q)
          )
        );
      })
      .sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      });
  }, [notes, query, selectedTag]);

  const totalAnchors = useMemo(
    () => notes.reduce((acc, n) => acc + n.anchors.length, 0),
    [notes]
  );

  return (
    <div className="min-h-full bg-background">
      {/* Top Editorial Header */}
      <header className="sticky top-0 z-20 bg-background/85 backdrop-blur-md border-b border-border/50">
        <div className="max-w-5xl mx-auto px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-2xl btn-lime-gradient flex items-center justify-center shadow-sm font-serif font-bold text-lg">
              S
            </div>
            <div>
              <h1 className="text-base font-extrabold tracking-tight leading-none">ScribePad</h1>
              <p className="text-[11px] text-muted-foreground mt-0.5">Sermon Notes &amp; Bible</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onOpenQuickNote}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-semibold transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-secondary dark:text-primary" />
              Quick Scripture
            </button>
            <button
              onClick={onOpenSettings}
              className="p-2 rounded-full bg-surface-low hover:bg-surface-mid text-muted-foreground hover:text-foreground transition-colors"
              title="Settings, Floating Icon & Widgets"
            >
              <Settings className="w-4 h-4" />
            </button>
            <button
              onClick={onCreateNote}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full btn-lime-gradient text-xs font-bold shadow-sm transition-all"
            >
              <Plus className="w-4 h-4" />
              New Note
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-5 py-8 space-y-8 pb-24">
        {/* Hero Intro & Quick Stats */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-5">
          <div className="space-y-2 max-w-xl">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-secondary dark:text-primary">
              Your Sermon Library
            </p>
            <h2 className="text-3xl sm:text-4xl font-extrabold tracking-tight leading-[1.1]">
              Capture the Word alongside the passage.
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              Open any note side-by-side with the Bible, tap verses to record them in their exact translation, and jump back anytime.
            </p>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="px-4 py-3 rounded-2xl bg-surface-low">
              <p className="text-2xl font-extrabold leading-none">{notes.length}</p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mt-1">
                Sermon Notes
              </p>
            </div>
            <div className="px-4 py-3 rounded-2xl bg-surface-low">
              <p className="text-2xl font-extrabold leading-none">{totalAnchors}</p>
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mt-1">
                Linked Verses
              </p>
            </div>
          </div>
        </div>

        {/* Search & Tag Filters */}
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search sermons, speakers, or Bible references (e.g. Romans 8, KJV)…"
              className="w-full pl-11 pr-4 py-3 rounded-2xl bg-card border border-border/70 text-sm outline-none focus:ring-2 focus:ring-primary/50 shadow-sm"
            />
          </div>

          {allTags.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                onClick={() => setSelectedTag('ALL')}
                className={cn(
                  'px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-colors',
                  selectedTag === 'ALL'
                    ? 'bg-foreground text-background'
                    : 'bg-surface-low hover:bg-surface-mid text-muted-foreground'
                )}
              >
                All Notes
              </button>
              {allTags.map((tag) => (
                <button
                  key={tag}
                  onClick={() => setSelectedTag(tag)}
                  className={cn(
                    'px-3.5 py-1.5 rounded-full text-xs font-semibold shrink-0 transition-colors',
                    selectedTag === tag
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-surface-low hover:bg-surface-mid text-muted-foreground'
                  )}
                >
                  #{tag}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Sermon Note Cards Grid */}
        {filteredNotes.length === 0 ? (
          <div className="rounded-3xl bg-surface-low p-12 text-center space-y-3">
            <FileText className="w-10 h-10 text-muted-foreground/50 mx-auto" />
            <h3 className="text-lg font-bold">No matching notes</h3>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto">
              Start a fresh sermon note and open the Bible split-screen to link passages as you listen.
            </p>
            <button
              onClick={onCreateNote}
              className="mt-2 inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full btn-lime-gradient text-xs font-bold"
            >
              <Plus className="w-4 h-4" /> Create Sermon Note
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {filteredNotes.map((note) => (
              <div
                key={note.id}
                onClick={() => onOpenNote(note.id)}
                className="group rounded-3xl bg-card p-5 border border-border/50 hover:border-primary/60 shadow-[0_8px_30px_rgba(25,28,28,0.03)] hover:shadow-[0_12px_36px_rgba(25,28,28,0.07)] cursor-pointer transition-all flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      {note.series && (
                        <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-secondary dark:text-primary mb-1 truncate">
                          {note.series}
                        </p>
                      )}
                      <h3 className="text-lg font-bold tracking-tight leading-snug group-hover:text-secondary dark:group-hover:text-primary transition-colors">
                        {note.title || 'Untitled Sermon Note'}
                      </h3>
                    </div>
                    {note.pinned && (
                      <span className="p-1.5 rounded-full bg-primary/20 text-foreground shrink-0">
                        <Pin className="w-3.5 h-3.5 fill-current" />
                      </span>
                    )}
                  </div>

                  {(note.speaker || note.date) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {note.speaker && (
                        <span className="inline-flex items-center gap-1">
                          <User className="w-3 h-3" /> {note.speaker}
                        </span>
                      )}
                      {note.date && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="w-3 h-3" /> {note.date}
                        </span>
                      )}
                    </div>
                  )}

                  {note.body && (
                    <p className="text-sm text-muted-foreground line-clamp-3 leading-relaxed">
                      {note.body}
                    </p>
                  )}
                </div>

                {/* Clickable Scripture Pills right inside the Library card */}
                <div className="space-y-3 pt-2 border-t border-border/40">
                  {note.anchors.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {note.anchors.slice(0, 4).map((a) => (
                        <button
                          key={a.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenNote(note.id, a);
                          }}
                          className={cn(
                            'inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-transform hover:scale-[1.03]',
                            HIGHLIGHT_COLORS[a.color].bg,
                            HIGHLIGHT_COLORS[a.color].text
                          )}
                          title={`Open note directly to ${a.reference} (${a.version})`}
                        >
                          <BookOpen className="w-3 h-3" />
                          <span>{a.reference}</span>
                          <span className="opacity-70 text-[10px]">· {a.version}</span>
                        </button>
                      ))}
                      {note.anchors.length > 4 && (
                        <span className="px-2 py-1 text-[11px] text-muted-foreground font-semibold">
                          +{note.anchors.length - 4} more
                        </span>
                      )}
                    </div>
                  ) : (
                    <p className="text-[11px] text-muted-foreground italic">
                      No linked passages yet — tap to open Bible split-screen
                    </p>
                  )}

                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Updated {formatRelativeDate(note.updatedAt)}</span>
                    <span className="font-bold text-foreground/75 group-hover:text-secondary dark:group-hover:text-primary">
                      Open →
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Quick Status Footer for Floating Icon */}
        <div className="rounded-2xl bg-surface-low/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="space-y-0.5">
            <p className="font-bold">
              Floating Quick-Note Icon:{' '}
              <span className={floatingBubbleEnabled ? 'text-emerald-600 dark:text-emerald-400' : 'text-muted-foreground'}>
                {floatingBubbleEnabled ? 'Enabled' : 'Disabled'}
              </span>
            </p>
            <p className="text-muted-foreground">
              Drag the floating ScribePad bubble anywhere on screen to jot a note against any scripture instantly.
            </p>
          </div>
          <button
            onClick={onOpenSettings}
            className="px-4 py-2 rounded-full bg-card border border-border text-xs font-semibold hover:bg-surface-mid transition-colors shrink-0"
          >
            Widgets &amp; Settings
          </button>
        </div>
      </main>
    </div>
  );
}
