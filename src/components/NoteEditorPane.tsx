import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bold,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Eraser,
  Heading2,
  Highlighter,
  Italic,
  List,
  ListOrdered,
  Pin,
  Quote,
  Redo2,
  Strikethrough,
  Trash2,
  Underline,
  Undo2,
} from 'lucide-react';
import { HIGHLIGHT_COLORS, HighlightColor, ScriptureAnchor, SermonNote } from '@/types';
import { sanitizeNoteHTML } from '@/lib/sanitize';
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

const HIGHLIGHT_HEX: Record<HighlightColor, string> = {
  orange: '#ffe3d3',
  blue: '#d5ecff',
  pink: '#ffd9ea',
  green: '#d2f5dc',
  purple: '#e6ddff',
  yellow: '#ffebb0',
};

const UNDERLINE_HEX: Record<HighlightColor, string> = {
  orange: '#e68a5c',
  blue: '#4ea1ea',
  pink: '#e26d9f',
  green: '#49b36b',
  purple: '#8d6ee8',
  yellow: '#e0a82e',
};

function escapeHTML(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildScriptureBlockHTML(anchor: ScriptureAnchor): string {
  const hex = UNDERLINE_HEX[anchor.color] || '#e0a82e';
  const ref = escapeHTML(anchor.reference);
  const ver = escapeHTML(anchor.version);
  const quote = escapeHTML(anchor.textSnapshot || '');
  return `<div class="sp-scripture-block" contenteditable="false" data-anchor-id="${escapeHTML(anchor.id)}" data-book-id="${anchor.bookId}" data-chapter="${anchor.chapter}" data-verses="${anchor.verses.join(',')}" data-version="${ver}" data-ref="${ref}"><div class="sp-scripture-label" style="text-decoration-color:${hex};">${ref} · ${ver}</div><div>&ldquo;${quote}&rdquo;</div></div><p><br></p>`;
}

/**
 * Generates clean initial rich HTML from legacy plain-text note body,
 * inline highlights, and anchored scripture blocks on first open.
 */
function seedRichContent(note: SermonNote): string {
  if (note.richContent && note.richContent.trim().length > 0) {
    return sanitizeNoteHTML(note.richContent);
  }

  const parts: string[] = [];

  if (note.body.trim()) {
    const paragraphs = note.body.split('\n');
    for (const para of paragraphs) {
      if (!para.trim()) continue;
      let html = escapeHTML(para);
      for (const hl of note.highlights || []) {
        if (!hl.phrase.trim()) continue;
        const escapedPhrase = escapeHTML(hl.phrase);
        const idx = html.toLowerCase().indexOf(escapedPhrase.toLowerCase());
        if (idx !== -1) {
          const original = html.slice(idx, idx + escapedPhrase.length);
          const bg = HIGHLIGHT_HEX[hl.color];
          html =
            html.slice(0, idx) +
            `<mark style="background-color:${bg};">${original}</mark>` +
            html.slice(idx + escapedPhrase.length);
        }
      }
      parts.push(`<p>${html}</p>`);
    }
  }

  for (const anchor of note.anchors) {
    parts.push(buildScriptureBlockHTML(anchor));
    if (anchor.note.trim()) {
      parts.push(`<p>${escapeHTML(anchor.note)}</p>`);
    }
  }

  return sanitizeNoteHTML(parts.join(''));
}

export function NoteEditorPane({
  note,
  isBibleOpen,
  activeAnchorId,
  fontSize,
  onBack,
  onToggleBible,
  onUpdateNote,
  onDeleteNote,
  onJumpToScripture,
}: NoteEditorPaneProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastNoteIdRef = useRef<string | null>(null);
  const lastRichLenRef = useRef<number>(0);

  const [toolbarExpanded, setToolbarExpanded] = useState(true);
  const [showHighlights, setShowHighlights] = useState(false);

  // Sync editor DOM when opening a different note OR when an external scripture block is appended
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;

    const incomingHTML = seedRichContent(note);
    const isNewNote = lastNoteIdRef.current !== note.id;
    const isExternalAppend =
      !isNewNote &&
      note.richContent !== undefined &&
      note.richContent.length !== lastRichLenRef.current &&
      document.activeElement !== el;

    if (isNewNote || isExternalAppend) {
      el.innerHTML = incomingHTML;
      lastNoteIdRef.current = note.id;
      lastRichLenRef.current = (note.richContent ?? incomingHTML).length;
    }
  }, [note.id, note.richContent]);

  // Also ensure clicking an anchor from BiblePane scrolls to it inside the page
  useEffect(() => {
    if (!activeAnchorId || !editorRef.current) return;
    const node = editorRef.current.querySelector(`[data-anchor-id="${activeAnchorId}"]`);
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeAnchorId]);

  const updateField = <K extends keyof SermonNote>(key: K, value: SermonNote[K]) => {
    onUpdateNote({
      ...note,
      [key]: value,
      updatedAt: new Date().toISOString(),
    });
  };

  const emitEditorContent = () => {
    const el = editorRef.current;
    if (!el) return;
    const cleanHTML = sanitizeNoteHTML(el.innerHTML);
    const plainText = (el.innerText || '').trim();
    lastRichLenRef.current = cleanHTML.length;
    onUpdateNote({
      ...note,
      richContent: cleanHTML,
      body: plainText,
      updatedAt: new Date().toISOString(),
    });
  };

  const runCmd = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    emitEditorContent();
  };

  const applyHighlight = (color: HighlightColor) => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;
    editorRef.current?.focus();
    document.execCommand('hiliteColor', false, HIGHLIGHT_HEX[color]);
    emitEditorContent();
  };

  const clearFormatting = () => {
    editorRef.current?.focus();
    document.execCommand('removeFormat', false);
    document.execCommand('hiliteColor', false, 'transparent');
    emitEditorContent();
  };

  const toggleHeading = () => {
    editorRef.current?.focus();
    const block = document.queryCommandValue('formatBlock');
    if (block && block.toLowerCase().includes('h2')) {
      document.execCommand('formatBlock', false, 'P');
    } else {
      document.execCommand('formatBlock', false, 'H2');
    }
    emitEditorContent();
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = (e.target as HTMLElement).closest('[data-book-id]') as HTMLElement | null;
    if (!target) return;
    const bookId = Number(target.getAttribute('data-book-id'));
    const chapter = Number(target.getAttribute('data-chapter'));
    const versesStr = target.getAttribute('data-verses') || '1';
    const version = target.getAttribute('data-version') || note.defaultVersion;
    const verses = versesStr
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n));
    if (bookId && chapter && verses.length > 0) {
      e.preventDefault();
      onJumpToScripture({ bookId, chapter, verses, version });
    }
  };

  const versionsUsed = useMemo(() => {
    const set = new Set<string>(note.anchors.map((a) => a.version));
    if (set.size === 0) set.add(note.defaultVersion);
    return Array.from(set);
  }, [note.anchors, note.defaultVersion]);

  return (
    <div className="relative flex flex-col h-full bg-background overflow-hidden">
      {/* Slim Minimal Top Bar */}
      <header className="shrink-0 px-3 sm:px-5 h-13 py-2 border-b border-border/60 bg-background/90 backdrop-blur-md flex items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-surface-low text-sm font-semibold transition-colors"
            title="Back to library"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="hidden sm:inline">Notes</span>
          </button>
          <span className="text-[11px] text-muted-foreground truncate">
            Saved {formatRelativeDate(note.updatedAt)}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={onToggleBible}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-colors',
              isBibleOpen
                ? 'bg-secondary text-secondary-foreground'
                : 'bg-surface-low hover:bg-surface-mid text-foreground'
            )}
            title={isBibleOpen ? 'Hide Bible pane' : 'Open split-screen Bible'}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{isBibleOpen ? 'Bible' : 'Open Bible'}</span>
          </button>

          <button
            onClick={() => updateField('pinned', !note.pinned)}
            className={cn(
              'p-2 rounded-full transition-colors',
              note.pinned ? 'bg-primary/25 text-foreground' : 'hover:bg-surface-low text-muted-foreground'
            )}
            title={note.pinned ? 'Unpin note' : 'Pin note'}
          >
            <Pin className={cn('w-4 h-4', note.pinned && 'fill-current')} />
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
      </header>

      {/* Dedicated Full-Page Writing Canvas (no outer card boxes) */}
      <div className="flex-1 overflow-y-auto px-5 sm:px-10 pt-7 pb-24">
        <div className="max-w-2xl mx-auto space-y-5">
          {/* Page Title & Clean Inline Metadata */}
          <div className="space-y-2.5">
            <input
              type="text"
              value={note.title}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="Sermon title…"
              className="w-full bg-transparent text-3xl sm:text-4xl font-extrabold tracking-tight leading-tight outline-none placeholder:text-muted-foreground/35"
            />

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
              <input
                type="date"
                value={note.date}
                onChange={(e) => updateField('date', e.target.value)}
                className="bg-transparent outline-none hover:text-foreground transition-colors"
              />
              <span className="opacity-40">·</span>
              <input
                type="text"
                value={note.speaker}
                onChange={(e) => updateField('speaker', e.target.value)}
                placeholder="Add speaker"
                className="bg-transparent outline-none w-32 sm:w-40 text-foreground/85 placeholder:text-muted-foreground/50"
              />
              <span className="opacity-40">·</span>
              <input
                type="text"
                value={note.series}
                onChange={(e) => updateField('series', e.target.value)}
                placeholder="Series"
                className="bg-transparent outline-none w-28 sm:w-36 text-foreground/85 placeholder:text-muted-foreground/50"
              />
            </div>

            {/* Minimal horizontally scrollable linked-scripture index strip */}
            {note.anchors.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pt-1 pb-1 border-b border-border/50">
                {note.anchors.map((a) => {
                  const colorMeta = HIGHLIGHT_COLORS[a.color];
                  return (
                    <button
                      key={a.id}
                      onClick={() =>
                        onJumpToScripture({
                          bookId: a.bookId,
                          chapter: a.chapter,
                          verses: a.verses,
                          version: a.version,
                        })
                      }
                      className="inline-flex items-center gap-1.5 shrink-0 px-2.5 py-1 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-semibold transition-colors"
                      title={`Jump Bible to ${a.reference} (${a.version})`}
                    >
                      <span className={cn('w-1.5 h-1.5 rounded-full', colorMeta.dot)} />
                      <span>{a.reference}</span>
                      <span className="text-[10px] text-muted-foreground">{a.version}</span>
                    </button>
                  );
                })}
                <span className="text-[10px] text-muted-foreground shrink-0 ml-auto pl-2">
                  {versionsUsed.join(', ')}
                </span>
              </div>
            )}
          </div>

          {/* Full-Page Rich Text ContentEditable Surface */}
          <div
            ref={editorRef}
            contentEditable
            suppressContentEditableWarning
            onInput={emitEditorContent}
            onClick={handleEditorClick}
            data-placeholder="Start writing your sermon notes… Select text to format or highlight, or tap any verse in the Bible pane to insert it right here."
            className="scribepad-editor leading-relaxed text-foreground/95"
            style={{ fontSize: `${fontSize}px`, lineHeight: 1.8 }}
          />
        </div>
      </div>

      {/* Sleek Collapsible Rich Text Toolbar Dock at Lower Part of Screen */}
      <div className="shrink-0 z-30 pointer-events-none px-3 pb-3 pt-1 flex justify-center">
        {!toolbarExpanded ? (
          /* Minimized Compact Pill */
          <button
            onClick={() => setToolbarExpanded(true)}
            className="pointer-events-auto inline-flex items-center gap-2 px-4 py-2 rounded-full bg-card/95 backdrop-blur-md border border-border/80 shadow-[0_8px_24px_rgba(40,35,31,0.12)] text-xs font-bold hover:bg-surface-low transition-all"
            title="Show rich text toolbar"
          >
            <span className="font-serif text-sm font-extrabold">Aa</span>
            <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
          </button>
        ) : (
          /* Maximized Sleek Single-Row Horizontally Scrollable Dock */
          <div className="pointer-events-auto w-full max-w-2xl rounded-2xl bg-card/95 backdrop-blur-md border border-border/80 shadow-[0_10px_30px_rgba(40,35,31,0.12)] flex flex-col overflow-hidden">
            {/* Optional expanded Highlight Colors Row */}
            {showHighlights && (
              <div className="flex items-center gap-2.5 px-3 py-2 border-b border-border/50 overflow-x-auto hide-scrollbar">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground shrink-0">
                  Highlight
                </span>
                {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
                  <button
                    key={c}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyHighlight(c);
                    }}
                    className={cn(
                      'w-5 h-5 rounded-full shrink-0 transition-transform hover:scale-125',
                      HIGHLIGHT_COLORS[c].dot
                    )}
                    title={`Highlight ${HIGHLIGHT_COLORS[c].label}`}
                  />
                ))}
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    clearFormatting();
                  }}
                  className="ml-auto inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold text-muted-foreground hover:bg-surface-low shrink-0"
                  title="Clear formatting"
                >
                  <Eraser className="w-3 h-3" /> Clear
                </button>
              </div>
            )}

            {/* Main Formatting Row */}
            <div className="flex items-center justify-between gap-1 px-2 py-1.5">
              <div className="flex items-center gap-0.5 overflow-x-auto hide-scrollbar flex-1">
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    runCmd('bold');
                  }}
                  className="p-2 rounded-xl hover:bg-surface-low transition-colors shrink-0"
                  title="Bold"
                >
                  <Bold className="w-4 h-4" />
                </button>
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    runCmd('italic');
                  }}
                  className="p-2 rounded-xl hover:bg-surface-low transition-colors shrink-0"
                  title="Italic"
                >
                  <Italic className="w-4 h-4" />
                </button>
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    runCmd('underline');
                  }}
                  className="p-2 rounded-xl hover:bg-surface-low transition-colors shrink-0"
                  title="Underline"
                >
                  <Underline className="w-4 h-4" />
                </button>
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    runCmd('strikeThrough');
                  }}
                  className="p-2 rounded-xl hover:bg-surface-low transition-colors shrink-0"
                  title="Strikethrough"
                >
                  <Strikethrough className="w-4 h-4" />
                </button>

                <span className="h-4 w-px bg-border mx-1 shrink-0" />

                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    toggleHeading();
                  }}
                  className="p-2 rounded-xl hover:bg-surface-low transition-colors shrink-0"
                  title="Heading"
                >
                  <Heading2 className="w-4 h-4" />
                </button>
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    runCmd('insertUnorderedList');
                  }}
                  className="p-2 rounded-xl hover:bg-surface-low transition-colors shrink-0"
                  title="Bullet list"
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    runCmd('insertOrderedList');
                  }}
                  className="p-2 rounded-xl hover:bg-surface-low transition-colors shrink-0"
                  title="Numbered list"
                >
                  <ListOrdered className="w-4 h-4" />
                </button>
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    runCmd('formatBlock', 'BLOCKQUOTE');
                  }}
                  className="p-2 rounded-xl hover:bg-surface-low transition-colors shrink-0"
                  title="Quote block"
                >
                  <Quote className="w-4 h-4" />
                </button>

                <span className="h-4 w-px bg-border mx-1 shrink-0" />

                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setShowHighlights((v) => !v);
                  }}
                  className={cn(
                    'p-2 rounded-xl transition-colors shrink-0',
                    showHighlights ? 'bg-primary/25 text-foreground' : 'hover:bg-surface-low'
                  )}
                  title="Highlight text color"
                >
                  <Highlighter className="w-4 h-4" />
                </button>
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    runCmd('undo');
                  }}
                  className="p-2 rounded-xl hover:bg-surface-low transition-colors shrink-0"
                  title="Undo"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    runCmd('redo');
                  }}
                  className="p-2 rounded-xl hover:bg-surface-low transition-colors shrink-0"
                  title="Redo"
                >
                  <Redo2 className="w-4 h-4" />
                </button>
              </div>

              {/* Pinned Minimize Toolbar Button */}
              <button
                onClick={() => {
                  setShowHighlights(false);
                  setToolbarExpanded(false);
                }}
                className="p-2 rounded-xl hover:bg-surface-low text-muted-foreground hover:text-foreground shrink-0 border-l border-border/50 ml-1 pl-2.5"
                title="Minimize formatting bar"
                aria-label="Minimize formatting bar"
              >
                <ChevronDown className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
