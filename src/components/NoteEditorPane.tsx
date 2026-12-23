import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Check,
  ExternalLink,
  Pin,
  Plus,
  Tag,
  Trash2,
  User,
} from 'lucide-react';
import { HIGHLIGHT_COLORS, HighlightColor, ScriptureAnchor, SermonNote } from '@/types';
import { extractScriptureRefs, parseScriptureReference } from '@/lib/scripture-utils';
import { findBookByName } from '@/services/bible';
import { cn, formatRelativeDate } from '@/lib/utils';

interface NoteEditorPaneProps {
  note: SermonNote;
  isBibleOpen: boolean;
  activeAnchorId: string | null;
  autoDetectRefs: boolean;
  fontSize: number;
  onBack: () => void;
  onToggleBible: () => void;
  onUpdateNote: (updated: SermonNote) => void;
  onDeleteNote: (noteId: string) => void;
  onJumpToScripture: (target: {
    bookId: number;
    chapter: number;
    verses: number[];
    version: string;
  }) => void;
}

export function NoteEditorPane({
  note,
  isBibleOpen,
  activeAnchorId,
  autoDetectRefs,
  fontSize,
  onBack,
  onToggleBible,
  onUpdateNote,
  onDeleteNote,
  onJumpToScripture,
}: NoteEditorPaneProps) {
  const [newTag, setNewTag] = useState('');
  const anchorRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const updateField = <K extends keyof SermonNote>(key: K, value: SermonNote[K]) => {
    onUpdateNote({
      ...note,
      [key]: value,
      updatedAt: new Date().toISOString(),
    });
  };

  const handleAnchorChange = (anchorId: string, patch: Partial<ScriptureAnchor>) => {
    updateField(
      'anchors',
      note.anchors.map((a) => (a.id === anchorId ? { ...a, ...patch } : a))
    );
  };

  const handleRemoveAnchor = (anchorId: string) => {
    updateField(
      'anchors',
      note.anchors.filter((a) => a.id !== anchorId)
    );
  };

  const handleAddTag = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newTag.trim();
    if (!cleaned || note.tags.includes(cleaned)) return;
    updateField('tags', [...note.tags, cleaned]);
    setNewTag('');
  };

  const detectedBodyRefs = useMemo(() => {
    if (!autoDetectRefs) return [];
    return extractScriptureRefs(note.body);
  }, [note.body, autoDetectRefs]);

  const handleOpenDetectedRef = (rawRef: string) => {
    const parsed = parseScriptureReference(rawRef);
    if (!parsed) return;
    const book = findBookByName(parsed.bookName);
    if (!book) return;
    const verses: number[] = [];
    for (let v = parsed.startVerse; v <= parsed.endVerse; v++) verses.push(v);
    onJumpToScripture({
      bookId: book.id,
      chapter: parsed.chapter,
      verses,
      version: note.defaultVersion,
    });
  };

  React.useEffect(() => {
    if (!activeAnchorId) return;
    const el = anchorRefs.current[activeAnchorId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeAnchorId]);

  return (
    <div className="flex flex-col h-full bg-background overflow-hidden">
      {/* Note Header Toolbar */}
      <div className="shrink-0 px-4 py-2.5 border-b border-border/70 bg-card/80 backdrop-blur-sm flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-surface-low text-sm font-medium transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Library</span>
          </button>
          <span className="hidden md:flex items-center gap-1 text-[11px] text-muted-foreground">
            <Check className="w-3.5 h-3.5 text-emerald-500" />
            Saved {formatRelativeDate(note.updatedAt)}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => updateField('pinned', !note.pinned)}
            className={cn(
              'p-2 rounded-full transition-colors',
              note.pinned ? 'bg-primary/20 text-foreground' : 'hover:bg-surface-low text-muted-foreground'
            )}
            title={note.pinned ? 'Unpin note' : 'Pin note'}
          >
            <Pin className={cn('w-4 h-4', note.pinned && 'fill-current')} />
          </button>

          <button
            onClick={onToggleBible}
            className={cn(
              'flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all',
              isBibleOpen
                ? 'bg-secondary text-secondary-foreground'
                : 'btn-lime-gradient shadow-sm'
            )}
          >
            <BookOpen className="w-3.5 h-3.5" />
            {isBibleOpen ? 'Hide Bible' : 'Open Bible'}
          </button>

          <button
            onClick={() => {
              if (window.confirm('Delete this sermon note?')) onDeleteNote(note.id);
            }}
            className="p-2 rounded-full hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
            title="Delete note"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Editable Sermon Content */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-8 py-6">
        <div className="max-w-2xl mx-auto space-y-6 pb-24">
          {/* Sermon Metadata Block */}
          <div className="space-y-3">
            <input
              type="text"
              value={note.title}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="Sermon Title…"
              className="w-full bg-transparent text-2xl sm:text-3xl font-bold tracking-tight outline-none placeholder:text-muted-foreground/40"
            />

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
              <label className="flex items-center gap-1.5 bg-surface-low px-3 py-1.5 rounded-full">
                <User className="w-3.5 h-3.5" />
                <input
                  type="text"
                  value={note.speaker}
                  onChange={(e) => updateField('speaker', e.target.value)}
                  placeholder="Speaker"
                  className="bg-transparent outline-none w-28 sm:w-36 text-foreground placeholder:text-muted-foreground/60"
                />
              </label>

              <label className="flex items-center gap-1.5 bg-surface-low px-3 py-1.5 rounded-full">
                <Tag className="w-3.5 h-3.5" />
                <input
                  type="text"
                  value={note.series}
                  onChange={(e) => updateField('series', e.target.value)}
                  placeholder="Series / Service"
                  className="bg-transparent outline-none w-28 sm:w-36 text-foreground placeholder:text-muted-foreground/60"
                />
              </label>

              <label className="flex items-center gap-1.5 bg-surface-low px-3 py-1.5 rounded-full">
                <Calendar className="w-3.5 h-3.5" />
                <input
                  type="date"
                  value={note.date}
                  onChange={(e) => updateField('date', e.target.value)}
                  className="bg-transparent outline-none text-foreground"
                />
              </label>
            </div>

            {/* Tags */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {note.tags.map((t) => (
                <button
                  key={t}
                  onClick={() =>
                    updateField(
                      'tags',
                      note.tags.filter((x) => x !== t)
                    )
                  }
                  className="px-2.5 py-0.5 rounded-full bg-surface-mid text-[11px] font-semibold hover:bg-destructive/15 hover:text-destructive transition-colors"
                  title="Click to remove tag"
                >
                  #{t}
                </button>
              ))}
              <form onSubmit={handleAddTag} className="inline-flex items-center">
                <input
                  type="text"
                  value={newTag}
                  onChange={(e) => setNewTag(e.target.value)}
                  placeholder="+ tag"
                  className="w-16 focus:w-28 transition-all bg-transparent text-[11px] px-2 py-0.5 rounded-full border border-dashed border-border outline-none focus:border-primary"
                />
              </form>
            </div>
          </div>

          {/* Highlighted Scripture Anchors */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
                Linked Scriptures ({note.anchors.length})
              </h3>
              {!isBibleOpen && (
                <button
                  onClick={onToggleBible}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-secondary dark:text-primary hover:underline"
                >
                  <Plus className="w-3.5 h-3.5" /> Add from Bible
                </button>
              )}
            </div>

            {note.anchors.length === 0 ? (
              <div
                onClick={() => !isBibleOpen && onToggleBible()}
                className="rounded-2xl bg-surface-low/80 border border-dashed border-border p-5 text-center space-y-1.5 cursor-pointer hover:bg-surface-low transition-colors"
              >
                <p className="text-sm font-semibold">No passages highlighted yet</p>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Open the Bible side-by-side and tap any verse. It will lock the exact translation and appear right here for your note.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {note.anchors.map((anchor) => {
                  const colorMeta = HIGHLIGHT_COLORS[anchor.color];
                  const isFocused = activeAnchorId === anchor.id;

                  return (
                    <div
                      key={anchor.id}
                      ref={(el) => {
                        anchorRefs.current[anchor.id] = el;
                      }}
                      className={cn(
                        'rounded-2xl p-4 border-l-4 transition-all space-y-3',
                        colorMeta.bg,
                        colorMeta.border,
                        isFocused && 'ring-2 ring-primary shadow-md'
                      )}
                    >
                      {/* Clickable Reference Header — jumps Bible pane to exact passage + exact version */}
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <button
                          onClick={() =>
                            onJumpToScripture({
                              bookId: anchor.bookId,
                              chapter: anchor.chapter,
                              verses: anchor.verses,
                              version: anchor.version,
                            })
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-card/90 shadow-sm text-xs font-bold hover:scale-[1.02] transition-transform"
                          title={`Open ${anchor.reference} in ${anchor.version}`}
                        >
                          <BookOpen className={cn('w-3.5 h-3.5', colorMeta.text)} />
                          <span>{anchor.reference}</span>
                          <span className="px-1.5 py-0.5 rounded-full bg-surface-low text-[10px] font-bold">
                            {anchor.version}
                          </span>
                          <ExternalLink className="w-3 h-3 opacity-50" />
                        </button>

                        <div className="flex items-center gap-1.5">
                          {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
                            <button
                              key={c}
                              onClick={() => handleAnchorChange(anchor.id, { color: c })}
                              className={cn(
                                'w-3.5 h-3.5 rounded-full transition-transform',
                                HIGHLIGHT_COLORS[c].dot,
                                anchor.color === c ? 'ring-1 ring-offset-1 ring-foreground scale-110' : 'opacity-45 hover:opacity-100'
                              )}
                              title={`Highlight ${HIGHLIGHT_COLORS[c].label}`}
                            />
                          ))}
                          <button
                            onClick={() => handleRemoveAnchor(anchor.id)}
                            className="ml-1.5 p-1 rounded-full hover:bg-destructive/15 text-muted-foreground hover:text-destructive transition-colors"
                            title="Remove scripture link"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Recorded verse text snapshot */}
                      {anchor.textSnapshot && (
                        <blockquote className="font-serif italic text-sm leading-relaxed opacity-90 pl-1">
                          &ldquo;{anchor.textSnapshot}&rdquo;
                        </blockquote>
                      )}

                      {/* Sermon commentary written directly against this passage */}
                      <textarea
                        value={anchor.note}
                        onChange={(e) => handleAnchorChange(anchor.id, { note: e.target.value })}
                        placeholder={`Write your note for ${anchor.reference} (${anchor.version})…`}
                        rows={Math.max(2, Math.ceil((anchor.note.length || 40) / 68))}
                        className="w-full rounded-xl bg-card/75 focus:bg-card px-3.5 py-2.5 text-sm leading-relaxed outline-none focus:ring-2 focus:ring-primary/40 resize-none placeholder:text-muted-foreground/50 transition-colors"
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Freeform Sermon Outline & Notes */}
          <section className="space-y-3 pt-2">
            <h3 className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">
              Sermon Notes &amp; Outline
            </h3>
            <textarea
              value={note.body}
              onChange={(e) => updateField('body', e.target.value)}
              placeholder="Write your main sermon outline, points, prayers, or action steps here… References like John 3:16 are automatically detected below."
              style={{ fontSize: `${fontSize}px`, lineHeight: 1.7 }}
              className="w-full min-h-[240px] rounded-2xl bg-card p-5 border border-border/60 outline-none focus:ring-2 focus:ring-primary/40 resize-y placeholder:text-muted-foreground/45"
            />

            {/* Auto-detected clickable scripture chips */}
            {detectedBodyRefs.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] font-semibold text-muted-foreground mr-1">
                  Detected in notes:
                </span>
                {detectedBodyRefs.map((ref) => (
                  <button
                    key={ref}
                    onClick={() => handleOpenDetectedRef(ref)}
                    className="scribepad-ref-pill"
                    title={`Open ${ref} in Bible pane`}
                  >
                    <BookOpen className="w-3 h-3" />
                    {ref}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
