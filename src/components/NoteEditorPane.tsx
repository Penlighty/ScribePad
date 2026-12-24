import React, { useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Highlighter,
  Home,
  Pencil,
  Pin,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  HIGHLIGHT_COLORS,
  HighlightColor,
  NoteHighlight,
  ScriptureAnchor,
  SermonNote,
} from '@/types';
import { SCRIPTURE_REGEX, parseScriptureReference } from '@/lib/scripture-utils';
import { findBookByName } from '@/services/bible';
import { cn } from '@/lib/utils';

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

interface TextToken {
  type: 'text' | 'scripture' | 'highlight';
  value: string;
  highlight?: NoteHighlight;
  anchor?: ScriptureAnchor;
}

function tokenizeParagraph(
  text: string,
  highlights: NoteHighlight[],
  anchors: ScriptureAnchor[],
  autoDetectRefs: boolean
): TextToken[] {
  const candidates: Array<{
    start: number;
    end: number;
    type: 'scripture' | 'highlight';
    value: string;
    highlight?: NoteHighlight;
    anchor?: ScriptureAnchor;
  }> = [];

  // 1. User-created colored note highlights
  for (const hl of highlights) {
    if (!hl.phrase.trim()) continue;
    const lowerText = text.toLowerCase();
    const lowerPhrase = hl.phrase.toLowerCase();
    let idx = lowerText.indexOf(lowerPhrase);
    if (idx !== -1) {
      candidates.push({
        start: idx,
        end: idx + hl.phrase.length,
        type: 'highlight',
        value: text.slice(idx, idx + hl.phrase.length),
        highlight: hl,
      });
    }
  }

  // 2. Auto-detected scripture references
  if (autoDetectRefs) {
    const regex = new RegExp(SCRIPTURE_REGEX.source, 'gi');
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const refText = match[0].trim();
      const matchedAnchor = anchors.find(
        (a) => a.reference.toLowerCase().replace(/\s+/g, '') === refText.toLowerCase().replace(/\s+/g, '')
      );
      candidates.push({
        start: match.index,
        end: match.index + refText.length,
        type: 'scripture',
        value: refText,
        anchor: matchedAnchor,
      });
    }
  }

  // Sort by start index, preferring longer matches
  candidates.sort((a, b) => a.start - b.start || b.end - a.end);

  // Resolve overlaps greedily
  const accepted: typeof candidates = [];
  let cursor = 0;
  for (const c of candidates) {
    if (c.start >= cursor) {
      accepted.push(c);
      cursor = c.end;
    }
  }

  // Emit tokens
  const tokens: TextToken[] = [];
  let pos = 0;
  for (const c of accepted) {
    if (c.start > pos) {
      tokens.push({ type: 'text', value: text.slice(pos, c.start) });
    }
    tokens.push({
      type: c.type,
      value: c.value,
      highlight: c.highlight,
      anchor: c.anchor,
    });
    pos = c.end;
  }
  if (pos < text.length) {
    tokens.push({ type: 'text', value: text.slice(pos) });
  }
  return tokens;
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
  const [isEditing, setIsEditing] = useState(note.body.trim().length === 0);
  const [selectedPhrase, setSelectedPhrase] = useState('');
  const [highlightColor, setHighlightColor] = useState<HighlightColor>('orange');
  const [activeHighlight, setActiveHighlight] = useState<NoteHighlight | null>(null);
  const [showAnchors, setShowAnchors] = useState(true);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const anchorRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const highlights = note.highlights || [];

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

  const handleTextSelect = () => {
    const el = textareaRef.current;
    if (!el) return;
    const picked = el.value.slice(el.selectionStart, el.selectionEnd).trim();
    if (picked.length >= 2 && picked.length <= 120) {
      setSelectedPhrase(picked);
    } else {
      setSelectedPhrase('');
    }
  };

  const handleCreateHighlight = (color: HighlightColor) => {
    const phrase = selectedPhrase.trim();
    if (!phrase) return;
    const existing = highlights.find((h) => h.phrase.toLowerCase() === phrase.toLowerCase());
    if (existing) {
      updateField(
        'highlights',
        highlights.map((h) => (h.id === existing.id ? { ...h, color } : h))
      );
      setActiveHighlight({ ...existing, color });
    } else {
      const created: NoteHighlight = {
        id: `hl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        phrase,
        color,
        annotation: '',
        createdAt: new Date().toISOString(),
      };
      updateField('highlights', [...highlights, created]);
      setActiveHighlight(created);
    }
    setHighlightColor(color);
    setSelectedPhrase('');
    setIsEditing(false);
  };

  const handleUpdateHighlight = (id: string, patch: Partial<NoteHighlight>) => {
    const next = highlights.map((h) => (h.id === id ? { ...h, ...patch } : h));
    updateField('highlights', next);
    if (activeHighlight?.id === id) {
      setActiveHighlight({ ...activeHighlight, ...patch });
    }
  };

  const handleDeleteHighlight = (id: string) => {
    updateField(
      'highlights',
      highlights.filter((h) => h.id !== id)
    );
    if (activeHighlight?.id === id) setActiveHighlight(null);
  };

  const handleClickScriptureText = (rawRef: string, anchor?: ScriptureAnchor) => {
    if (anchor) {
      onJumpToScripture({
        bookId: anchor.bookId,
        chapter: anchor.chapter,
        verses: anchor.verses,
        version: anchor.version,
      });
      return;
    }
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

  const formattedDate = useMemo(() => {
    if (!note.date) return '';
    const d = new Date(`${note.date}T12:00:00`);
    return isNaN(d.getTime())
      ? note.date
      : d.toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' });
  }, [note.date]);

  const versionsUsed = useMemo(() => {
    const set = new Set<string>(note.anchors.map((a) => a.version));
    if (set.size === 0) set.add(note.defaultVersion);
    return Array.from(set);
  }, [note.anchors, note.defaultVersion]);

  React.useEffect(() => {
    if (!activeAnchorId) return;
    setShowAnchors(true);
    const el = anchorRefs.current[activeAnchorId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeAnchorId]);

  const paragraphs = note.body.split('\n');

  return (
    <div className="relative flex flex-col h-full bg-background overflow-hidden">
      {/* Main Scrollable Area */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 pt-4 pb-28">
        <div className="max-w-xl mx-auto space-y-5">
          {/* Sample 3 Ambient Pastel Card */}
          <div className="note-ambient-card rounded-[28px] shadow-[0_14px_40px_rgba(40,35,31,0.06)] border border-border/40 p-6 sm:p-7">
            <div className="relative z-10 space-y-5">
              {/* Top Date + Actions Row */}
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-muted-foreground">{formattedDate}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <input
                      type="text"
                      value={note.title}
                      onChange={(e) => updateField('title', e.target.value)}
                      placeholder="Sermon Title"
                      className="w-full bg-transparent text-2xl sm:text-[28px] font-extrabold tracking-tight outline-none placeholder:text-muted-foreground/40 leading-tight"
                    />
                    <span className="w-2.5 h-2.5 rounded-full bg-pink-500 shrink-0" />
                  </div>
                  {(note.speaker || note.series) && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {[note.speaker, note.series].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    onClick={() => setIsEditing((v) => !v)}
                    className={cn(
                      'p-2 rounded-full transition-colors',
                      isEditing
                        ? 'bg-secondary text-secondary-foreground'
                        : 'bg-card/80 hover:bg-card text-muted-foreground'
                    )}
                    title={isEditing ? 'View highlighted note' : 'Edit text'}
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => updateField('pinned', !note.pinned)}
                    className={cn(
                      'p-2 rounded-full transition-colors',
                      note.pinned
                        ? 'bg-primary/30 text-foreground'
                        : 'bg-card/80 hover:bg-card text-muted-foreground'
                    )}
                    title={note.pinned ? 'Unpin' : 'Pin'}
                  >
                    <Pin className={cn('w-3.5 h-3.5', note.pinned && 'fill-current')} />
                  </button>
                  <button
                    onClick={() => {
                      if (window.confirm('Delete this sermon note?')) onDeleteNote(note.id);
                    }}
                    className="p-2 rounded-full bg-card/80 hover:bg-destructive/15 text-muted-foreground hover:text-destructive transition-colors"
                    title="Delete note"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Metadata inputs shown softly while editing */}
              {isEditing && (
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <input
                    type="text"
                    value={note.speaker}
                    onChange={(e) => updateField('speaker', e.target.value)}
                    placeholder="Speaker"
                    className="px-3 py-1.5 rounded-full bg-card/80 border border-border/60 outline-none w-36"
                  />
                  <input
                    type="text"
                    value={note.series}
                    onChange={(e) => updateField('series', e.target.value)}
                    placeholder="Series"
                    className="px-3 py-1.5 rounded-full bg-card/80 border border-border/60 outline-none w-32"
                  />
                  <input
                    type="date"
                    value={note.date}
                    onChange={(e) => updateField('date', e.target.value)}
                    className="px-3 py-1.5 rounded-full bg-card/80 border border-border/60 outline-none"
                  />
                </div>
              )}

              {/* Selection Highlight Bar — compact horizontally scrollable */}
              {isEditing && selectedPhrase && (
                <div className="rounded-full bg-card shadow-sm border border-border/70 px-3 py-1.5 flex items-center gap-2 overflow-x-auto hide-scrollbar whitespace-nowrap">
                  <Highlighter className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <span className="text-[11px] font-semibold truncate max-w-[130px] shrink-0">
                    &ldquo;{selectedPhrase}&rdquo;
                  </span>
                  <span className="h-3.5 w-px bg-border shrink-0" />
                  <div className="flex items-center gap-1.5 shrink-0">
                    {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
                      <button
                        key={c}
                        onClick={() => handleCreateHighlight(c)}
                        className={cn(
                          'w-4 h-4 rounded-full shrink-0 transition-transform hover:scale-125',
                          HIGHLIGHT_COLORS[c].dot
                        )}
                        title={`Highlight ${HIGHLIGHT_COLORS[c].label}`}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Rendered Prose with Colored Inline Pills (Sample 3) OR Edit Textarea */}
              {isEditing ? (
                <div className="space-y-2">
                  <textarea
                    ref={textareaRef}
                    value={note.body}
                    onChange={(e) => updateField('body', e.target.value)}
                    onSelect={handleTextSelect}
                    onMouseUp={handleTextSelect}
                    onKeyUp={handleTextSelect}
                    placeholder="Write your sermon notes here… Mention scriptures like Psalms 23:4 or select any phrase to highlight it in color."
                    style={{ fontSize: `${fontSize}px`, lineHeight: 1.75 }}
                    className="w-full min-h-[200px] bg-transparent outline-none resize-y text-foreground/90 placeholder:text-muted-foreground/45"
                    autoFocus
                  />
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/40">
                    <span>Select any phrase above to highlight it in color</span>
                    <button
                      onClick={() => setIsEditing(false)}
                      className="font-bold text-foreground hover:underline"
                    >
                      Done
                    </button>
                  </div>
                </div>
              ) : (
                <div
                  onDoubleClick={() => setIsEditing(true)}
                  className="space-y-3.5 text-muted-foreground cursor-text"
                  style={{ fontSize: `${Math.max(fontSize, 16)}px`, lineHeight: 1.75 }}
                  title="Double-tap or click the pencil icon to edit"
                >
                  {note.body.trim() ? (
                    paragraphs.map((para, pIdx) => {
                      if (!para.trim()) return <div key={pIdx} className="h-1" />;
                      const tokens = tokenizeParagraph(para, highlights, note.anchors, autoDetectRefs);
                      return (
                        <p key={pIdx} className="font-medium">
                          {tokens.map((tok, tIdx) => {
                            if (tok.type === 'text') return <span key={tIdx}>{tok.value}</span>;

                            if (tok.type === 'scripture') {
                              const colorMeta = tok.anchor ? HIGHLIGHT_COLORS[tok.anchor.color] : HIGHLIGHT_COLORS.blue;
                              return (
                                <button
                                  key={tIdx}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleClickScriptureText(tok.value, tok.anchor);
                                  }}
                                  className={cn(
                                    'inline-flex items-center gap-1 px-2.5 py-0.5 mx-0.5 rounded-full text-[0.9em] font-bold transition-transform hover:scale-[1.03] align-baseline',
                                    colorMeta.pillBg
                                  )}
                                  title={
                                    tok.anchor
                                      ? `Open ${tok.anchor.reference} (${tok.anchor.version})`
                                      : `Open ${tok.value} (${note.defaultVersion})`
                                  }
                                >
                                  <BookOpen className="w-3 h-3 shrink-0" />
                                  <span>{tok.value}</span>
                                </button>
                              );
                            }

                            const hl = tok.highlight!;
                            const colorMeta = HIGHLIGHT_COLORS[hl.color];
                            return (
                              <button
                                key={tIdx}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveHighlight(activeHighlight?.id === hl.id ? null : hl);
                                }}
                                className={cn(
                                  'inline-flex items-center gap-1 px-2.5 py-0.5 mx-0.5 rounded-full text-[0.92em] font-bold transition-transform hover:scale-[1.02] align-baseline',
                                  colorMeta.pillBg
                                )}
                                title={hl.annotation || 'Tap to view or annotate'}
                              >
                                <span className={cn('w-2 h-2 rounded-full shrink-0', colorMeta.dot)} />
                                <span>{tok.value}</span>
                              </button>
                            );
                          })}
                        </p>
                      );
                    })
                  ) : (
                    <button
                      onClick={() => setIsEditing(true)}
                      className="text-sm text-muted-foreground/70 italic hover:text-foreground"
                    >
                      Tap to start writing your sermon note…
                    </button>
                  )}
                </div>
              )}

              {/* Active Inline Phrase Annotation Card — minimal & clean */}
              {activeHighlight && (
                <div className="rounded-2xl p-3.5 bg-surface-low/80 border border-border/60 space-y-2">
                  <div className="flex items-center justify-between gap-2 overflow-x-auto hide-scrollbar">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold truncate">
                      <span className={cn('w-2 h-2 rounded-full shrink-0', HIGHLIGHT_COLORS[activeHighlight.color].dot)} />
                      &ldquo;{activeHighlight.phrase}&rdquo;
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
                        <button
                          key={c}
                          onClick={() => handleUpdateHighlight(activeHighlight.id, { color: c })}
                          className={cn(
                            'w-3.5 h-3.5 rounded-full transition-transform',
                            HIGHLIGHT_COLORS[c].dot,
                            activeHighlight.color === c && 'ring-1 ring-offset-1 ring-foreground scale-110'
                          )}
                        />
                      ))}
                      <button
                        onClick={() => handleDeleteHighlight(activeHighlight.id)}
                        className="p-1 rounded-full hover:bg-destructive/15 text-muted-foreground hover:text-destructive ml-1"
                        title="Remove highlight"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                      <button
                        onClick={() => setActiveHighlight(null)}
                        className="p-1 rounded-full hover:bg-card text-muted-foreground"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <input
                    type="text"
                    value={activeHighlight.annotation || ''}
                    onChange={(e) =>
                      handleUpdateHighlight(activeHighlight.id, { annotation: e.target.value })
                    }
                    placeholder="Add a short annotation for this highlighted note…"
                    className="w-full px-3 py-1.5 rounded-xl bg-card border border-border/50 text-xs outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>
              )}

              {/* Subtle Bottom Stat Row (Sample 3 style) */}
              <div className="pt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-bold text-foreground/80">
                <button
                  onClick={() => setShowAnchors((v) => !v)}
                  className="inline-flex items-center gap-1.5 hover:opacity-75 transition-opacity"
                >
                  <BookOpen className="w-3.5 h-3.5 text-[#4ea1ea]" />
                  <span>
                    {note.anchors.length} {note.anchors.length === 1 ? 'passage' : 'passages'}
                  </span>
                </button>
                <span className="inline-flex items-center gap-1.5">
                  <Highlighter className="w-3.5 h-3.5 text-[#e26d9f]" />
                  <span>
                    {highlights.length} {highlights.length === 1 ? 'highlight' : 'highlights'}
                  </span>
                </span>
                <span className="text-[11px] font-semibold text-muted-foreground ml-auto">
                  {versionsUsed.join(' · ')}
                </span>
              </div>
            </div>
          </div>

          {/* Linked Scripture Anchors List — simple, minimal, professional cards */}
          {showAnchors && note.anchors.length > 0 && (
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
                      'rounded-2xl p-4 bg-card border border-border/60 transition-all space-y-2.5 shadow-[0_2px_12px_rgba(40,35,31,0.03)]',
                      isFocused && 'ring-2 ring-primary/60'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <button
                        onClick={() =>
                          onJumpToScripture({
                            bookId: anchor.bookId,
                            chapter: anchor.chapter,
                            verses: anchor.verses,
                            version: anchor.version,
                          })
                        }
                        className="inline-flex items-center gap-2 text-xs font-bold hover:opacity-75 transition-opacity"
                        title={`Recall ${anchor.reference} in ${anchor.version}`}
                      >
                        <span className={cn('w-2 h-2 rounded-full shrink-0', colorMeta.dot)} />
                        <span className={cn('underline underline-offset-4', colorMeta.underline)}>
                          {anchor.reference}
                        </span>
                        <span className="text-[10px] font-semibold text-muted-foreground">
                          {anchor.version}
                        </span>
                        <ExternalLink className="w-3 h-3 text-muted-foreground/60" />
                      </button>

                      <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar shrink-0">
                        {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
                          <button
                            key={c}
                            onClick={() => handleAnchorChange(anchor.id, { color: c })}
                            className={cn(
                              'w-3 h-3 rounded-full shrink-0 transition-transform',
                              HIGHLIGHT_COLORS[c].dot,
                              anchor.color === c ? 'ring-1 ring-offset-1 ring-foreground scale-110' : 'opacity-40 hover:opacity-100'
                            )}
                          />
                        ))}
                        <button
                          onClick={() => handleRemoveAnchor(anchor.id)}
                          className="ml-1 p-1 rounded-full hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {anchor.textSnapshot && (
                      <blockquote className="font-serif italic text-[14px] leading-relaxed text-muted-foreground">
                        &ldquo;{anchor.textSnapshot}&rdquo;
                      </blockquote>
                    )}

                    <textarea
                      value={anchor.note}
                      onChange={(e) => handleAnchorChange(anchor.id, { note: e.target.value })}
                      placeholder={`Write your note for ${anchor.reference} (${anchor.version})…`}
                      rows={Math.max(2, Math.ceil((anchor.note.length || 36) / 60))}
                      className="w-full rounded-xl bg-surface-low/60 focus:bg-surface-low px-3 py-2 text-sm leading-relaxed outline-none focus:ring-1 focus:ring-primary/50 resize-none placeholder:text-muted-foreground/50"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Minimal Floating Bottom Pill Bar (Sample 3) */}
      <div className="shrink-0 px-5 pb-4 pt-2 flex items-center justify-between max-w-xl w-full mx-auto">
        <div className="flex items-center gap-2">
          <button
            onClick={onBack}
            className="w-11 h-11 rounded-full bg-card shadow-[0_8px_24px_rgba(40,35,31,0.08)] border border-border/50 flex items-center justify-center hover:bg-surface-low transition-colors"
            title="Back to Home"
          >
            <Home className="w-4 h-4" />
          </button>
          <button
            onClick={onToggleBible}
            className={cn(
              'h-11 px-4 rounded-full shadow-[0_8px_24px_rgba(40,35,31,0.08)] border flex items-center gap-2 text-xs font-bold transition-all',
              isBibleOpen
                ? 'bg-secondary text-secondary-foreground border-secondary'
                : 'bg-card text-foreground border-border/50 hover:bg-surface-low'
            )}
            title={isBibleOpen ? 'Hide Bible pane' : 'Open Bible split-screen'}
          >
            <BookOpen className="w-4 h-4" />
            <span>{isBibleOpen ? 'Bible Open' : 'Bible'}</span>
          </button>
        </div>

        <button
          onClick={() => {
            if (!isBibleOpen) {
              onToggleBible();
            } else {
              setIsEditing(true);
            }
          }}
          className="w-11 h-11 rounded-full bg-card shadow-[0_8px_24px_rgba(40,35,31,0.08)] border border-border/50 flex items-center justify-center hover:scale-105 transition-transform"
          title={isBibleOpen ? 'Edit / Highlight note' : 'Open Bible to link a verse'}
        >
          <Plus className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}
