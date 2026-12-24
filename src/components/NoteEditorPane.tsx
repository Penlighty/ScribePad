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
  MoreVertical,
  Pin,
  Plus,
  Quote,
  Redo2,
  Strikethrough,
  Tag,
  Trash2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { HIGHLIGHT_COLORS, HighlightColor, NoteFont, PRESET_TAGS, ScriptureAnchor, SermonNote } from '@/types';
import { sanitizeNoteHTML } from '@/lib/sanitize';
import { SCRIPTURE_REGEX, parseScriptureReference } from '@/lib/scripture-utils';
import { findBookByName } from '@/services/bible';
import { cn, formatRelativeDate } from '@/lib/utils';
import { BibleIcon } from '@/components/icons/ScribeIcons';

export interface PendingScriptureInsert {
  id: number;
  html: string;
  mode: 'quote' | 'annotate';
}

interface NoteEditorPaneProps {
  note: SermonNote;
  isBibleOpen: boolean;
  activeAnchorId: string | null;
  autoDetectRefs: boolean;
  fontSize: number;
  noteLineHeight?: number;
  noteFont?: NoteFont;
  pendingInsert?: PendingScriptureInsert | null;
  onInsertConsumed?: () => void;
  customTags?: string[];
  onAddCustomTag?: (tag: string) => void;
  onBack: () => void;
  onToggleBible: () => void;
  onOpenNoteSettings?: () => void;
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

export function buildScriptureRefHTML(anchor: ScriptureAnchor): string {
  const hex = UNDERLINE_HEX[anchor.color] || '#e0a82e';
  const ref = escapeHTML(anchor.reference);
  const ver = escapeHTML(anchor.version);
  return `<span class="sp-inline-ref" contenteditable="false" style="text-decoration-color:${hex};" data-anchor-id="${escapeHTML(anchor.id)}" data-book-id="${anchor.bookId}" data-chapter="${anchor.chapter}" data-verses="${anchor.verses.join(',')}" data-version="${ver}" data-ref="${ref}">${ref} (${ver})</span>&nbsp;`;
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

/**
 * Converts plain-text scripture references (e.g. "John 3:16", "Rom 8:28-30")
 * inside a contentEditable root into clickable .sp-inline-ref links without
 * touching existing links or scripture quote blocks.
 */
function autoLinkScriptureInElement(root: HTMLElement, defaultVersion: string): boolean {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (parent.closest('.sp-inline-ref, .sp-scripture-block')) {
        return NodeFilter.FILTER_REJECT;
      }
      if (!node.nodeValue || !/\d+:\d+/.test(node.nodeValue)) {
        return NodeFilter.FILTER_SKIP;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  const textNodes: Text[] = [];
  let cur = walker.nextNode();
  while (cur) {
    textNodes.push(cur as Text);
    cur = walker.nextNode();
  }

  let changed = false;
  for (const textNode of textNodes) {
    const text = textNode.nodeValue || '';
    const regex = new RegExp(SCRIPTURE_REGEX.source, 'gi');
    const frag = document.createDocumentFragment();
    let lastIndex = 0;
    let nodeChanged = false;
    let m: RegExpExecArray | null;

    while ((m = regex.exec(text)) !== null) {
      const rawRef = m[0].trim();
      const parsed = parseScriptureReference(rawRef);
      const book = parsed ? findBookByName(parsed.bookName) : undefined;
      if (!parsed || !book) continue;

      if (m.index > lastIndex) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex, m.index)));
      }

      const versesSet = new Set<number>();
      const segments = parsed.verseSpec.split(',').map((s) => s.trim()).filter(Boolean);
      for (const seg of segments) {
        const rangeParts = seg.split(/[-–—]/).map((n) => parseInt(n.trim(), 10));
        if (rangeParts.length === 2 && !isNaN(rangeParts[0]) && !isNaN(rangeParts[1])) {
          const lo = Math.min(rangeParts[0], rangeParts[1]);
          const hi = Math.min(Math.max(rangeParts[0], rangeParts[1]), lo + 40);
          for (let v = lo; v <= hi; v++) versesSet.add(v);
        } else if (!isNaN(rangeParts[0])) {
          versesSet.add(rangeParts[0]);
        }
      }
      const verses = Array.from(versesSet).sort((a, b) => a - b);
      if (verses.length === 0) continue;

      const span = document.createElement('span');
      span.className = 'sp-inline-ref';
      span.contentEditable = 'false';
      span.style.textDecorationColor = '#e0a82e';
      span.setAttribute('data-book-id', String(book.id));
      span.setAttribute('data-chapter', String(parsed.chapter));
      span.setAttribute('data-verses', verses.join(','));
      span.setAttribute('data-version', defaultVersion);
      span.setAttribute('data-ref', rawRef);
      span.textContent = rawRef;
      frag.appendChild(span);

      lastIndex = m.index + m[0].length;
      nodeChanged = true;
    }

    if (nodeChanged) {
      if (lastIndex < text.length) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex)));
      }
      textNode.parentNode?.replaceChild(frag, textNode);
      changed = true;
    }
  }

  return changed;
}

export function NoteEditorPane({
  note,
  isBibleOpen,
  activeAnchorId,
  autoDetectRefs,
  fontSize,
  noteLineHeight = 1.7,
  noteFont = 'sans',
  pendingInsert,
  onInsertConsumed,
  customTags = [],
  onAddCustomTag,
  onBack,
  onToggleBible,
  onOpenNoteSettings,
  onUpdateNote,
  onDeleteNote,
  onJumpToScripture,
}: NoteEditorPaneProps) {
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastNoteIdRef = useRef<string | null>(null);
  const lastRichLenRef = useRef<number>(0);
  const lastScrollTopRef = useRef<number>(0);
  const savedRangeRef = useRef<Range | null>(null);
  const consumedInsertIdRef = useRef<number>(0);

  const [toolbarExpanded, setToolbarExpanded] = useState(true);
  const [showHighlights, setShowHighlights] = useState(false);
  const [showTagPicker, setShowTagPicker] = useState(false);
  const [newTagDraft, setNewTagDraft] = useState('');
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showVersesList, setShowVersesList] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    const onBack = (e: Event) => {
      if (showDeleteConfirm) {
        e.preventDefault();
        setShowDeleteConfirm(false);
      } else if (showVersesList) {
        e.preventDefault();
        setShowVersesList(false);
      } else if (showMoreMenu) {
        e.preventDefault();
        setShowMoreMenu(false);
      }
    };
    window.addEventListener('scribepad-back', onBack);
    return () => window.removeEventListener('scribepad-back', onBack);
  }, [showDeleteConfirm, showVersesList, showMoreMenu]);

  const availableTags = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    const add = (t: string) => {
      const clean = t.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      list.push(clean);
    };
    PRESET_TAGS.forEach(add);
    customTags.forEach(add);
    (note.tags || []).forEach(add);
    return list;
  }, [customTags, note.tags]);

  const toggleNoteTag = (tag: string) => {
    const current = note.tags || [];
    const exists = current.some((t) => t.toLowerCase() === tag.toLowerCase());
    const next = exists
      ? current.filter((t) => t.toLowerCase() !== tag.toLowerCase())
      : [...current, tag];
    updateField('tags', next);
  };

  const handleAddInlineTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTagDraft.trim();
    if (!clean) return;
    onAddCustomTag?.(clean);
    const current = note.tags || [];
    if (!current.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      updateField('tags', [...current, clean]);
    }
    setNewTagDraft('');
  };

  const saveSelection = () => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (el.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const handleCanvasScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const st = e.currentTarget.scrollTop;
    const delta = st - lastScrollTopRef.current;
    if (delta > 18 && toolbarExpanded) {
      setShowHighlights(false);
      setToolbarExpanded(false);
    }
    lastScrollTopRef.current = st;
  };

  // Sync editor DOM when opening a different note OR when an external scripture block is appended
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;

    const incomingHTML = seedRichContent(note);
    const isNewNote = lastNoteIdRef.current !== note.id;
    const isExternalAppend =
      !isNewNote &&
      !pendingInsert &&
      note.richContent !== undefined &&
      note.richContent.length !== lastRichLenRef.current &&
      document.activeElement !== el;

    if (isNewNote || isExternalAppend) {
      el.innerHTML = incomingHTML;
      if (autoDetectRefs) {
        autoLinkScriptureInElement(el, note.defaultVersion);
      }
      lastNoteIdRef.current = note.id;
      lastRichLenRef.current = (note.richContent ?? el.innerHTML).length;
      if (isNewNote) savedRangeRef.current = null;
    }
  }, [note.id, note.richContent, pendingInsert]);

  // Cursor-aware inline Annotate & new-line Quote insertion
  useEffect(() => {
    if (!pendingInsert || consumedInsertIdRef.current === pendingInsert.id) return;
    const el = editorRef.current;
    if (!el) return;
    consumedInsertIdRef.current = pendingInsert.id;

    el.focus();
    const sel = window.getSelection();

    if (pendingInsert.mode === 'annotate') {
      // Restore saved caret if still inside the editor; else place at end of last block
      let range: Range;
      if (savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)) {
        range = savedRangeRef.current.cloneRange();
      } else {
        range = document.createRange();
        const lastChild = el.lastChild;
        if (lastChild && lastChild.nodeName === 'P') {
          range.selectNodeContents(lastChild);
          range.collapse(false);
        } else {
          range.selectNodeContents(el);
          range.collapse(false);
        }
      }

      sel?.removeAllRanges();
      sel?.addRange(range);

      const temp = document.createElement('div');
      temp.innerHTML = pendingInsert.html;
      const frag = document.createDocumentFragment();
      let lastNode: Node | null = null;
      while (temp.firstChild) {
        lastNode = frag.appendChild(temp.firstChild);
      }
      range.deleteContents();
      range.insertNode(frag);

      if (lastNode) {
        const after = document.createRange();
        after.setStartAfter(lastNode);
        after.collapse(true);
        sel?.removeAllRanges();
        sel?.addRange(after);
        savedRangeRef.current = after.cloneRange();
      }
    } else {
      // Quote always starts on a new line below current content
      const wrapper = document.createElement('div');
      wrapper.innerHTML = pendingInsert.html;
      let trailingP: Node | null = null;
      while (wrapper.firstChild) {
        trailingP = el.appendChild(wrapper.firstChild);
      }
      if (trailingP) {
        const after = document.createRange();
        after.selectNodeContents(trailingP);
        after.collapse(true);
        sel?.removeAllRanges();
        sel?.addRange(after);
        savedRangeRef.current = after.cloneRange();
        (trailingP as HTMLElement).scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      }
    }

    const cleanHTML = sanitizeNoteHTML(el.innerHTML);
    const plainText = (el.innerText || '').trim();
    lastRichLenRef.current = cleanHTML.length;
    onUpdateNote({
      ...note,
      richContent: cleanHTML,
      body: plainText,
      updatedAt: new Date().toISOString(),
    });
    onInsertConsumed?.();
  }, [pendingInsert]);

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

  const clearHighlight = () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed) return;
    editorRef.current?.focus();
    document.execCommand('hiliteColor', false, 'transparent');
    document.execCommand('backColor', false, 'transparent');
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
            <BibleIcon className="w-3.5 h-3.5" />
            <span>{isBibleOpen ? 'Bible' : 'Open Bible'}</span>
          </button>

          {onOpenNoteSettings && (
            <button
              onClick={onOpenNoteSettings}
              className="px-2.5 py-1.5 rounded-full font-serif text-sm font-extrabold transition-colors hover:bg-surface-low text-muted-foreground hover:text-foreground"
              title="Note Preferences (font, size, line spacing)"
              aria-label="Note preferences"
            >
              Aa
            </button>
          )}

          <div className="relative">
            <button
              onClick={() => setShowMoreMenu((v) => !v)}
              className={cn(
                'p-2 rounded-full transition-colors',
                showMoreMenu ? 'bg-surface-mid text-foreground' : 'hover:bg-surface-low text-muted-foreground hover:text-foreground'
              )}
              title="More options"
              aria-label="More note options"
            >
              <MoreVertical className="w-4 h-4" />
            </button>

            {showMoreMenu && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowMoreMenu(false)}
                />
                <div className="absolute right-0 top-10 z-40 w-48 rounded-2xl bg-card border border-border/80 shadow-[0_14px_34px_rgba(40,35,31,0.16)] p-1.5 space-y-0.5 sheet-enter">
                  <button
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowVersesList(true);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-surface-low flex items-center justify-between gap-2 text-xs font-semibold text-foreground transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <BibleIcon className="w-3.5 h-3.5" />
                      List Verses
                    </span>
                    <span className="px-1.5 py-0.5 rounded-full bg-surface-low text-[10px] font-bold text-muted-foreground">
                      {note.anchors.length}
                    </span>
                  </button>

                  <button
                    onClick={() => {
                      setShowMoreMenu(false);
                      updateField('pinned', !note.pinned);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-surface-low flex items-center gap-2 text-xs font-semibold text-foreground transition-colors"
                  >
                    <Pin className={cn('w-3.5 h-3.5', note.pinned && 'fill-current')} />
                    <span>{note.pinned ? 'Unpin note' : 'Pin note'}</span>
                  </button>

                  <button
                    onClick={() => {
                      setShowMoreMenu(false);
                      setShowDeleteConfirm(true);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-destructive/10 flex items-center gap-2 text-xs font-semibold text-destructive transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete note</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Dedicated Full-Page Writing Canvas (no outer card boxes) */}
      <div
        onScroll={handleCanvasScroll}
        className="flex-1 overflow-y-auto px-5 sm:px-10 pt-7 pb-24"
      >
        <div className="max-w-2xl mx-auto space-y-5">
          {/* Page Title & Clean Inline Metadata */}
          <div className="space-y-2.5">
            <input
              type="text"
              value={note.title}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="Note title…"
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
                placeholder="Speaker / Source"
                className="bg-transparent outline-none w-32 sm:w-40 text-foreground/85 placeholder:text-muted-foreground/50"
              />
              <span className="opacity-40">·</span>
              <input
                type="text"
                value={note.series}
                onChange={(e) => updateField('series', e.target.value)}
                placeholder="Topic / Series"
                className="bg-transparent outline-none w-28 sm:w-36 text-foreground/85 placeholder:text-muted-foreground/50"
              />
            </div>

            {/* Compact Note Tags Row */}
            <div className="space-y-1.5 pt-0.5">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(note.tags || []).map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleNoteTag(tag)}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-primary/20 text-foreground text-[10px] font-semibold hover:bg-primary/30 transition-colors"
                    title="Remove tag"
                  >
                    <span>{tag}</span>
                    <X className="w-2.5 h-2.5 opacity-60" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowTagPicker((v) => !v)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-low hover:bg-surface-mid text-[10px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Tag className="w-2.5 h-2.5" />
                  <span>{(note.tags || []).length > 0 ? 'Tags' : '+ Add tag'}</span>
                </button>
              </div>

              {showTagPicker && (
                <div className="p-2.5 rounded-2xl bg-card border border-border/70 shadow-sm space-y-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {availableTags.map((tag) => {
                      const active = (note.tags || []).some(
                        (t) => t.toLowerCase() === tag.toLowerCase()
                      );
                      return (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => toggleNoteTag(tag)}
                          className={cn(
                            'px-2.5 py-1 rounded-full text-[11px] font-semibold transition-colors',
                            active
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-surface-low hover:bg-surface-mid text-muted-foreground hover:text-foreground'
                          )}
                        >
                          {tag}
                        </button>
                      );
                    })}
                  </div>
                  <form onSubmit={handleAddInlineTag} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={newTagDraft}
                      onChange={(e) => setNewTagDraft(e.target.value)}
                      placeholder="Create custom tag…"
                      className="flex-1 px-3 py-1.5 rounded-full bg-surface-low text-xs outline-none focus:ring-2 focus:ring-primary/50"
                    />
                    <button
                      type="submit"
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full btn-honey text-[11px] font-bold shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      Add
                    </button>
                  </form>
                </div>
              )}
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
            onInput={() => {
              const el = editorRef.current;
              if (autoDetectRefs && el) {
                const sel = window.getSelection();
                if (sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).startContainer)) {
                  const range = sel.getRangeAt(0);
                  const node = range.startContainer;
                  const textBefore =
                    node.nodeType === Node.TEXT_NODE
                      ? (node.nodeValue || '').slice(0, range.startOffset)
                      : '';

                  // Trigger immediately when space, nbsp, period, semicolon, or closing paren is inserted
                  // Do NOT split early right after a comma or hyphen (e.g. "Jude 1:5, " waiting for "6")
                  const endsWithDelimiter = /[\s\u00A0.;)]$/.test(textBefore);
                  const waitingForNextVerse = /,\s*$/.test(textBefore) || /[-–—]\s*$/.test(textBefore);

                  if (endsWithDelimiter && !waitingForNextVerse && /\d+:\d+/.test(textBefore)) {
                    const markerId = `sp-caret-${Date.now()}`;
                    const marker = document.createElement('span');
                    marker.id = markerId;
                    marker.textContent = '\u200B';
                    const clone = range.cloneRange();
                    clone.collapse(true);
                    clone.insertNode(marker);

                    autoLinkScriptureInElement(el, note.defaultVersion);
                    const placed = el.querySelector(`#${markerId}`);
                    if (placed) {
                      const nextRange = document.createRange();
                      nextRange.setStartAfter(placed);
                      nextRange.collapse(true);
                      sel.removeAllRanges();
                      sel.addRange(nextRange);
                      placed.remove();
                    }
                  }
                }
              }
              saveSelection();
              emitEditorContent();
            }}
            onPaste={(e) => {
              if (!autoDetectRefs) return;
              const text = e.clipboardData?.getData('text/plain');
              if (!text || !/\d+:\d+/.test(text)) return;
              e.preventDefault();
              document.execCommand('insertText', false, text);
              const el = editorRef.current;
              if (el) {
                autoLinkScriptureInElement(el, note.defaultVersion);
              }
              emitEditorContent();
              saveSelection();
            }}
            onKeyUp={() => {
              saveSelection();
            }}
            onMouseUp={saveSelection}
            onTouchEnd={saveSelection}
            onBlur={() => {
              if (autoDetectRefs && editorRef.current) {
                if (autoLinkScriptureInElement(editorRef.current, note.defaultVersion)) {
                  emitEditorContent();
                }
              }
              saveSelection();
            }}
            onClick={handleEditorClick}
            data-placeholder="Start writing your notes… Select text to format or highlight, or tap the Bible icon below to quote or annotate scripture."
            className={cn(
              'scribepad-editor text-foreground/95',
              noteFont === 'serif'
                ? 'font-serif'
                : noteFont === 'mono'
                  ? 'font-mono'
                  : noteFont === 'script'
                    ? 'font-script'
                    : 'font-sans'
            )}
            style={{ fontSize: `${fontSize}px`, lineHeight: noteLineHeight }}
          />
        </div>
      </div>

      {/* Sleek Rounded-Top Rich Text Bottom Action Sheet with Smooth In/Out Animation */}
      <div className="shrink-0 z-30">
        {!toolbarExpanded ? (
          <div className="w-full py-2 px-4 bg-card/95 backdrop-blur-md border-t border-border/50 flex items-center justify-between gap-2">
            <button
              onClick={() => setToolbarExpanded(true)}
              className="flex-1 py-1 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
              title="Show rich text formatting"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Tap for formatting</span>
            </button>
            <button
              onClick={onToggleBible}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors shrink-0',
                isBibleOpen
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-surface-low hover:bg-surface-mid text-foreground'
              )}
              title={isBibleOpen ? 'Hide Bible split' : 'Open Bible below'}
            >
              <BibleIcon className="w-3.5 h-3.5" />
              <span>Bible</span>
            </button>
          </div>
        ) : (
          <div className="rounded-t-[26px] bg-card border-t border-border/50 sheet-shadow sheet-enter">
            {/* Drag / Minimize handle */}
            <button
              onClick={() => {
                setShowHighlights(false);
                setToolbarExpanded(false);
              }}
              className="w-full pt-2.5 pb-1 flex flex-col items-center gap-2 focus:outline-none"
              title="Minimize formatting sheet"
            >
              <span className="w-9 h-1 rounded-full bg-foreground/80" />
              <span className="text-[11px] font-semibold text-muted-foreground tracking-wide">
                Format
              </span>
            </button>

            {/* Single horizontally scrollable row: Highlight capsule + icon/label tiles */}
            <div className="flex items-stretch gap-2 px-3.5 pt-1 pb-2 overflow-x-auto hide-scrollbar">
              {/* Highlight Color Capsule (clear X circle + color circles + expand cluster) */}
              <div className="shrink-0 flex items-center gap-2 px-3 py-2 rounded-2xl bg-surface-low">
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    clearHighlight();
                  }}
                  className="w-8 h-8 rounded-full shrink-0 border border-foreground/30 bg-card hover:bg-surface-mid text-foreground/75 flex items-center justify-center transition-transform active:scale-90"
                  title="Clear highlight"
                  aria-label="Clear highlight"
                >
                  <X className="w-3.5 h-3.5 stroke-[2.2]" />
                </button>
                {(showHighlights
                  ? (['yellow', 'green', 'blue', 'orange', 'pink', 'purple'] as HighlightColor[])
                  : (['yellow', 'green', 'blue'] as HighlightColor[])
                ).map((c) => (
                  <button
                    key={c}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyHighlight(c);
                    }}
                    className={cn(
                      'w-8 h-8 rounded-full shrink-0 transition-transform active:scale-90 hover:scale-105',
                      HIGHLIGHT_COLORS[c].dot
                    )}
                    title={`Highlight ${HIGHLIGHT_COLORS[c].label}`}
                  />
                ))}
                {!showHighlights && (
                  <button
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setShowHighlights(true);
                    }}
                    className="flex items-center -space-x-2 pl-1 pr-0.5 py-1 hover:opacity-80 transition-opacity shrink-0"
                    title="More highlight colors"
                  >
                    <span className="w-4 h-4 rounded-full bg-[#e68a5c] ring-1 ring-surface-low" />
                    <span className="w-4 h-4 rounded-full bg-[#e26d9f] ring-1 ring-surface-low" />
                    <span className="w-4 h-4 rounded-full bg-[#8d6ee8] ring-1 ring-surface-low" />
                  </button>
                )}
              </div>

              {/* Bible Quick-Toggle Tile (opens/closes resizable Bible below on portrait or side-by-side on landscape) */}
              <button
                onMouseDown={(e) => {
                  e.preventDefault();
                  onToggleBible();
                }}
                className={cn(
                  'shrink-0 min-w-[60px] px-2.5 py-2 rounded-2xl flex flex-col items-center justify-center gap-1 transition-colors active:scale-95',
                  isBibleOpen
                    ? 'bg-secondary text-secondary-foreground'
                    : 'bg-surface-low hover:bg-surface-mid'
                )}
                title={isBibleOpen ? 'Close Bible split' : 'Open Bible below'}
              >
                <BibleIcon className="w-4 h-4" />
                <span className="text-[10px] font-semibold">Bible</span>
              </button>

              {/* Formatting Action Tiles */}
              {[
                { label: 'Bold', icon: Bold, onClick: () => runCmd('bold') },
                { label: 'Italic', icon: Italic, onClick: () => runCmd('italic') },
                { label: 'Under', icon: Underline, onClick: () => runCmd('underline') },
                { label: 'Strike', icon: Strikethrough, onClick: () => runCmd('strikeThrough') },
                { label: 'Heading', icon: Heading2, onClick: toggleHeading },
                { label: 'Bullets', icon: List, onClick: () => runCmd('insertUnorderedList') },
                { label: 'Numbers', icon: ListOrdered, onClick: () => runCmd('insertOrderedList') },
                { label: 'Quote', icon: Quote, onClick: () => runCmd('formatBlock', 'BLOCKQUOTE') },
                { label: 'Clear', icon: Eraser, onClick: clearFormatting },
                { label: 'Undo', icon: Undo2, onClick: () => runCmd('undo') },
                { label: 'Redo', icon: Redo2, onClick: () => runCmd('redo') },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.label}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      item.onClick();
                    }}
                    className="shrink-0 min-w-[60px] px-2.5 py-2 rounded-2xl bg-surface-low hover:bg-surface-mid flex flex-col items-center justify-center gap-1 transition-colors active:scale-95"
                    title={item.label}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="text-[10px] font-semibold">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              onClick={() => {
                setShowHighlights(false);
                setToolbarExpanded(false);
              }}
              className="w-full pb-2.5 pt-0.5 flex items-center justify-center gap-1 text-[10px] font-semibold text-muted-foreground/80 hover:text-foreground transition-colors"
            >
              <ChevronDown className="w-3 h-3" />
              <span>Hide formatting</span>
            </button>
          </div>
        )}
      </div>

      {/* List Verses Sheet (visual run-through of every quoted/annotated scripture in this note) */}
      {showVersesList && (
        <div
          className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowVersesList(false)}
        >
          <div
            className="w-full sm:max-w-md max-h-[75vh] rounded-t-[28px] sm:rounded-[28px] bg-card border border-border/70 shadow-2xl flex flex-col overflow-hidden sheet-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-extrabold tracking-tight">
                  Verses in This Note
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  {note.anchors.length} linked {note.anchors.length === 1 ? 'passage' : 'passages'}
                </p>
              </div>
              <button
                onClick={() => setShowVersesList(false)}
                className="p-2 rounded-full hover:bg-surface-low text-muted-foreground"
                aria-label="Close verses list"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {note.anchors.length === 0 ? (
                <div className="py-10 text-center space-y-1.5">
                  <p className="text-sm font-bold">No verses linked yet</p>
                  <p className="text-xs text-muted-foreground">
                    Open the Bible and tap Quote or Annotate on any verse.
                  </p>
                </div>
              ) : (
                note.anchors.map((a) => {
                  const colorMeta = HIGHLIGHT_COLORS[a.color];
                  return (
                    <button
                      key={a.id}
                      onClick={() => {
                        setShowVersesList(false);
                        onJumpToScripture({
                          bookId: a.bookId,
                          chapter: a.chapter,
                          verses: a.verses,
                          version: a.version,
                        });
                      }}
                      className="w-full text-left rounded-2xl bg-surface-low/65 hover:bg-surface-mid p-4 space-y-1.5 transition-colors"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-2 text-xs font-extrabold">
                          <span className={cn('w-2 h-2 rounded-full shrink-0', colorMeta.dot)} />
                          {a.reference}
                        </span>
                        <span className="text-[10px] font-bold text-muted-foreground">
                          {a.version}
                        </span>
                      </div>
                      {a.textSnapshot && (
                        <p className="text-xs font-serif text-foreground/85 leading-relaxed line-clamp-3">
                          &ldquo;{a.textSnapshot}&rdquo;
                        </p>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Note Confirmation Modal */}
      {showDeleteConfirm && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-5"
          onClick={() => setShowDeleteConfirm(false)}
        >
          <div
            className="w-full max-w-sm rounded-[28px] bg-card border border-border/70 shadow-2xl p-6 space-y-5 sheet-enter"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-note-title"
          >
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <h3 id="delete-note-title" className="text-base font-extrabold tracking-tight">
                  Delete this note?
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  &ldquo;{note.title?.trim() || 'Untitled Note'}&rdquo; will be permanently removed along with its linked scripture highlights.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 py-2.5 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-bold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDeleteConfirm(false);
                  onDeleteNote(note.id);
                }}
                className="flex-1 py-2.5 rounded-full bg-destructive text-destructive-foreground hover:opacity-90 text-xs font-bold transition-opacity"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
