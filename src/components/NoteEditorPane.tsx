import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bold,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Eraser,
  ExternalLink,
  GripVertical,
  Hash,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Mic,
  MicOff,
  MoreVertical,
  Pin,
  Plus,
  Quote,
  Redo2,
  RotateCcw,
  Sparkles,
  Square,
  Strikethrough,
  Tag,
  Trash2,
  Underline,
  Undo2,
  X,
} from 'lucide-react';
import { HIGHLIGHT_COLORS, HighlightColor, NoteFont, PRESET_TAGS, ScriptureAnchor, SermonNote } from '@/types';
import { sanitizeNoteHTML } from '@/lib/sanitize';
import { SCRIPTURE_REGEX, expandVerseSpec, parseScriptureReference } from '@/lib/scripture-utils';
import { BIBLE_TRANSLATIONS, findBookByName } from '@/services/bible';
import {
  type ActiveSpeechSession,
  type SpeechState,
  startVoiceTypingSession,
  type VoiceEngine,
} from '@/services/speech-to-text';
import { buildAsrContextTerms } from '@/services/bible-voice-lexicon';
import { enhanceVoiceDraft, normalizeSpokenScriptureRefs } from '@/services/voice-cleanup';
import { cn, formatRelativeDate } from '@/lib/utils';
import { BibleIcon } from '@/components/icons/ScribeIcons';
import { CircleBackButton } from '@/components/ui/BackButton';

export interface PendingScriptureInsert {
  id: number;
  html: string;
  mode: 'quote' | 'annotate';
}

interface NoteEditorPaneProps {
  note: SermonNote;
  allNotes?: SermonNote[];
  isBibleOpen: boolean;
  activeAnchorId: string | null;
  autoDetectRefs: boolean;
  fontSize: number;
  noteLineHeight?: number;
  noteFont?: NoteFont;
  voiceEngine?: VoiceEngine;
  offlineSpeechModel?: 'moonshine-tiny' | 'whisper-base';
  speechLocale?: string;
  pendingInsert?: PendingScriptureInsert | null;
  onInsertConsumed?: () => void;
  customTags?: string[];
  onAddCustomTag?: (tag: string) => void;
  onBack: () => void;
  onToggleBible: () => void;
  onOpenNoteSettings?: () => void;
  onUpdateNote: (updated: SermonNote) => void;
  onDeleteNote: (noteId: string) => void;
  onOpenNoteById?: (noteId: string) => void;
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

interface ActiveEditorFormats {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strike: boolean;
  heading: 'H1' | 'H2' | 'H3' | null;
  link: boolean;
  ul: boolean;
  ol: boolean;
  blockquote: boolean;
  highlights: HighlightColor[];
}

const EMPTY_ACTIVE_FORMATS: ActiveEditorFormats = {
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  heading: null,
  link: false,
  ul: false,
  ol: false,
  blockquote: false,
  highlights: [],
};

function parseCssColorToRgb(colorStr: string | null | undefined): [number, number, number] | null {
  if (!colorStr) return null;
  const s = colorStr.trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'none' || s === 'inherit' || s === 'initial') {
    return null;
  }
  const rgbaMatch = s.match(
    /^rgba?\(\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)\s*[,\s]\s*(\d+(?:\.\d+)?)(?:\s*[,/]\s*([\d.]+))?\s*\)$/
  );
  if (rgbaMatch) {
    const alpha = rgbaMatch[4] !== undefined ? parseFloat(rgbaMatch[4]) : 1;
    if (alpha <= 0.01) return null;
    return [Number(rgbaMatch[1]), Number(rgbaMatch[2]), Number(rgbaMatch[3])];
  }
  const hexMatch = s.match(/^#([0-9a-f]{6})$/);
  if (hexMatch) {
    const n = parseInt(hexMatch[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  return null;
}

const HIGHLIGHT_RGB_ENTRIES: [HighlightColor, [number, number, number]][] = (
  Object.entries(HIGHLIGHT_HEX) as [HighlightColor, string][]
).map(([k, hex]) => [k, parseCssColorToRgb(hex) || [0, 0, 0]]);

function matchHighlightColor(colorStr: string | null | undefined): HighlightColor | null {
  const rgb = parseCssColorToRgb(colorStr);
  if (!rgb) return null;
  let best: HighlightColor | null = null;
  let bestDist = Infinity;
  for (const [key, target] of HIGHLIGHT_RGB_ENTRIES) {
    const dr = rgb[0] - target[0];
    const dg = rgb[1] - target[1];
    const db = rgb[2] - target[2];
    const dist = dr * dr + dg * dg + db * db;
    if (dist < bestDist) {
      bestDist = dist;
      best = key;
    }
  }
  return bestDist <= 250 ? best : null;
}

function findEnclosingHighlightSpan(node: Node | null, root: HTMLElement): HTMLElement | null {
  let cur: HTMLElement | null =
    node?.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node?.parentElement || null;
  while (cur && cur !== root) {
    if (cur.classList.contains('sp-scripture-block')) return null;
    if (matchHighlightColor(cur.style?.backgroundColor)) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

function detectActiveEditorFormats(
  root: HTMLElement,
  range: Range | null
): ActiveEditorFormats {
  if (!range || !root.contains(range.startContainer)) {
    return EMPTY_ACTIVE_FORMATS;
  }

  const startEl =
    range.startContainer.nodeType === Node.ELEMENT_NODE
      ? (range.startContainer as HTMLElement)
      : range.startContainer.parentElement;

  if (startEl?.closest('.sp-scripture-block')) {
    return EMPTY_ACTIVE_FORMATS;
  }

  let heading: 'H1' | 'H2' | 'H3' | null = null;
  let blockquote = false;
  let ul = false;
  let ol = false;
  let link = false;

  // Inspect block & list hierarchy walking upward from selection start
  let cur: HTMLElement | null = startEl;
  let foundList = false;
  while (cur && cur !== root) {
    const tag = cur.tagName;
    if (!heading && (tag === 'H1' || tag === 'H2' || tag === 'H3')) {
      heading = tag;
    }
    if (tag === 'BLOCKQUOTE') {
      blockquote = true;
    }
    if (!foundList && (tag === 'UL' || tag === 'OL')) {
      foundList = true;
      if (tag === 'UL') ul = true;
      else ol = true;
    }
    if (tag === 'A' && cur.hasAttribute('href')) {
      link = true;
    }
    cur = cur.parentElement;
  }

  const highlights = new Set<HighlightColor>();
  const inspectInlineChain = (node: Node | null) => {
    let n: HTMLElement | null =
      node?.nodeType === Node.ELEMENT_NODE ? (node as HTMLElement) : node?.parentElement || null;
    let nodeBold = false;
    let nodeItalic = false;
    let nodeUnder = false;
    let nodeStrike = false;

    while (n && n !== root && !n.classList.contains('sp-scripture-block')) {
      const tag = n.tagName;
      if (tag === 'B' || tag === 'STRONG') nodeBold = true;
      else if (tag === 'I' || tag === 'EM') nodeItalic = true;
      else if (tag === 'U') nodeUnder = true;
      else if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') nodeStrike = true;
      else if (tag === 'A' && n.hasAttribute('href')) link = true;

      if (n.style) {
        if (n.style.fontWeight === 'bold' || Number(n.style.fontWeight) >= 600) nodeBold = true;
        if (n.style.fontStyle === 'italic') nodeItalic = true;
        if (n.style.textDecorationLine?.includes('underline') || n.style.textDecoration?.includes('underline')) {
          if (!n.classList.contains('sp-inline-ref')) nodeUnder = true;
        }
        if (n.style.textDecorationLine?.includes('line-through') || n.style.textDecoration?.includes('line-through')) {
          nodeStrike = true;
        }
        const matched = matchHighlightColor(n.style.backgroundColor);
        if (matched) highlights.add(matched);
      }
      if (tag === 'SPAN' || tag === 'FONT' || tag === 'MARK') {
        const compBg = window.getComputedStyle(n).backgroundColor;
        const matchedComp = matchHighlightColor(compBg);
        if (matchedComp) highlights.add(matchedComp);
      }
      n = n.parentElement;
    }

    return { nodeBold, nodeItalic, nodeUnder, nodeStrike };
  };

  let domBold = false;
  let domItalic = false;
  let domUnder = false;
  let domStrike = false;

  if (range.collapsed) {
    const res = inspectInlineChain(range.startContainer);
    domBold = res.nodeBold;
    domItalic = res.nodeItalic;
    domUnder = res.nodeUnder;
    domStrike = res.nodeStrike;
  } else {
    const ancestor =
      range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? range.commonAncestorContainer
        : range.commonAncestorContainer.parentElement || root;
    const walker = document.createTreeWalker(ancestor, NodeFilter.SHOW_TEXT);
    let anyBold = false;
    let anyItalic = false;
    let anyUnder = false;
    let anyStrike = false;
    let allBold = true;
    let allItalic = true;
    let allUnder = true;
    let allStrike = true;
    let touchedAny = false;

    let t = walker.nextNode() as Text | null;
    while (t) {
      const len = t.nodeValue?.length ?? 0;
      const isEdgeBefore = t === range.startContainer && range.startOffset >= len;
      const isEdgeAfter = t === range.endContainer && range.endOffset <= 0;
      if (len > 0 && !isEdgeBefore && !isEdgeAfter && range.intersectsNode(t)) {
        const hasVisibleChars = (t.nodeValue || '').trim().length > 0;
        const res = inspectInlineChain(t);
        if (hasVisibleChars || range.startContainer === range.endContainer) {
          touchedAny = true;
          if (res.nodeBold) anyBold = true;
          else allBold = false;
          if (res.nodeItalic) anyItalic = true;
          else allItalic = false;
          if (res.nodeUnder) anyUnder = true;
          else allUnder = false;
          if (res.nodeStrike) anyStrike = true;
          else allStrike = false;
        }
      }
      t = walker.nextNode() as Text | null;
    }

    if (touchedAny) {
      domBold = anyBold && allBold;
      domItalic = anyItalic && allItalic;
      domUnder = anyUnder && allUnder;
      domStrike = anyStrike && allStrike;
    } else {
      const res = inspectInlineChain(range.startContainer);
      domBold = res.nodeBold;
      domItalic = res.nodeItalic;
      domUnder = res.nodeUnder;
      domStrike = res.nodeStrike;
    }
  }

  // Combine with live queryCommandState when selection is currently inside editorRoot
  const sel = window.getSelection();
  const isLiveSelection = Boolean(
    sel && sel.rangeCount > 0 && root.contains(sel.getRangeAt(0).commonAncestorContainer)
  );
  let cmdBold = false;
  let cmdItalic = false;
  let cmdUnder = false;
  let cmdStrike = false;
  let cmdUl = false;
  let cmdOl = false;

  if (isLiveSelection) {
    try {
      cmdBold = document.queryCommandState('bold');
      cmdItalic = document.queryCommandState('italic');
      cmdUnder = document.queryCommandState('underline');
      cmdStrike = document.queryCommandState('strikeThrough');
      cmdUl = document.queryCommandState('insertUnorderedList');
      cmdOl = document.queryCommandState('insertOrderedList');
      const cmdBg = document.queryCommandValue('backColor');
      const matchedCmdBg = matchHighlightColor(cmdBg);
      if (matchedCmdBg) highlights.add(matchedCmdBg);
    } catch {
      // ignore
    }
  }

  return {
    bold: cmdBold || domBold,
    italic: cmdItalic || domItalic,
    underline: cmdUnder || domUnder,
    strike: cmdStrike || domStrike,
    heading,
    link,
    ul: ul || cmdUl,
    ol: ol || cmdOl,
    blockquote,
    highlights: Array.from(highlights),
  };
}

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
  return `<div class="sp-scripture-block" data-anchor-id="${escapeHTML(anchor.id)}" data-book-id="${anchor.bookId}" data-chapter="${anchor.chapter}" data-verses="${anchor.verses.join(',')}" data-version="${ver}" data-ref="${ref}"><div class="sp-scripture-label" contenteditable="false" style="text-decoration-color:${hex};">${ref} · ${ver}</div><div class="sp-scripture-text">&ldquo;${quote}&rdquo;</div></div><p><br></p>`;
}

export function buildScriptureRefHTML(anchor: ScriptureAnchor): string {
  const hex = UNDERLINE_HEX[anchor.color] || '#e0a82e';
  const ref = escapeHTML(anchor.reference);
  const ver = escapeHTML(anchor.version);
  return `<span class="sp-inline-ref" style="text-decoration-color:${hex};" data-anchor-id="${escapeHTML(anchor.id)}" data-book-id="${anchor.bookId}" data-chapter="${anchor.chapter}" data-verses="${anchor.verses.join(',')}" data-version="${ver}" data-ref="${ref}">${ref} (${ver})</span>&nbsp;`;
}

export interface QuotedBlockEntry {
  uid: string;
  blockIndex: number;
  anchorId: string;
  reference: string;
  version: string;
  quoteText: string;
  color: ScriptureAnchor['color'];
}

interface ScriptureCardMenuState {
  blockIndex: number;
  anchorId: string;
  reference: string;
  version: string;
  quoteText: string;
  totalBlocks: number;
  x: number;
  y: number;
}

export function attachScriptureBlockMenus(root: HTMLElement): void {
  root.querySelectorAll<HTMLElement>('.sp-inline-ref[contenteditable="false"]').forEach((span) => {
    span.removeAttribute('contenteditable');
  });
  const blocks = root.querySelectorAll<HTMLElement>('.sp-scripture-block');
  blocks.forEach((block) => {
    if (block.getAttribute('contenteditable') === 'false') {
      block.removeAttribute('contenteditable');
    }
    const label = block.querySelector<HTMLElement>('.sp-scripture-label');
    if (label && label.getAttribute('contenteditable') !== 'false') {
      label.setAttribute('contenteditable', 'false');
    }
    if (!block.querySelector(':scope > .sp-scripture-menu-btn')) {
      const refLabel = (block.getAttribute('data-ref') || label?.textContent?.trim() || 'quoted scripture').trim();
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sp-scripture-menu-btn';
      btn.setAttribute('contenteditable', 'false');
      btn.setAttribute('data-sp-menu-trigger', 'true');
      btn.setAttribute('aria-label', `Options for ${refLabel}`);
      btn.title = 'Scripture options';
      btn.innerHTML =
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>';
      block.prepend(btn);
    }
  });
}

export function extractCleanEditorHTML(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('.sp-scripture-menu-btn').forEach((btn) => btn.remove());
  clone.querySelectorAll<HTMLElement>('.sp-inline-ref').forEach((span) => {
    span.removeAttribute('contenteditable');
    span.removeAttribute('data-sp-active-ref');
  });
  return sanitizeNoteHTML(clone.innerHTML);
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

function resolveTranslationVersion(rawCode: string, fallback: string): string {
  const clean = rawCode.trim().toUpperCase();
  if (!clean) return fallback;
  const matched = BIBLE_TRANSLATIONS.find(
    (t) => t.id.toUpperCase() === clean || t.label.toUpperCase() === clean
  );
  return matched ? matched.id : clean;
}

function unwrapElementPreservingChildren(el: HTMLElement): void {
  const parent = el.parentNode;
  if (!parent) return;
  const frag = document.createDocumentFragment();
  while (el.firstChild) {
    frag.appendChild(el.firstChild);
  }
  parent.replaceChild(frag, el);
}

const BLOCK_CONTAINER_TAGS = new Set([
  'P', 'DIV', 'LI', 'BLOCKQUOTE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'PRE', 'HR',
]);

export interface SavedCaretDescriptor {
  groupIndex: number;
  charOffset: number;
}

export interface NoteHistoryEntry {
  richContent: string;
  title: string;
  speaker: string;
  series: string;
  tags: string[];
  anchors: ScriptureAnchor[];
  caret: SavedCaretDescriptor | null;
}

interface NoteHistoryState {
  past: NoteHistoryEntry[];
  present: NoteHistoryEntry;
  future: NoteHistoryEntry[];
}

const MAX_HISTORY_STEPS = 60;
const savedCaretByNote = new Map<string, SavedCaretDescriptor>();
const noteHistoryStore = new Map<string, NoteHistoryState>();

export function getBlockContainer(node: Node | null, editorRoot: HTMLElement): HTMLElement {
  let cur: Node | null = node;
  while (cur && cur !== editorRoot) {
    if (
      cur.nodeType === Node.ELEMENT_NODE &&
      cur.parentElement === editorRoot &&
      BLOCK_CONTAINER_TAGS.has((cur as HTMLElement).tagName)
    ) {
      return cur as HTMLElement;
    }
    cur = cur.parentNode;
  }
  return editorRoot;
}

type LogicalGroup =
  | { kind: 'block'; el: HTMLElement }
  | { kind: 'inline'; nodes: Node[] };

function getLogicalGroups(root: HTMLElement): LogicalGroup[] {
  const groups: LogicalGroup[] = [];
  let inlineRun: Node[] = [];
  const flushInline = () => {
    if (inlineRun.length > 0) {
      groups.push({ kind: 'inline', nodes: inlineRun });
      inlineRun = [];
    }
  };
  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      const el = child as HTMLElement;
      if (el.tagName === 'UL' || el.tagName === 'OL') {
        flushInline();
        const items = Array.from(el.children).filter(
          (c): c is HTMLElement => c.tagName === 'LI'
        );
        if (items.length > 0) {
          items.forEach((li) => groups.push({ kind: 'block', el: li }));
        } else {
          groups.push({ kind: 'block', el });
        }
        continue;
      }
      if (BLOCK_CONTAINER_TAGS.has(el.tagName)) {
        flushInline();
        groups.push({ kind: 'block', el });
        continue;
      }
    }
    inlineRun.push(child);
  }
  flushInline();
  return groups;
}

function collectGroupTextNodes(group: LogicalGroup): Text[] {
  const out: Text[] = [];
  const collectFrom = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      if (!node.parentElement?.closest('.sp-scripture-menu-btn')) {
        out.push(node as Text);
      }
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      if ((node as HTMLElement).classList?.contains('sp-scripture-menu-btn')) return;
      for (const ch of Array.from(node.childNodes)) {
        collectFrom(ch);
      }
    }
  };
  if (group.kind === 'block') {
    collectFrom(group.el);
  } else {
    group.nodes.forEach(collectFrom);
  }
  return out;
}

function groupContainsNode(group: LogicalGroup, node: Node): boolean {
  if (group.kind === 'block') {
    return group.el === node || group.el.contains(node);
  }
  return group.nodes.some((n) => n === node || n.contains(node));
}

function countCharsBeforeInGroup(group: LogicalGroup, container: Node, offset: number): number {
  const texts = collectGroupTextNodes(group);
  let total = 0;
  for (const t of texts) {
    const len = t.nodeValue?.length ?? 0;
    if (t === container) {
      return total + Math.min(len, offset);
    }
    const r = document.createRange();
    r.selectNodeContents(t);
    try {
      const target = document.createRange();
      target.setStart(container, offset);
      target.collapse(true);
      if (r.compareBoundaryPoints(Range.END_TO_START, target) <= 0) {
        total += len;
      } else {
        break;
      }
    } catch {
      break;
    }
  }
  return total;
}

function getCaretDescriptorIn(root: HTMLElement): SavedCaretDescriptor | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer)) return null;

  const groups = getLogicalGroups(root);
  if (groups.length === 0) return { groupIndex: 0, charOffset: 0 };

  if (range.startContainer === root) {
    const childAt = root.childNodes[Math.max(0, Math.min(root.childNodes.length - 1, range.startOffset - 1))];
    if (range.startOffset === 0 || !childAt) {
      return { groupIndex: 0, charOffset: 0 };
    }
    const idx = groups.findIndex((g) => groupContainsNode(g, childAt));
    if (idx !== -1) {
      const texts = collectGroupTextNodes(groups[idx]);
      const charCount = texts.reduce((acc, t) => acc + (t.nodeValue?.length ?? 0), 0);
      return { groupIndex: idx, charOffset: charCount };
    }
    return { groupIndex: groups.length - 1, charOffset: 0 };
  }

  for (let i = 0; i < groups.length; i++) {
    if (groupContainsNode(groups[i], range.startContainer)) {
      return {
        groupIndex: i,
        charOffset: countCharsBeforeInGroup(groups[i], range.startContainer, range.startOffset),
      };
    }
  }
  return null;
}

function resolveRangeFromDescriptor(
  root: HTMLElement,
  desc: SavedCaretDescriptor | null | undefined
): Range | null {
  if (!desc) return null;
  const groups = getLogicalGroups(root);
  if (groups.length === 0) return null;
  const idx = Math.max(0, Math.min(groups.length - 1, desc.groupIndex));
  const group = groups[idx];
  const texts = collectGroupTextNodes(group);
  let pos = 0;
  let lastText: Text | null = null;
  for (const t of texts) {
    lastText = t;
    const len = t.nodeValue?.length ?? 0;
    if (pos + len >= desc.charOffset) {
      const r = document.createRange();
      r.setStart(t, Math.max(0, Math.min(len, desc.charOffset - pos)));
      r.collapse(true);
      return r;
    }
    pos += len;
  }
  const r = document.createRange();
  if (lastText) {
    r.setStart(lastText, lastText.nodeValue?.length ?? 0);
  } else if (group.kind === 'block') {
    r.setStart(group.el, 0);
  } else if (group.nodes[0]) {
    r.setStartBefore(group.nodes[0]);
  } else {
    r.selectNodeContents(root);
  }
  r.collapse(true);
  return r;
}

function setCaretDescriptorIn(
  root: HTMLElement,
  desc: SavedCaretDescriptor | null | undefined
): void {
  const sel = window.getSelection();
  if (!sel) return;
  const resolved = resolveRangeFromDescriptor(root, desc);
  if (resolved) {
    sel.removeAllRanges();
    sel.addRange(resolved);
  }
}

function isBlockElementEmpty(el: HTMLElement): boolean {
  const cleanedText = (el.textContent || '').replace(/[\u200B\u00A0\s]/g, '');
  if (cleanedText.length > 0) return false;
  return !el.querySelector('.sp-inline-ref, .sp-scripture-block, img');
}

function insertQuoteBlockAtRange(
  root: HTMLElement,
  targetRange: Range,
  quoteHTML: string
): { focusNode: Node; focusOffset: number } | null {
  const temp = document.createElement('div');
  temp.innerHTML = quoteHTML;
  const blockNode = temp.querySelector('.sp-scripture-block') as HTMLElement | null;
  if (!blockNode) return null;

  const makeSpacerP = () => {
    const p = document.createElement('p');
    p.appendChild(document.createElement('br'));
    return p;
  };

  if (!targetRange.collapsed) {
    targetRange.deleteContents();
  }

  // Never nest inside an existing quoted scripture block; insert immediately after it
  const startEl =
    targetRange.startContainer.nodeType === Node.ELEMENT_NODE
      ? (targetRange.startContainer as HTMLElement)
      : targetRange.startContainer.parentElement;
  const existingQuote = startEl?.closest('.sp-scripture-block') as HTMLElement | null;
  if (existingQuote && existingQuote.parentNode) {
    existingQuote.parentNode.insertBefore(blockNode, existingQuote.nextSibling);
    const nextEl = blockNode.nextElementSibling as HTMLElement | null;
    if (nextEl && nextEl.tagName === 'P' && isBlockElementEmpty(nextEl)) {
      return { focusNode: nextEl, focusOffset: 0 };
    }
    const spacer = makeSpacerP();
    blockNode.parentNode?.insertBefore(spacer, blockNode.nextSibling);
    return { focusNode: spacer, focusOffset: 0 };
  }

  // If cursor sits inside an inline scripture pill, place quote relative to its boundary without slicing it
  const enclosingInlineRef = startEl?.closest('.sp-inline-ref') as HTMLElement | null;
  if (enclosingInlineRef && enclosingInlineRef.parentNode) {
    targetRange.setStartAfter(enclosingInlineRef);
    targetRange.collapse(true);
  }

  // Find direct block child under root containing range
  let directChild: HTMLElement | null = null;
  let cur: Node | null = targetRange.startContainer;
  while (cur && cur !== root) {
    if (
      cur.nodeType === Node.ELEMENT_NODE &&
      cur.parentElement === root &&
      BLOCK_CONTAINER_TAGS.has((cur as HTMLElement).tagName)
    ) {
      directChild = cur as HTMLElement;
      break;
    }
    cur = cur.parentNode;
  }

  // If inside a list item, place cleanly after the list (or split list if mid-list)
  const insideLi = startEl?.closest('li') as HTMLElement | null;
  const parentList = insideLi?.closest('ul, ol') as HTMLElement | null;
  if (parentList && parentList.parentElement === root && insideLi) {
    const tailLis = [];
    let sibling = insideLi.nextElementSibling;
    while (sibling) {
      const next = sibling.nextElementSibling;
      tailLis.push(sibling);
      sibling = next;
    }
    parentList.parentNode?.insertBefore(blockNode, parentList.nextSibling);
    if (tailLis.length > 0) {
      const tailList = document.createElement(parentList.tagName.toLowerCase());
      tailLis.forEach((li) => tailList.appendChild(li));
      blockNode.parentNode?.insertBefore(tailList, blockNode.nextSibling);
      return { focusNode: tailList.firstElementChild || tailList, focusOffset: 0 };
    }
    const spacer = makeSpacerP();
    blockNode.parentNode?.insertBefore(spacer, blockNode.nextSibling);
    return { focusNode: spacer, focusOffset: 0 };
  }

  if (directChild) {
    const beforeRange = document.createRange();
    beforeRange.selectNodeContents(directChild);
    beforeRange.setEnd(targetRange.startContainer, targetRange.startOffset);
    const hasBefore =
      beforeRange.toString().replace(/[\u200B\u00A0\s]/g, '').length > 0 ||
      Boolean(beforeRange.cloneContents().querySelector('.sp-inline-ref, img'));

    const afterRange = document.createRange();
    afterRange.selectNodeContents(directChild);
    afterRange.setStart(targetRange.startContainer, targetRange.startOffset);
    const hasAfter =
      afterRange.toString().replace(/[\u200B\u00A0\s]/g, '').length > 0 ||
      Boolean(afterRange.cloneContents().querySelector('.sp-inline-ref, img'));

    if (!hasBefore && !hasAfter) {
      // Cursor was on an empty paragraph: replace it cleanly with the quote card + trailing blank line
      const spacer = makeSpacerP();
      directChild.parentNode?.insertBefore(blockNode, directChild);
      directChild.parentNode?.insertBefore(spacer, directChild);
      directChild.remove();
      return { focusNode: spacer, focusOffset: 0 };
    }

    if (!hasBefore && hasAfter) {
      // Cursor was at the start of a paragraph: insert quote card right above it
      directChild.parentNode?.insertBefore(blockNode, directChild);
      return { focusNode: directChild, focusOffset: 0 };
    }

    if (hasBefore && !hasAfter) {
      // Cursor was at the end of a paragraph: insert quote card right after it
      directChild.parentNode?.insertBefore(blockNode, directChild.nextSibling);
      const nextSib = blockNode.nextElementSibling as HTMLElement | null;
      if (nextSib && nextSib.tagName === 'P' && isBlockElementEmpty(nextSib)) {
        return { focusNode: nextSib, focusOffset: 0 };
      }
      const spacer = makeSpacerP();
      blockNode.parentNode?.insertBefore(spacer, blockNode.nextSibling);
      return { focusNode: spacer, focusOffset: 0 };
    }

    // Cursor was in the middle of a paragraph: split paragraph cleanly around the quote card
    const tailFrag = afterRange.extractContents();
    const tailTag =
      directChild.tagName === 'H1' ||
      directChild.tagName === 'H2' ||
      directChild.tagName === 'H3' ||
      directChild.tagName === 'BLOCKQUOTE'
        ? directChild.tagName.toLowerCase()
        : 'p';
    const tailEl = document.createElement(tailTag);
    tailEl.appendChild(tailFrag);
    directChild.parentNode?.insertBefore(blockNode, directChild.nextSibling);
    blockNode.parentNode?.insertBefore(tailEl, blockNode.nextSibling);
    return { focusNode: tailEl, focusOffset: 0 };
  }

  // Top-level inline nodes directly under editorRoot without a wrapping <p>
  if (isBlockElementEmpty(root)) {
    root.innerHTML = '';
    const spacer = makeSpacerP();
    root.appendChild(blockNode);
    root.appendChild(spacer);
    return { focusNode: spacer, focusOffset: 0 };
  }

  targetRange.insertNode(blockNode);
  const nextSib = blockNode.nextSibling;
  if (
    nextSib &&
    ((nextSib.nodeType === Node.TEXT_NODE && (nextSib.nodeValue || '').trim().length > 0) ||
      (nextSib.nodeType === Node.ELEMENT_NODE && !isBlockElementEmpty(nextSib as HTMLElement)))
  ) {
    const r = document.createRange();
    r.setStartBefore(nextSib);
    return { focusNode: r.startContainer, focusOffset: r.startOffset };
  }
  const spacer = makeSpacerP();
  blockNode.parentNode?.insertBefore(spacer, blockNode.nextSibling);
  return { focusNode: spacer, focusOffset: 0 };
}

export function getCaretCharOffsetIn(container: Node): number | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;
  const range = sel.getRangeAt(0);
  if (!container.contains(range.startContainer)) return null;
  try {
    const pre = range.cloneRange();
    pre.selectNodeContents(container);
    pre.setEnd(range.startContainer, range.startOffset);
    return pre.toString().length;
  } catch {
    return null;
  }
}

export function setCaretCharOffsetIn(container: Node, targetOffset: number): void {
  const sel = window.getSelection();
  if (!sel) return;
  const clamped = Math.max(0, targetOffset);
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      const parent = node.parentElement;
      if (parent?.closest('.sp-scripture-menu-btn, .sp-scripture-label')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let pos = 0;
  let lastText: Text | null = null;
  let cur = walker.nextNode();
  while (cur) {
    const t = cur as Text;
    lastText = t;
    const len = t.nodeValue?.length ?? 0;
    if (pos + len >= clamped) {
      const r = document.createRange();
      r.setStart(t, Math.min(len, clamped - pos));
      r.collapse(true);
      sel.removeAllRanges();
      sel.addRange(r);
      return;
    }
    pos += len;
    cur = walker.nextNode();
  }

  const r = document.createRange();
  if (lastText) {
    const len = lastText.nodeValue?.length ?? 0;
    r.setStart(lastText, len);
  } else {
    r.selectNodeContents(container);
  }
  r.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r);
}

/**
 * Synchronizes edited .sp-inline-ref elements so users can edit or backspace
 * annotated references one character at a time while keeping scriptural styling
 * and up-to-date book/chapter/verse metadata, peeling non-scripture text or
 * unwrapping when no chapter:verse remains.
 */
function syncInlineScriptureRefs(
  root: HTMLElement,
  defaultVersion: string,
  options?: { isBlur?: boolean }
): boolean {
  let changed = false;
  const spans = Array.from(root.querySelectorAll<HTMLElement>('.sp-inline-ref'));

  for (const span of spans) {
    if (span.getAttribute('contenteditable') !== null) {
      span.removeAttribute('contenteditable');
      changed = true;
    }

    const rawText = span.textContent || '';
    if (rawText.length === 0) {
      span.remove();
      changed = true;
      continue;
    }
    if (span.querySelector('br, p, div, ul, ol, li, blockquote') || /[\r\n]/.test(rawText)) {
      unwrapElementPreservingChildren(span);
      changed = true;
      continue;
    }
    if (rawText.replace(/[\u200B\s\u00A0]/g, '').length === 0) {
      unwrapElementPreservingChildren(span);
      changed = true;
      continue;
    }

    const cleanText = rawText.replace(/\u00A0/g, ' ');
    const regex = new RegExp(SCRIPTURE_REGEX.source, 'gi');
    let matched: {
      start: number;
      end: number;
      rawRef: string;
      parsed: NonNullable<ReturnType<typeof parseScriptureReference>>;
      book: NonNullable<ReturnType<typeof findBookByName>>;
    } | null = null;

    let m: RegExpExecArray | null;
    while ((m = regex.exec(cleanText)) !== null) {
      const candidateRaw = m[0].trim();
      const parsed = parseScriptureReference(candidateRaw);
      const book = parsed ? findBookByName(parsed.bookName) : undefined;
      if (parsed && book && parsed.chapter >= 1 && parsed.chapter <= book.chapters) {
        const leadingTrim = m[0].length - m[0].trimStart().length;
        const start = m.index + leadingTrim;
        const end = start + candidateRaw.length;
        matched = { start, end, rawRef: candidateRaw, parsed, book };
        break;
      }
    }

    if (!matched) {
      unwrapElementPreservingChildren(span);
      changed = true;
      continue;
    }

    const verses = expandVerseSpec(matched.parsed.verseSpec);
    if (verses.length === 0) {
      unwrapElementPreservingChildren(span);
      changed = true;
      continue;
    }

    let refEnd = matched.end;
    const tail = cleanText.slice(matched.end);
    const existingVer = span.getAttribute('data-version') || defaultVersion;
    let nextVersion = existingVer;

    const fullVerMatch = tail.match(/^\s*\(([A-Za-z0-9]{2,10})\)/);
    if (fullVerMatch) {
      refEnd += fullVerMatch[0].length;
      nextVersion = resolveTranslationVersion(fullVerMatch[1], existingVer);
    } else if (!options?.isBlur) {
      const partialVerMatch = tail.match(/^\s*\([A-Za-z0-9]{0,10}$/);
      const partialRangeMatch = tail.match(/^\s*(?:[-–—]|,)\s*$/);
      if (partialVerMatch || partialRangeMatch) {
        refEnd = cleanText.length;
      }
    }

    const prefix = rawText.slice(0, matched.start);
    const refSlice = rawText.slice(matched.start, refEnd);
    const suffix = rawText.slice(refEnd);

    if (prefix.length > 0 || suffix.length > 0) {
      const parent = span.parentNode;
      if (parent) {
        if (prefix.length > 0) {
          parent.insertBefore(document.createTextNode(prefix), span);
        }
        span.textContent = refSlice;
        if (suffix.length > 0) {
          parent.insertBefore(document.createTextNode(suffix), span.nextSibling);
        }
        changed = true;
      }
    }

    // Rescue trailing ", 1" / ", 2" / ", 3" if user next typed a numbered book like "Cor. 13:4"
    const splitNumMatch = (span.textContent || '').match(/^(.+?)(,\s*)([123])$/);
    const nextNode = span.nextSibling;
    if (
      splitNumMatch &&
      nextNode &&
      nextNode.nodeType === Node.TEXT_NODE &&
      /^(?:\s|\u00A0)*(?:Samuel|Sam|Sml|Sa|Sm|Kings|King|Kgs|Kng|Ki|Kg|Chronicles|Chronicle|Chron|Chrn|Chr|Ch|Corinthians|Corinthian|Corinth|Cor|Co|Thessalonians|Thessalonian|Thess|Thes|Ths|Th|Timothy|Tim|Tm|Ti|Peter|Pet|Ptr|Pt|Pe|John|Jhn|Joh|Jno|Jn|Jo)\b(?:\.\s*|\s+)\d{1,3}:\d/i.test(
        nextNode.nodeValue || ''
      )
    ) {
      const shortenedRaw = splitNumMatch[1].trim();
      const reParsed = parseScriptureReference(shortenedRaw);
      const reBook = reParsed ? findBookByName(reParsed.bookName) : undefined;
      const reVerses = reParsed ? expandVerseSpec(reParsed.verseSpec) : [];
      if (reParsed && reBook && reVerses.length > 0) {
        span.textContent = shortenedRaw;
        nextNode.nodeValue = `${splitNumMatch[2]}${splitNumMatch[3]}${nextNode.nodeValue || ''}`;
        matched = { start: 0, end: shortenedRaw.length, rawRef: shortenedRaw, parsed: reParsed, book: reBook };
        verses.splice(0, verses.length, ...reVerses);
        changed = true;
      }
    }

    const nextBookId = String(matched.book.id);
    const nextChapter = String(matched.parsed.chapter);
    const nextVerses = verses.join(',');
    const nextRef = matched.rawRef;

    if (span.getAttribute('data-book-id') !== nextBookId) {
      span.setAttribute('data-book-id', nextBookId);
      changed = true;
    }
    if (span.getAttribute('data-chapter') !== nextChapter) {
      span.setAttribute('data-chapter', nextChapter);
      changed = true;
    }
    if (span.getAttribute('data-verses') !== nextVerses) {
      span.setAttribute('data-verses', nextVerses);
      changed = true;
    }
    if (span.getAttribute('data-version') !== nextVersion) {
      span.setAttribute('data-version', nextVersion);
      changed = true;
    }
    if (span.getAttribute('data-ref') !== nextRef) {
      span.setAttribute('data-ref', nextRef);
      changed = true;
    }
  }

  return changed;
}

/**
 * Converts plain-text scripture references (e.g. "John 3:16", "Jn 3:16", "Mat. 5:3")
 * inside a contentEditable root into editable .sp-inline-ref links without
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
      if (!parsed || !book || parsed.chapter < 1 || parsed.chapter > book.chapters) continue;

      const verses = expandVerseSpec(parsed.verseSpec);
      if (verses.length === 0) continue;

      if (m.index > lastIndex) {
        frag.appendChild(document.createTextNode(text.slice(lastIndex, m.index)));
      }

      const span = document.createElement('span');
      span.className = 'sp-inline-ref';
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
  allNotes = [],
  isBibleOpen,
  activeAnchorId,
  autoDetectRefs,
  fontSize,
  noteLineHeight = 1.7,
  noteFont = 'sans',
  voiceEngine = 'native',
  offlineSpeechModel,
  speechLocale,
  pendingInsert,
  onInsertConsumed,
  customTags = [],
  onAddCustomTag,
  onBack,
  onToggleBible,
  onOpenNoteSettings,
  onUpdateNote,
  onDeleteNote,
  onOpenNoteById,
  onJumpToScripture,
}: NoteEditorPaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasScrollRef = useRef<HTMLDivElement | null>(null);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const lastNoteIdRef = useRef<string | null>(null);
  const lastRichLenRef = useRef<number>(0);
  const lastScrollTopRef = useRef<number>(0);
  const savedRangeRef = useRef<Range | null>(null);
  const restoreEditorCaretOnToggleRef = useRef(false);
  const suppressScrollCollapseUntilRef = useRef(0);
  const consumedInsertIdRef = useRef<number>(0);
  const voiceSessionRef = useRef<ActiveSpeechSession | null>(null);
  const allowQuoteFormatRef = useRef(false);
  const quoteTextSnapshotRef = useRef<Map<string, string>>(new Map());
  const isComposingRef = useRef(false);
  const autoLinkTimerRef = useRef<number | null>(null);
  const isRestoringHistoryRef = useRef(false);
  const lastCommitWasTypingRef = useRef(false);
  const lastTypingPushAtRef = useRef(0);
  const forceDiscreteNextInputRef = useRef(false);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [activeInlineRef, setActiveInlineRef] = useState<{
    refLabel: string;
    bookId: number;
    chapter: number;
    verses: number[];
    version: string;
    top: number;
    left: number;
  } | null>(null);

  const [toolbarExpanded, setToolbarExpanded] = useState(true);
  const [showHighlights, setShowHighlights] = useState(false);
  const [activeFormats, setActiveFormats] = useState<ActiveEditorFormats>(EMPTY_ACTIVE_FORMATS);
  const [showTagPicker, setShowTagPicker] = useState(false);
  const [newTagDraft, setNewTagDraft] = useState('');
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showVersesList, setShowVersesList] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [cardMenu, setCardMenu] = useState<ScriptureCardMenuState | null>(null);
  const cardMenuRef = useRef<HTMLDivElement | null>(null);
  const cardMenuBtnRef = useRef<HTMLElement | null>(null);
  const [deleteBlockTarget, setDeleteBlockTarget] = useState<{
    blockIndex: number;
    anchorId: string;
    reference: string;
    version: string;
    quoteText: string;
  } | null>(null);
  const deleteDialogRef = useRef<HTMLDialogElement | null>(null);
  const deleteBackdropPressRef = useRef(false);
  const [reorderModalOpen, setReorderModalOpen] = useState(false);
  const reorderDialogRef = useRef<HTMLDialogElement | null>(null);
  const reorderBackdropPressRef = useRef(false);
  const reorderListRef = useRef<HTMLDivElement | null>(null);
  const [reorderItems, setReorderItems] = useState<QuotedBlockEntry[]>([]);
  const [selectedReorderUid, setSelectedReorderUid] = useState<string | null>(null);
  const [reorderStatusMsg, setReorderStatusMsg] = useState('');
  const [draggingUid, setDraggingUid] = useState<string | null>(null);
  const [dragDeltaY, setDragDeltaY] = useState(0);
  const [dropSlotIndex, setDropSlotIndex] = useState<number | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    uid: string;
    startIndex: number;
    startY: number;
    lastY: number;
    startScrollTop: number;
    dropIndex: number;
  } | null>(null);

  // Voice typing state (90s max per recording, editable capture box before sending to note)
  const MAX_VOICE_SECONDS = 90;
  const [voiceBoxOpen, setVoiceBoxOpen] = useState(false);
  const [voiceDraft, setVoiceDraft] = useState('');
  const [voiceRawBeforeEnhance, setVoiceRawBeforeEnhance] = useState<string | null>(null);
  const [isEnhancingVoice, setIsEnhancingVoice] = useState(false);
  const [voiceSecondsLeft, setVoiceSecondsLeft] = useState(MAX_VOICE_SECONDS);
  const [speechState, setSpeechState] = useState<SpeechState>('idle');
  const [speechPartial, setSpeechPartial] = useState('');
  const [speechNotice, setSpeechNotice] = useState('');
  const voiceTimerRef = useRef<number | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const voiceTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const voiceBaseDraftRef = useRef<string>('');
  const voiceCommitSeqRef = useRef<number>(0);
  const voiceGenRef = useRef<number>(0);
  const voiceStartingRef = useRef<boolean>(false);
  const voiceCancelPendingRef = useRef<boolean>(false);
  const stopVoiceRef = useRef<((limitNotice?: string) => Promise<void>) | null>(null);

  const showSpeechNotice = (msg: string, durationMs = 3800) => {
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
      noticeTimerRef.current = null;
    }
    setSpeechNotice(msg);
    if (msg && durationMs > 0) {
      noticeTimerRef.current = window.setTimeout(() => {
        setSpeechNotice('');
        noticeTimerRef.current = null;
      }, durationMs);
    }
  };

  const clearVoiceTimer = () => {
    if (voiceTimerRef.current !== null) {
      window.clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      voiceGenRef.current += 1;
      voiceStartingRef.current = false;
      voiceCancelPendingRef.current = true;
      clearVoiceTimer();
      if (noticeTimerRef.current !== null) {
        window.clearTimeout(noticeTimerRef.current);
        noticeTimerRef.current = null;
      }
      if (autoLinkTimerRef.current !== null) {
        window.clearTimeout(autoLinkTimerRef.current);
        autoLinkTimerRef.current = null;
      }
      void voiceSessionRef.current?.stop();
      voiceSessionRef.current = null;
    };
  }, []);

  // Countdown timer: ticks purely every second while actively listening
  useEffect(() => {
    if (speechState !== 'listening') {
      clearVoiceTimer();
      return;
    }
    clearVoiceTimer();
    voiceTimerRef.current = window.setInterval(() => {
      setVoiceSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearVoiceTimer();
  }, [speechState]);

  // Trigger clean stop outside setState updater when 90s limit hits 0:00
  useEffect(() => {
    if (speechState === 'listening' && voiceSecondsLeft <= 0) {
      void stopVoiceRef.current?.('90-second limit reached. Review or tap ↑ to insert.');
    }
  }, [voiceSecondsLeft, speechState]);

  // Keep textarea scrolled to bottom as live speech streams in
  useEffect(() => {
    if (voiceBoxOpen && speechState === 'listening' && voiceTextareaRef.current) {
      voiceTextareaRef.current.scrollTop = voiceTextareaRef.current.scrollHeight;
    }
  }, [voiceDraft, speechPartial, voiceBoxOpen, speechState]);

  const formatVoiceCountdown = (sec: number) => {
    const s = Math.max(0, Math.floor(sec));
    const mins = Math.floor(s / 60);
    const rem = s % 60;
    return `${mins}:${rem.toString().padStart(2, '0')}`;
  };

  const buildDictatedFragmentHTML = (text: string): string | null => {
    const lines = text
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    const hasBulletsOrBreaks = lines.length > 1 || /^[-•*]\s+/.test(text);
    if (!hasBulletsOrBreaks) return null;

    const chunks: string[] = [];
    let listItems: string[] = [];
    const flushList = () => {
      if (listItems.length > 0) {
        chunks.push(`<ul>${listItems.map((li) => `<li>${escapeHTML(li)}</li>`).join('')}</ul>`);
        listItems = [];
      }
    };

    for (const line of lines) {
      const bulletMatch = line.match(/^[-•*]\s+(.+)$/);
      if (bulletMatch) {
        listItems.push(bulletMatch[1].trim());
      } else {
        flushList();
        chunks.push(`<p>${escapeHTML(line)}</p>`);
      }
    }
    flushList();
    chunks.push('<p><br></p>');
    return chunks.join('');
  };

  const insertDictatedText = (spoken: string) => {
    const clean = spoken.trim();
    if (!clean) return false;
    const el = editorRef.current;
    if (!el) return false;

    el.focus();
    const sel = window.getSelection();
    const structuredHtml = buildDictatedFragmentHTML(clean);
    let inserted = false;
    const savedOrPersistedRange =
      savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)
        ? savedRangeRef.current.cloneRange()
        : resolveRangeFromDescriptor(el, savedCaretByNote.get(note.id));

    if (structuredHtml) {
      const temp = document.createElement('div');
      temp.innerHTML = sanitizeNoteHTML(structuredHtml);
      const frag = document.createDocumentFragment();
      let lastNode: Node | null = null;
      while (temp.firstChild) {
        lastNode = frag.appendChild(temp.firstChild);
      }

      try {
        if (savedOrPersistedRange && sel) {
          const range = savedOrPersistedRange.cloneRange();
          range.collapse(false);
          range.insertNode(frag);
          inserted = true;
        }
      } catch {
        inserted = false;
      }

      if (!inserted) {
        el.appendChild(frag);
      }

      if (lastNode && sel) {
        const after = document.createRange();
        after.setStartAfter(lastNode);
        after.collapse(true);
        sel.removeAllRanges();
        sel.addRange(after);
        savedRangeRef.current = after.cloneRange();
      }
    } else {
      try {
        if (savedOrPersistedRange && sel) {
          const range = savedOrPersistedRange.cloneRange();
          range.collapse(false);
          const precedingText = el.innerText.trim().length > 0 ? ' ' : '';
          const textNode = document.createTextNode(`${precedingText}${clean} `);
          range.insertNode(textNode);
          range.setStartAfter(textNode);
          range.collapse(true);
          sel.removeAllRanges();
          sel.addRange(range);
          savedRangeRef.current = range.cloneRange();
          inserted = true;
        }
      } catch {
        inserted = false;
      }

      if (!inserted) {
        const hasExisting = el.innerText.trim().length > 0;
        const textNode = document.createTextNode(`${hasExisting ? ' ' : ''}${clean} `);
        el.appendChild(textNode);
        if (sel) {
          const endRange = document.createRange();
          endRange.setStartAfter(textNode);
          endRange.collapse(true);
          sel.removeAllRanges();
          sel.addRange(endRange);
          savedRangeRef.current = endRange.cloneRange();
        }
      }
    }

    if (autoDetectRefs) {
      autoLinkScriptureInElement(el, note.defaultVersion);
    }
    saveSelection();
    emitEditorContent('discrete');
    return true;
  };

  const collectVoiceContext = () => {
    const contextSet = new Set<string>();
    for (const a of note.anchors || []) {
      if (a.textSnapshot?.trim()) contextSet.add(a.textSnapshot.trim());
    }
    editorRef.current?.querySelectorAll('.sp-scripture-text').forEach((el) => {
      const txt = el.textContent?.trim();
      if (txt) contextSet.add(txt);
    });
    const noteBodySnippet = (editorRef.current?.innerText || '').trim().slice(0, 1200);
    if (noteBodySnippet) contextSet.add(noteBodySnippet);

    const contextTexts = Array.from(contextSet);
    const contextTerms = buildAsrContextTerms({
      noteTitle: note.title,
      noteSeries: note.series,
      noteSpeaker: note.speaker,
      anchors: note.anchors,
      contextTexts,
    });
    return { contextTexts, contextTerms };
  };

  const startVoiceCapture = async (resetTimer: boolean) => {
    if (voiceStartingRef.current) return;
    voiceStartingRef.current = true;
    voiceCancelPendingRef.current = false;
    const myGen = ++voiceGenRef.current;

    const prevSession = voiceSessionRef.current;
    voiceSessionRef.current = null;
    if (prevSession) {
      await prevSession.stop().catch(() => {});
    }

    // Save current caret before mic starts if voice box wasn't already open
    if (!voiceBoxOpen) {
      saveSelection();
    }
    voiceBaseDraftRef.current = voiceDraft.trim();
    setVoiceBoxOpen(true);
    showSpeechNotice('');
    setSpeechPartial('');
    if (resetTimer || voiceSecondsLeft <= 0) {
      setVoiceSecondsLeft(MAX_VOICE_SECONDS);
    }
    setSpeechState('loading');

    try {
      const { contextTerms } = collectVoiceContext();
      const session = await startVoiceTypingSession({
        engine: voiceEngine,
        preferredOfflineModel: offlineSpeechModel,
        language: speechLocale,
        contextTerms,
        onPartial: (text) => {
          if (myGen !== voiceGenRef.current) return;
          setSpeechPartial(text);
        },
        onReplace: (cumulativeText) => {
          if (myGen !== voiceGenRef.current) return;
          const cleaned = normalizeSpokenScriptureRefs(cumulativeText).trim();
          if (!cleaned) return;
          voiceCommitSeqRef.current += 1;
          setVoiceRawBeforeEnhance(null);
          const base = voiceBaseDraftRef.current.trim();
          const sep = base.includes('\n') || cleaned.includes('\n') ? '\n' : ' ';
          setVoiceDraft(base ? `${base}${sep}${cleaned}` : cleaned);
          setSpeechPartial('');
        },
        onFinal: (text) => {
          if (myGen !== voiceGenRef.current) return;
          const cleaned = normalizeSpokenScriptureRefs(text).trim();
          if (!cleaned) return;
          voiceCommitSeqRef.current += 1;
          setVoiceRawBeforeEnhance(null);
          setVoiceDraft((prev) => (prev.trim() ? `${prev.trim()} ${cleaned}` : cleaned));
          setSpeechPartial('');
        },
        onStateChange: (st) => {
          if (myGen !== voiceGenRef.current) return;
          setSpeechState(st);
        },
        onError: (msg) => {
          if (myGen !== voiceGenRef.current) return;
          showSpeechNotice(msg, 3800);
        },
      });

      if (voiceCancelPendingRef.current || myGen !== voiceGenRef.current) {
        await session.stop().catch(() => {});
        if (myGen === voiceGenRef.current) {
          setSpeechState('idle');
        }
        return;
      }

      voiceSessionRef.current = session;
    } catch (err: any) {
      if (myGen === voiceGenRef.current) {
        setSpeechState('idle');
        showSpeechNotice(err?.message || 'Could not start voice recording.', 3800);
      }
    } finally {
      if (myGen === voiceGenRef.current) {
        voiceStartingRef.current = false;
      }
    }
  };

  const handleStopVoice = async (limitNotice?: string) => {
    voiceCancelPendingRef.current = true;
    clearVoiceTimer();
    const commitSeqBeforeStop = voiceCommitSeqRef.current;
    const pendingPartial = speechPartial.trim();
    const activeSession = voiceSessionRef.current;
    voiceSessionRef.current = null;
    if (activeSession) {
      await activeSession.stop().catch(() => {});
    } else {
      setSpeechState('idle');
    }
    voiceStartingRef.current = false;
    // Safety net: preserve pending partial text ONLY if stopping didn't flush a final/corrected transcript
    if (pendingPartial && voiceCommitSeqRef.current === commitSeqBeforeStop) {
      setVoiceRawBeforeEnhance(null);
      setVoiceDraft((prev) => {
        const cleanPrev = prev.trim();
        if (cleanPrev.endsWith(pendingPartial)) return cleanPrev;
        return cleanPrev ? `${cleanPrev} ${pendingPartial}` : pendingPartial;
      });
      setSpeechPartial('');
    }
    if (limitNotice) {
      showSpeechNotice(limitNotice, 4000);
    }
  };
  stopVoiceRef.current = handleStopVoice;

  const handleToggleVoice = async () => {
    if (voiceStartingRef.current || speechState === 'listening' || speechState === 'loading') {
      await handleStopVoice();
      return;
    }
    if (speechState === 'processing') return;
    await startVoiceCapture(!voiceBoxOpen || voiceSecondsLeft <= 0);
  };

  const handleEnhanceVoiceDraft = async () => {
    if (isEnhancingVoice) return;
    if (voiceStartingRef.current || speechState === 'listening' || speechState === 'loading') {
      await handleStopVoice();
    }
    const rawCombined = [voiceDraft.trim(), speechPartial.trim()].filter(Boolean).join(' ').trim();
    if (!rawCombined) return;

    setIsEnhancingVoice(true);
    showSpeechNotice('Cleaning Bible names, punctuation & flow…', 0);
    try {
      const { contextTexts, contextTerms } = collectVoiceContext();
      const noteContext = (editorRef.current?.innerText || '').trim().slice(0, 1400);

      const res = await enhanceVoiceDraft(rawCombined, {
        organizeAsPoints: true,
        contextTexts,
        contextTerms,
        noteContext,
      });
      setVoiceRawBeforeEnhance((prev) => prev ?? rawCombined);
      setVoiceDraft(res.text);
      setSpeechPartial('');
      if (res.usedContextRecovery) {
        showSpeechNotice('Matched note Scripture & polished clarity. Review or tap ↑ to insert.', 5200);
      } else if (res.needsReview) {
        showSpeechNotice(
          voiceEngine === 'offline'
            ? 'Tidied punctuation · Audio sounded unclear in places — review text or try Gemini Live.'
            : 'Tidied punctuation · Some words sounded unclear — review before inserting.',
          5200
        );
      } else {
        const engineTag = res.modeUsed === 'ai' ? 'Voice AI' : 'Smart format';
        const pointInfo = res.bulletCount > 0 ? ` · ${res.bulletCount} points` : '';
        showSpeechNotice(`${engineTag} applied${pointInfo}. Review or tap ↑ to insert.`, 5200);
      }
    } catch {
      showSpeechNotice('Could not format voice draft.', 3000);
    } finally {
      setIsEnhancingVoice(false);
    }
  };

  const handleRevertEnhance = () => {
    if (voiceRawBeforeEnhance === null) return;
    setVoiceDraft(voiceRawBeforeEnhance);
    setVoiceRawBeforeEnhance(null);
    showSpeechNotice('Restored original voice text.', 2400);
  };

  const handleSendVoiceToNote = async () => {
    if (voiceStartingRef.current || speechState === 'listening' || speechState === 'loading') {
      await handleStopVoice();
    }
    const combined = [voiceDraft.trim(), speechPartial.trim()].filter(Boolean).join(' ').trim();
    if (!combined) {
      showSpeechNotice('Nothing to insert yet — speak or type first.', 2500);
      return;
    }
    const ok = insertDictatedText(combined);
    if (ok) {
      clearVoiceTimer();
      voiceBaseDraftRef.current = '';
      setVoiceDraft('');
      setVoiceRawBeforeEnhance(null);
      setSpeechPartial('');
      showSpeechNotice('');
      setVoiceSecondsLeft(MAX_VOICE_SECONDS);
      setVoiceBoxOpen(false);
    }
  };

  const handleCloseVoiceBox = async () => {
    voiceCancelPendingRef.current = true;
    voiceGenRef.current += 1;
    voiceStartingRef.current = false;
    clearVoiceTimer();
    if (voiceSessionRef.current) {
      const s = voiceSessionRef.current;
      voiceSessionRef.current = null;
      await s.stop().catch(() => {});
    }
    voiceBaseDraftRef.current = '';
    setSpeechState('idle');
    setSpeechPartial('');
    setVoiceDraft('');
    setVoiceRawBeforeEnhance(null);
    showSpeechNotice('');
    setVoiceSecondsLeft(MAX_VOICE_SECONDS);
    setVoiceBoxOpen(false);
  };

  // Hyperlink modal state (External URL | Another Note | Section Heading)
  const [showLinkModal, setShowLinkModal] = useState(false);
  const [linkTab, setLinkTab] = useState<'url' | 'note' | 'section'>('url');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkText, setLinkText] = useState('');
  const [linkNoteQuery, setLinkNoteQuery] = useState('');
  const [sectionHeadings, setSectionHeadings] = useState<{ id: string; text: string; level: string }[]>([]);

  useEffect(() => {
    const onBack = (e: Event) => {
      if (showLinkModal) {
        e.preventDefault();
        setShowLinkModal(false);
      } else if (deleteBlockTarget) {
        e.preventDefault();
        setDeleteBlockTarget(null);
      } else if (reorderModalOpen) {
        e.preventDefault();
        dragStateRef.current = null;
        setDraggingUid(null);
        setDragDeltaY(0);
        setDropSlotIndex(null);
        setReorderModalOpen(false);
      } else if (showDeleteConfirm) {
        e.preventDefault();
        setShowDeleteConfirm(false);
      } else if (cardMenu) {
        e.preventDefault();
        setCardMenu(null);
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
  }, [
    showLinkModal,
    deleteBlockTarget,
    reorderModalOpen,
    showDeleteConfirm,
    cardMenu,
    showVersesList,
    showMoreMenu,
  ]);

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
      const desc = getCaretDescriptorIn(el);
      if (desc) {
        savedCaretByNote.set(note.id, desc);
      }
    }
  };

  const handleToolbarTogglePointerDown = () => {
    const el = editorRef.current;
    const isEditingBody = Boolean(el && document.activeElement === el);
    restoreEditorCaretOnToggleRef.current = isEditingBody;
    if (isEditingBody) {
      saveSelection();
    }
  };

  const keepEditorCaretAlive = (shouldScrollCaretIntoView: boolean) => {
    const el = editorRef.current;
    if (!el) return;
    if (document.activeElement !== el) {
      el.focus({ preventScroll: true });
    }
    const sel = window.getSelection();
    const hasLiveInEditor =
      sel &&
      sel.rangeCount > 0 &&
      el.contains(sel.getRangeAt(0).commonAncestorContainer);
    if (!hasLiveInEditor && sel) {
      if (savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)) {
        try {
          sel.removeAllRanges();
          sel.addRange(savedRangeRef.current);
        } catch {
          const desc = savedCaretByNote.get(note.id);
          if (desc) setCaretDescriptorIn(el, desc);
        }
      } else {
        const desc = savedCaretByNote.get(note.id);
        if (desc) setCaretDescriptorIn(el, desc);
      }
    }
    refreshActiveFormats();
    updateActiveInlineRef();

    if (shouldScrollCaretIntoView && canvasScrollRef.current && sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      if (el.contains(range.commonAncestorContainer)) {
        let caretRect = range.getBoundingClientRect();
        if (caretRect.height === 0 && range.getClientRects().length > 0) {
          caretRect = range.getClientRects()[0];
        }
        if (caretRect.bottom > 0) {
          const canvasRect = canvasScrollRef.current.getBoundingClientRect();
          if (caretRect.bottom > canvasRect.bottom - 12) {
            suppressScrollCollapseUntilRef.current = performance.now() + 320;
            canvasScrollRef.current.scrollTop += caretRect.bottom - canvasRect.bottom + 20;
          }
        }
      }
    }
  };

  const handleSetToolbarExpanded = (expanded: boolean) => {
    const el = editorRef.current;
    const shouldRestore =
      restoreEditorCaretOnToggleRef.current || Boolean(el && document.activeElement === el);
    restoreEditorCaretOnToggleRef.current = false;
    if (shouldRestore) {
      saveSelection();
    }
    if (!expanded) {
      setShowHighlights(false);
    }
    setToolbarExpanded(expanded);
    if (shouldRestore) {
      keepEditorCaretAlive(false);
      requestAnimationFrame(() => keepEditorCaretAlive(expanded));
    }
  };

  const syncHistoryButtons = (noteId: string) => {
    const st = noteHistoryStore.get(noteId);
    setCanUndo(Boolean(st && st.past.length > 0));
    setCanRedo(Boolean(st && st.future.length > 0));
  };

  const historyEntriesEqual = (a: NoteHistoryEntry, b: NoteHistoryEntry): boolean => {
    if (
      a.richContent !== b.richContent ||
      a.title !== b.title ||
      a.speaker !== b.speaker ||
      a.series !== b.series
    ) {
      return false;
    }
    if (a.tags.length !== b.tags.length) return false;
    for (let i = 0; i < a.tags.length; i++) {
      if (a.tags[i] !== b.tags[i]) return false;
    }
    if (a.anchors.length !== b.anchors.length) return false;
    for (let i = 0; i < a.anchors.length; i++) {
      if (
        a.anchors[i].id !== b.anchors[i].id ||
        a.anchors[i].reference !== b.anchors[i].reference ||
        a.anchors[i].version !== b.anchors[i].version
      ) {
        return false;
      }
    }
    return true;
  };

  const buildHistorySnapshot = (
    targetNote: SermonNote,
    richHTML: string,
    caretOverride?: SavedCaretDescriptor | null
  ): NoteHistoryEntry => {
    const el = editorRef.current;
    const liveCaret =
      caretOverride !== undefined
        ? caretOverride
        : (el ? getCaretDescriptorIn(el) : null) ?? savedCaretByNote.get(targetNote.id) ?? null;
    return {
      richContent: richHTML,
      title: targetNote.title,
      speaker: targetNote.speaker,
      series: targetNote.series,
      tags: [...(targetNote.tags || [])],
      anchors: [...(targetNote.anchors || [])],
      caret: liveCaret ? { ...liveCaret } : null,
    };
  };

  const commitHistory = (
    nextEntry: NoteHistoryEntry,
    kind: 'typing' | 'discrete' = 'typing'
  ) => {
    if (isRestoringHistoryRef.current) return;
    const effectiveKind: 'typing' | 'discrete' = forceDiscreteNextInputRef.current
      ? 'discrete'
      : kind;
    forceDiscreteNextInputRef.current = false;

    const existing = noteHistoryStore.get(note.id);
    if (!existing) {
      noteHistoryStore.set(note.id, {
        past: [],
        present: nextEntry,
        future: [],
      });
      lastCommitWasTypingRef.current = effectiveKind === 'typing';
      lastTypingPushAtRef.current = Date.now();
      syncHistoryButtons(note.id);
      return;
    }

    if (historyEntriesEqual(existing.present, nextEntry)) {
      existing.present.caret = nextEntry.caret;
      return;
    }

    const now = Date.now();
    const sameFieldGroup =
      (existing.present.richContent !== nextEntry.richContent &&
        existing.present.title === nextEntry.title &&
        existing.present.speaker === nextEntry.speaker &&
        existing.present.series === nextEntry.series) ||
      (existing.present.richContent === nextEntry.richContent &&
        existing.present.title !== nextEntry.title) ||
      (existing.present.richContent === nextEntry.richContent &&
        existing.present.speaker !== nextEntry.speaker) ||
      (existing.present.richContent === nextEntry.richContent &&
        existing.present.series !== nextEntry.series);

    const canCoalesce =
      effectiveKind === 'typing' &&
      lastCommitWasTypingRef.current &&
      sameFieldGroup &&
      now - lastTypingPushAtRef.current < 900 &&
      Math.abs(nextEntry.richContent.length - existing.present.richContent.length) <= 12 &&
      existing.present.anchors.length === nextEntry.anchors.length &&
      existing.present.tags.length === nextEntry.tags.length;

    if (canCoalesce) {
      noteHistoryStore.set(note.id, {
        past: existing.past,
        present: nextEntry,
        future: [],
      });
    } else {
      const nextPast = [...existing.past, { ...existing.present }].slice(-MAX_HISTORY_STEPS);
      noteHistoryStore.set(note.id, {
        past: nextPast,
        present: nextEntry,
        future: [],
      });
    }

    lastCommitWasTypingRef.current = effectiveKind === 'typing';
    lastTypingPushAtRef.current = now;
    syncHistoryButtons(note.id);
  };

  const applyHistorySnapshot = (target: NoteHistoryEntry) => {
    const el = editorRef.current;
    if (!el) return;
    if (autoLinkTimerRef.current !== null) {
      window.clearTimeout(autoLinkTimerRef.current);
      autoLinkTimerRef.current = null;
    }

    isRestoringHistoryRef.current = true;
    lastCommitWasTypingRef.current = false;
    lastTypingPushAtRef.current = 0;
    forceDiscreteNextInputRef.current = false;

    try {
      const currentCleanHTML = extractCleanEditorHTML(el);
      const bodyChanged = currentCleanHTML !== target.richContent;

      if (bodyChanged) {
        el.innerHTML = sanitizeNoteHTML(target.richContent) || '<p><br></p>';
        attachScriptureBlockMenus(el);
        syncInlineScriptureRefs(el, note.defaultVersion, { isBlur: true });
        captureQuoteTextSnapshots(el);
      }

      const restoredCleanHTML = bodyChanged ? extractCleanEditorHTML(el) : currentCleanHTML;
      const plainText = (el.innerText || '').trim();
      lastRichLenRef.current = restoredCleanHTML.length;

      if (bodyChanged || el.contains(document.activeElement) || document.activeElement === el) {
        el.focus();
        if (target.caret) {
          setCaretDescriptorIn(el, target.caret);
          savedCaretByNote.set(note.id, target.caret);
        } else {
          const fallbackRange = document.createRange();
          fallbackRange.selectNodeContents(el);
          fallbackRange.collapse(false);
          const sel = window.getSelection();
          sel?.removeAllRanges();
          sel?.addRange(fallbackRange);
          const desc = getCaretDescriptorIn(el);
          if (desc) savedCaretByNote.set(note.id, desc);
        }
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).startContainer)) {
          savedRangeRef.current = sel.getRangeAt(0).cloneRange();
        } else {
          savedRangeRef.current = null;
        }
      }
      updateActiveInlineRef();
      refreshActiveFormats();

      onUpdateNote({
        ...note,
        title: target.title,
        speaker: target.speaker,
        series: target.series,
        tags: [...target.tags],
        anchors: [...target.anchors],
        richContent: restoredCleanHTML,
        body: plainText,
        updatedAt: new Date().toISOString(),
      });
    } finally {
      window.setTimeout(() => {
        isRestoringHistoryRef.current = false;
      }, 0);
    }
  };

  const handleUndo = () => {
    const st = noteHistoryStore.get(note.id);
    if (!st || st.past.length === 0) return;
    const prev = st.past[st.past.length - 1];
    const nextPast = st.past.slice(0, -1);
    const currentSnapshot: NoteHistoryEntry = {
      ...st.present,
      caret:
        (editorRef.current ? getCaretDescriptorIn(editorRef.current) : null) ??
        st.present.caret ??
        savedCaretByNote.get(note.id) ??
        null,
    };
    const nextState: NoteHistoryState = {
      past: nextPast,
      present: prev,
      future: [currentSnapshot, ...st.future].slice(0, MAX_HISTORY_STEPS),
    };
    noteHistoryStore.set(note.id, nextState);
    applyHistorySnapshot(prev);
    syncHistoryButtons(note.id);
  };

  const handleRedo = () => {
    const st = noteHistoryStore.get(note.id);
    if (!st || st.future.length === 0) return;
    const [nextEntry, ...restFuture] = st.future;
    const currentSnapshot: NoteHistoryEntry = {
      ...st.present,
      caret:
        (editorRef.current ? getCaretDescriptorIn(editorRef.current) : null) ??
        st.present.caret ??
        savedCaretByNote.get(note.id) ??
        null,
    };
    const nextState: NoteHistoryState = {
      past: [...st.past, currentSnapshot].slice(-MAX_HISTORY_STEPS),
      present: nextEntry,
      future: restFuture,
    };
    noteHistoryStore.set(note.id, nextState);
    applyHistorySnapshot(nextEntry);
    syncHistoryButtons(note.id);
  };

  const refreshActiveFormats = (rangeOverride?: Range | null) => {
    const el = editorRef.current;
    if (!el) return;
    let range: Range | null = rangeOverride ?? null;
    if (!range) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        range = sel.getRangeAt(0);
      } else if (savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)) {
        range = savedRangeRef.current;
      }
    }
    const next = detectActiveEditorFormats(el, range);
    setActiveFormats((prev) => {
      if (
        prev.bold === next.bold &&
        prev.italic === next.italic &&
        prev.underline === next.underline &&
        prev.strike === next.strike &&
        prev.heading === next.heading &&
        prev.link === next.link &&
        prev.ul === next.ul &&
        prev.ol === next.ol &&
        prev.blockquote === next.blockquote &&
        prev.highlights.length === next.highlights.length &&
        prev.highlights.every((c, i) => c === next.highlights[i])
      ) {
        return prev;
      }
      return next;
    });
  };

  const updateActiveInlineRef = () => {
    const el = editorRef.current;
    if (!el) return;
    el.querySelectorAll('.sp-inline-ref[data-sp-active-ref]').forEach((node) => {
      node.removeAttribute('data-sp-active-ref');
    });
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed || !el.contains(sel.anchorNode)) {
      setActiveInlineRef(null);
      return;
    }
    const anchorEl =
      sel.anchorNode?.nodeType === Node.ELEMENT_NODE
        ? (sel.anchorNode as HTMLElement)
        : sel.anchorNode?.parentElement;
    const inlineSpan = anchorEl?.closest('.sp-inline-ref') as HTMLElement | null;
    if (!inlineSpan || inlineSpan.closest('.sp-scripture-block')) {
      setActiveInlineRef(null);
      return;
    }
    const bookId = Number(inlineSpan.getAttribute('data-book-id'));
    const chapter = Number(inlineSpan.getAttribute('data-chapter'));
    const versesStr = inlineSpan.getAttribute('data-verses') || '1';
    const version = inlineSpan.getAttribute('data-version') || note.defaultVersion;
    const verses = versesStr
      .split(',')
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !isNaN(n));
    if (!bookId || !chapter || verses.length === 0) {
      setActiveInlineRef(null);
      return;
    }
    inlineSpan.setAttribute('data-sp-active-ref', 'true');
    const rect = inlineSpan.getBoundingClientRect();
    const hostRect = containerRef.current?.getBoundingClientRect();
    const localTop = hostRect ? rect.top - hostRect.top : rect.top;
    const localBottom = hostRect ? rect.bottom - hostRect.top : rect.bottom;
    const localLeft = hostRect ? rect.left - hostRect.left : rect.left;
    const maxWidth = hostRect ? hostRect.width : window.innerWidth;
    const top = localTop < 96 ? localBottom + 8 : localTop - 40;
    const left = Math.max(12, Math.min(maxWidth - 236, localLeft));
    const refLabel =
      (inlineSpan.getAttribute('data-ref') || inlineSpan.textContent || '')
        .replace(/\s*\([^)]+\)\s*$/, '')
        .trim() || 'Scripture';
    setActiveInlineRef({ refLabel, bookId, chapter, verses, version, top, left });
  };

  // Continuously persist caret position across taps, arrow keys, Android IME & pane toggles
  useEffect(() => {
    const onSelectionChange = () => {
      if (isRestoringHistoryRef.current) return;
      const el = editorRef.current;
      const sel = window.getSelection();
      if (!el || !sel || sel.rangeCount === 0) return;
      const range = sel.getRangeAt(0);
      if (!el.contains(range.commonAncestorContainer)) return;
      savedRangeRef.current = range.cloneRange();
      const desc = getCaretDescriptorIn(el);
      if (desc) {
        savedCaretByNote.set(note.id, desc);
        const st = noteHistoryStore.get(note.id);
        if (st) {
          st.present.caret = desc;
        }
      }
      updateActiveInlineRef();
      refreshActiveFormats(range);
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  }, [note.id]);

  const handleCanvasScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const st = e.currentTarget.scrollTop;
    if (performance.now() < suppressScrollCollapseUntilRef.current) {
      lastScrollTopRef.current = st;
      return;
    }
    const delta = st - lastScrollTopRef.current;
    if (delta > 18 && toolbarExpanded) {
      setShowHighlights(false);
      setToolbarExpanded(false);
    }
    if (Math.abs(delta) > 4) {
      setActiveInlineRef(null);
    }
    lastScrollTopRef.current = st;
  };

  // Sync editor DOM when opening a different note OR when an external update occurs
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;

    const incomingHTML = seedRichContent(note);
    const isNewNote = lastNoteIdRef.current !== note.id;
    const currentCleanHTML = extractCleanEditorHTML(el);
    const isExternalAppend =
      !isNewNote &&
      !pendingInsert &&
      !isRestoringHistoryRef.current &&
      note.richContent !== undefined &&
      note.richContent.length !== lastRichLenRef.current &&
      currentCleanHTML !== incomingHTML &&
      document.activeElement !== el;

    if (isNewNote || isExternalAppend) {
      el.innerHTML = incomingHTML;
      attachScriptureBlockMenus(el);
      syncInlineScriptureRefs(el, note.defaultVersion, { isBlur: true });
      if (autoDetectRefs) {
        autoLinkScriptureInElement(el, note.defaultVersion);
      }
      captureQuoteTextSnapshots(el);
      const seededCleanHTML = extractCleanEditorHTML(el);
      lastNoteIdRef.current = note.id;
      lastRichLenRef.current = (note.richContent ?? seededCleanHTML).length;

      if (isNewNote) {
        const persistedDesc = savedCaretByNote.get(note.id);
        savedRangeRef.current = persistedDesc ? resolveRangeFromDescriptor(el, persistedDesc) : null;
        setActiveInlineRef(null);
        setActiveFormats(EMPTY_ACTIVE_FORMATS);
        lastCommitWasTypingRef.current = false;
        lastTypingPushAtRef.current = 0;
        forceDiscreteNextInputRef.current = false;

        if (!noteHistoryStore.has(note.id)) {
          // If first mount already carries a pendingInsert, strip its new anchor from initial baseline so Undo removes it
          let baselineAnchors = [...(note.anchors || [])];
          if (pendingInsert) {
            const matchAnchorId = pendingInsert.html.match(/data-anchor-id="([^"]+)"/)?.[1];
            if (matchAnchorId) {
              baselineAnchors = baselineAnchors.filter((a) => a.id !== matchAnchorId);
            }
          }
          noteHistoryStore.set(note.id, {
            past: [],
            present: buildHistorySnapshot(
              { ...note, anchors: baselineAnchors },
              seededCleanHTML,
              persistedDesc ?? null
            ),
            future: [],
          });
        }
        syncHistoryButtons(note.id);
      }
    } else {
      attachScriptureBlockMenus(el);
      if (!noteHistoryStore.has(note.id)) {
        noteHistoryStore.set(note.id, {
          past: [],
          present: buildHistorySnapshot(note, currentCleanHTML),
          future: [],
        });
      }
      syncHistoryButtons(note.id);
    }
  }, [note.id, note.richContent, pendingInsert]);

  // Cursor-aware inline Annotate & cursor-aware block Quote insertion
  useEffect(() => {
    if (!pendingInsert || consumedInsertIdRef.current === pendingInsert.id) return;
    const el = editorRef.current;
    if (!el) return;
    consumedInsertIdRef.current = pendingInsert.id;

    if (autoLinkTimerRef.current !== null) {
      window.clearTimeout(autoLinkTimerRef.current);
      autoLinkTimerRef.current = null;
    }

    const sel = window.getSelection();

    // Resolve saved caret from live range, current selection, or persisted cross-remount caret descriptor
    let range: Range | null = null;
    if (savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)) {
      range = savedRangeRef.current.cloneRange();
    } else if (sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).startContainer)) {
      range = sel.getRangeAt(0).cloneRange();
    } else {
      range = resolveRangeFromDescriptor(el, savedCaretByNote.get(note.id));
    }

    if (!range) {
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

    el.focus();

    if (pendingInsert.mode === 'annotate') {
      const startEl =
        range.startContainer.nodeType === Node.ELEMENT_NODE
          ? (range.startContainer as HTMLElement)
          : range.startContainer.parentElement;

      // Never nest an annotated reference inside a quoted scripture card or inside an existing inline ref
      const enclosingQuote = startEl?.closest('.sp-scripture-block') as HTMLElement | null;
      if (enclosingQuote && enclosingQuote.parentNode) {
        const nextEl = enclosingQuote.nextElementSibling as HTMLElement | null;
        if (nextEl && nextEl.tagName === 'P') {
          range.selectNodeContents(nextEl);
          range.collapse(false);
        } else {
          range.setStartAfter(enclosingQuote);
          range.collapse(true);
        }
      } else {
        const enclosingRef = startEl?.closest('.sp-inline-ref') as HTMLElement | null;
        if (enclosingRef && enclosingRef.parentNode) {
          range.setStartAfter(enclosingRef);
          range.collapse(true);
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
        const scrollTarget =
          lastNode.nodeType === Node.ELEMENT_NODE
            ? (lastNode as HTMLElement)
            : lastNode.parentElement;
        scrollTarget?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      }
    } else {
      // Insert quoted scripture card at the exact cursor position (splitting paragraph cleanly if mid-line)
      const focusTarget = insertQuoteBlockAtRange(el, range, pendingInsert.html);
      if (focusTarget) {
        const after = document.createRange();
        const maxOff =
          focusTarget.focusNode.nodeType === Node.TEXT_NODE
            ? focusTarget.focusNode.nodeValue?.length ?? 0
            : focusTarget.focusNode.childNodes.length;
        after.setStart(
          focusTarget.focusNode,
          Math.max(0, Math.min(focusTarget.focusOffset, maxOff))
        );
        after.collapse(true);
        sel?.removeAllRanges();
        sel?.addRange(after);
        savedRangeRef.current = after.cloneRange();
        const focusEl =
          focusTarget.focusNode.nodeType === Node.ELEMENT_NODE
            ? (focusTarget.focusNode as HTMLElement)
            : focusTarget.focusNode.parentElement;
        focusEl?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      }
    }

    attachScriptureBlockMenus(el);
    const insertedCaretDesc = getCaretDescriptorIn(el);
    syncInlineScriptureRefs(el, note.defaultVersion, { isBlur: true });
    if (insertedCaretDesc) {
      setCaretDescriptorIn(el, insertedCaretDesc);
    }
    captureQuoteTextSnapshots(el);
    saveSelection();

    const cleanHTML = extractCleanEditorHTML(el);
    const plainText = (el.innerText || '').trim();
    lastRichLenRef.current = cleanHTML.length;

    const updatedNote: SermonNote = {
      ...note,
      richContent: cleanHTML,
      body: plainText,
      updatedAt: new Date().toISOString(),
    };
    const finalCaret = getCaretDescriptorIn(el) ?? insertedCaretDesc ?? savedCaretByNote.get(note.id) ?? null;
    if (finalCaret) savedCaretByNote.set(note.id, finalCaret);
    commitHistory(buildHistorySnapshot(updatedNote, cleanHTML, finalCaret), 'discrete');
    onUpdateNote(updatedNote);
    updateActiveInlineRef();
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
    const updatedNote: SermonNote = {
      ...note,
      [key]: value,
      updatedAt: new Date().toISOString(),
    };
    const el = editorRef.current;
    const currentHTML = el ? extractCleanEditorHTML(el) : seedRichContent(note);
    const kind: 'typing' | 'discrete' =
      key === 'title' || key === 'speaker' || key === 'series' ? 'typing' : 'discrete';
    commitHistory(buildHistorySnapshot(updatedNote, currentHTML), kind);
    onUpdateNote(updatedNote);
  };

  const emitEditorContent = (historyKind: 'typing' | 'discrete' = 'typing') => {
    const el = editorRef.current;
    if (!el || isRestoringHistoryRef.current) return;
    const cleanHTML = extractCleanEditorHTML(el);
    const plainText = (el.innerText || '').trim();
    lastRichLenRef.current = cleanHTML.length;
    const updatedNote: SermonNote = {
      ...note,
      richContent: cleanHTML,
      body: plainText,
      updatedAt: new Date().toISOString(),
    };
    commitHistory(buildHistorySnapshot(updatedNote, cleanHTML), historyKind);
    onUpdateNote(updatedNote);
  };

  const isSelectionInsideQuote = (): boolean => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return false;
    const range = sel.getRangeAt(0);
    const startEl =
      range.startContainer.nodeType === Node.ELEMENT_NODE
        ? (range.startContainer as HTMLElement)
        : range.startContainer.parentElement;
    const endEl =
      range.endContainer.nodeType === Node.ELEMENT_NODE
        ? (range.endContainer as HTMLElement)
        : range.endContainer.parentElement;
    return Boolean(
      startEl?.closest('.sp-scripture-block') ||
      endEl?.closest('.sp-scripture-block')
    );
  };

  const captureQuoteTextSnapshots = (root: HTMLElement) => {
    const next = new Map<string, string>();
    root.querySelectorAll('.sp-scripture-block').forEach((block, idx) => {
      const id = block.getAttribute('data-anchor-id') || `q-${idx}`;
      const textEl = block.querySelector('.sp-scripture-text') || block;
      next.set(id, (textEl.textContent || '').trim());
    });
    quoteTextSnapshotRef.current = next;
  };

  const readQuotedBlocks = (): QuotedBlockEntry[] => {
    const el = editorRef.current;
    if (!el) return [];
    const blocks = Array.from(el.querySelectorAll('.sp-scripture-block')) as HTMLElement[];
    return blocks.map((block, idx) => {
      const anchorId = block.getAttribute('data-anchor-id') || '';
      const matchedAnchor = anchorId ? note.anchors.find((a) => a.id === anchorId) : undefined;
      const labelText = (block.querySelector('.sp-scripture-label')?.textContent || '').trim();
      const [parsedRef, parsedVer] = labelText.split('·').map((s) => s.trim());
      const reference =
        block.getAttribute('data-ref') ||
        parsedRef ||
        matchedAnchor?.reference ||
        `Scripture ${idx + 1}`;
      const version =
        block.getAttribute('data-version') ||
        parsedVer ||
        matchedAnchor?.version ||
        note.defaultVersion;
      const quoteText = (block.querySelector('.sp-scripture-text')?.textContent || '')
        .replace(/^[\s“"]+|[\s”"]+$/g, '')
        .trim();
      return {
        uid: anchorId ? `${anchorId}__${idx}` : `quote__${idx}`,
        blockIndex: idx,
        anchorId,
        reference,
        version,
        quoteText: quoteText || matchedAnchor?.textSnapshot || '',
        color: matchedAnchor?.color || 'yellow',
      };
    });
  };

  const openReorderForBlock = (initialIndex: number) => {
    setCardMenu(null);
    const items = readQuotedBlocks();
    if (items.length < 2) return;
    const clampedIdx = Math.max(0, Math.min(items.length - 1, initialIndex));
    setReorderItems(items);
    setSelectedReorderUid(items[clampedIdx]?.uid || items[0].uid);
    setReorderStatusMsg('');
    setReorderModalOpen(true);
  };

  const confirmDeleteQuotedBlock = () => {
    const target = deleteBlockTarget;
    const el = editorRef.current;
    setDeleteBlockTarget(null);
    if (!target || !el) return;

    const blocks = Array.from(el.querySelectorAll('.sp-scripture-block'));
    const blockEl = blocks[target.blockIndex] as HTMLElement | undefined;
    if (blockEl) {
      // Remove the blank spacer <p><br></p> directly trailing a quoted card if other nodes remain
      const next = blockEl.nextElementSibling as HTMLElement | null;
      blockEl.remove();
      if (
        next &&
        next.tagName === 'P' &&
        next.innerHTML.replace(/<br\s*\/?>/gi, '').replace(/&nbsp;|\u00a0/gi, '').trim() === '' &&
        el.children.length > 1
      ) {
        next.remove();
      }
      if (!el.innerHTML.trim()) {
        el.innerHTML = '<p><br></p>';
      }
    }

    attachScriptureBlockMenus(el);
    captureQuoteTextSnapshots(el);
    const cleanHTML = extractCleanEditorHTML(el);
    const plainText = (el.innerText || '').trim();
    lastRichLenRef.current = cleanHTML.length;

    let nextAnchors = note.anchors;
    if (target.anchorId) {
      const stillReferenced = Boolean(
        el.querySelector(`[data-anchor-id="${CSS.escape(target.anchorId)}"]`)
      );
      if (!stillReferenced) {
        nextAnchors = note.anchors.filter((a) => a.id !== target.anchorId);
      }
    }

    const updatedNote: SermonNote = {
      ...note,
      richContent: cleanHTML,
      body: plainText,
      anchors: nextAnchors,
      updatedAt: new Date().toISOString(),
    };
    commitHistory(buildHistorySnapshot(updatedNote, cleanHTML), 'discrete');
    onUpdateNote(updatedNote);
  };

  const applyScriptureOrder = (nextEntries: QuotedBlockEntry[]) => {
    const el = editorRef.current;
    if (!el) return;
    const domBlocks = Array.from(el.querySelectorAll('.sp-scripture-block')) as HTMLElement[];
    if (domBlocks.length < 2 || domBlocks.length !== nextEntries.length) return;

    // Preserve each card's prose slot in the rich editor using comment placeholders
    const slots = domBlocks.map((b) => {
      const ph = document.createComment('sp-slot');
      b.parentNode?.insertBefore(ph, b);
      return ph;
    });

    const reorderedDomBlocks: HTMLElement[] = [];
    const updatedEntries = nextEntries.map((entry, newIdx) => {
      const domNode = domBlocks[entry.blockIndex];
      reorderedDomBlocks.push(domNode);
      return { ...entry, blockIndex: newIdx };
    });

    slots.forEach((ph, slotIdx) => {
      const nodeToPlace = reorderedDomBlocks[slotIdx];
      if (nodeToPlace && ph.parentNode) {
        ph.parentNode.replaceChild(nodeToPlace, ph);
      } else {
        ph.remove();
      }
    });

    attachScriptureBlockMenus(el);
    captureQuoteTextSnapshots(el);
    const cleanHTML = extractCleanEditorHTML(el);
    const plainText = (el.innerText || '').trim();
    lastRichLenRef.current = cleanHTML.length;

    // Keep note.anchors order synced with quoted block order (followed by any inline-only anchors)
    const orderedAnchorIds: string[] = [];
    const seenAnchorIds = new Set<string>();
    for (const blk of reorderedDomBlocks) {
      const id = blk.getAttribute('data-anchor-id');
      if (id && !seenAnchorIds.has(id)) {
        seenAnchorIds.add(id);
        orderedAnchorIds.push(id);
      }
    }
    const anchorById = new Map(note.anchors.map((a) => [a.id, a]));
    const reorderedAnchors: ScriptureAnchor[] = [];
    for (const id of orderedAnchorIds) {
      const found = anchorById.get(id);
      if (found) reorderedAnchors.push(found);
    }
    for (const a of note.anchors) {
      if (!seenAnchorIds.has(a.id)) reorderedAnchors.push(a);
    }

    setReorderItems(updatedEntries);
    const updatedNote: SermonNote = {
      ...note,
      richContent: cleanHTML,
      body: plainText,
      anchors: reorderedAnchors,
      updatedAt: new Date().toISOString(),
    };
    commitHistory(buildHistorySnapshot(updatedNote, cleanHTML), 'discrete');
    onUpdateNote(updatedNote);
  };

  const moveScriptureItem = (
    fromIdx: number,
    toIdx: number,
    focusSource?: 'up' | 'down' | 'handle'
  ) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= reorderItems.length ||
      toIdx >= reorderItems.length
    ) {
      return;
    }
    const next = [...reorderItems];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setSelectedReorderUid(moved.uid);
    applyScriptureOrder(next);
    setReorderStatusMsg(`Moved ${moved.reference} to position ${toIdx + 1} of ${next.length}`);

    requestAnimationFrame(() => {
      const listEl = reorderListRef.current;
      if (!listEl) return;
      const card = listEl.querySelector<HTMLElement>(`[data-reorder-uid="${CSS.escape(moved.uid)}"]`);
      card?.scrollIntoView({ block: 'nearest', inline: 'nearest' });

      if (focusSource === 'up') {
        const targetBtn =
          toIdx === 0
            ? listEl.querySelector<HTMLButtonElement>(`[data-reorder-down="${CSS.escape(moved.uid)}"]`)
            : listEl.querySelector<HTMLButtonElement>(`[data-reorder-up="${CSS.escape(moved.uid)}"]`);
        targetBtn?.focus({ preventScroll: true });
      } else if (focusSource === 'down') {
        const targetBtn =
          toIdx === next.length - 1
            ? listEl.querySelector<HTMLButtonElement>(`[data-reorder-up="${CSS.escape(moved.uid)}"]`)
            : listEl.querySelector<HTMLButtonElement>(`[data-reorder-down="${CSS.escape(moved.uid)}"]`);
        targetBtn?.focus({ preventScroll: true });
      }
    });
  };

  const computeDropSlot = (clientY: number): number => {
    const listEl = reorderListRef.current;
    if (!listEl) return 0;
    const cards = Array.from(listEl.querySelectorAll<HTMLElement>('[data-reorder-uid]'));
    const listRect = listEl.getBoundingClientRect();
    const pointerY = clientY - listRect.top + listEl.scrollTop;
    for (let i = 0; i < cards.length; i++) {
      const mid = cards[i].offsetTop + cards[i].offsetHeight / 2;
      if (pointerY < mid) return i;
    }
    return cards.length;
  };

  const startReorderDrag = (
    e: React.PointerEvent<HTMLButtonElement>,
    uid: string,
    index: number
  ) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const listEl = reorderListRef.current;
    if (!listEl) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore on synthetic events
    }
    dragStateRef.current = {
      pointerId: e.pointerId,
      uid,
      startIndex: index,
      startY: e.clientY,
      lastY: e.clientY,
      startScrollTop: listEl.scrollTop,
      dropIndex: index,
    };
    setSelectedReorderUid(uid);
    setDraggingUid(uid);
    setDragDeltaY(0);
    setDropSlotIndex(index);
  };

  const handleReorderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    const listEl = reorderListRef.current;
    if (!drag || !listEl || e.pointerId !== drag.pointerId) return;
    drag.lastY = e.clientY;
    const nextSlot = computeDropSlot(e.clientY);
    drag.dropIndex = nextSlot;
    setDropSlotIndex(nextSlot);
    setDragDeltaY(e.clientY - drag.startY + (listEl.scrollTop - drag.startScrollTop));
  };

  const handleReorderPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || e.pointerId !== drag.pointerId) return;
    dragStateRef.current = null;
    const targetIdx =
      drag.dropIndex > drag.startIndex ? drag.dropIndex - 1 : drag.dropIndex;
    setDraggingUid(null);
    setDragDeltaY(0);
    setDropSlotIndex(null);
    if (targetIdx !== drag.startIndex) {
      moveScriptureItem(drag.startIndex, targetIdx);
    }
  };

  const handleReorderPointerCancel = () => {
    if (!dragStateRef.current) return;
    dragStateRef.current = null;
    setDraggingUid(null);
    setDragDeltaY(0);
    setDropSlotIndex(null);
  };

  // Native <dialog> open/close synchronization & edge auto-scroll during drag
  useEffect(() => {
    const dlg = deleteDialogRef.current;
    if (!dlg) return;
    if (deleteBlockTarget) {
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [deleteBlockTarget]);

  useEffect(() => {
    const dlg = reorderDialogRef.current;
    if (!dlg) return;
    if (reorderModalOpen) {
      if (!dlg.open) {
        dlg.showModal();
        requestAnimationFrame(() => {
          if (!selectedReorderUid || !reorderListRef.current) return;
          const card = reorderListRef.current.querySelector<HTMLElement>(
            `[data-reorder-uid="${CSS.escape(selectedReorderUid)}"]`
          );
          card?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        });
      }
    } else if (dlg.open) {
      dlg.close();
    }
  }, [reorderModalOpen, selectedReorderUid]);

  useEffect(() => {
    if (!cardMenu) return;
    requestAnimationFrame(() => {
      const firstBtn = cardMenuRef.current?.querySelector<HTMLButtonElement>(
        'button[role="menuitem"]:not(:disabled)'
      );
      firstBtn?.focus();
    });
  }, [cardMenu]);

  useEffect(() => {
    if (!draggingUid) return;
    let rafId = 0;
    let lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(48, now - lastTime);
      lastTime = now;
      const drag = dragStateRef.current;
      const listEl = reorderListRef.current;
      if (drag && listEl) {
        const rect = listEl.getBoundingClientRect();
        const edgeZone = Math.min(48, rect.height / 3);
        let speed = 0;
        if (drag.lastY < rect.top + edgeZone) {
          const factor = Math.min(1.8, (rect.top + edgeZone - drag.lastY) / edgeZone);
          speed = -0.35 * factor;
        } else if (drag.lastY > rect.bottom - edgeZone) {
          const factor = Math.min(1.8, (drag.lastY - (rect.bottom - edgeZone)) / edgeZone);
          speed = 0.35 * factor;
        }
        if (speed !== 0) {
          const prevScroll = listEl.scrollTop;
          listEl.scrollTop += speed * dt;
          if (listEl.scrollTop !== prevScroll) {
            const nextSlot = computeDropSlot(drag.lastY);
            drag.dropIndex = nextSlot;
            setDropSlotIndex(nextSlot);
            setDragDeltaY(drag.lastY - drag.startY + (listEl.scrollTop - drag.startScrollTop));
          }
        }
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [draggingUid]);

  const runWithQuoteFormatAllowed = (fn: () => void) => {
    allowQuoteFormatRef.current = true;
    try {
      fn();
    } finally {
      allowQuoteFormatRef.current = false;
    }
  };

  const runCmd = (command: string, value?: string) => {
    if (command === 'undo') {
      handleUndo();
      return;
    }
    if (command === 'redo') {
      handleRedo();
      return;
    }
    const inQuote = isSelectionInsideQuote();
    const isStructural =
      command === 'formatBlock' ||
      command === 'insertUnorderedList' ||
      command === 'insertOrderedList';
    if (inQuote && isStructural) return;
    editorRef.current?.focus();
    runWithQuoteFormatAllowed(() => {
      document.execCommand(command, false, value);
    });
    saveSelection();
    refreshActiveFormats();
    emitEditorContent('discrete');
  };

  const applyHighlight = (color: HighlightColor) => {
    const el = editorRef.current;
    const selection = window.getSelection();
    if (!el || !selection || selection.rangeCount === 0) return;
    if (selection.isCollapsed) {
      const span = findEnclosingHighlightSpan(selection.anchorNode, el);
      if (!span) return;
      el.focus();
      span.style.backgroundColor = HIGHLIGHT_HEX[color];
      saveSelection();
      refreshActiveFormats();
      emitEditorContent('discrete');
      return;
    }
    el.focus();
    runWithQuoteFormatAllowed(() => {
      document.execCommand('hiliteColor', false, HIGHLIGHT_HEX[color]);
    });
    saveSelection();
    refreshActiveFormats();
    emitEditorContent('discrete');
  };

  const clearHighlight = () => {
    const el = editorRef.current;
    const selection = window.getSelection();
    if (!el || !selection || selection.rangeCount === 0) return;
    el.focus();

    if (selection.isCollapsed) {
      const span = findEnclosingHighlightSpan(selection.anchorNode, el);
      if (!span) return;
      const caretDesc = getCaretDescriptorIn(el);
      span.style.backgroundColor = '';
      if (span.getAttribute('style')?.trim() === '') {
        span.removeAttribute('style');
      }
      if (span.tagName === 'SPAN' && span.attributes.length === 0 && span.parentNode) {
        while (span.firstChild) {
          span.parentNode.insertBefore(span.firstChild, span);
        }
        span.remove();
      }
      if (caretDesc) setCaretDescriptorIn(el, caretDesc);
      saveSelection();
      refreshActiveFormats();
      emitEditorContent('discrete');
      return;
    }

    runWithQuoteFormatAllowed(() => {
      document.execCommand('hiliteColor', false, 'transparent');
      document.execCommand('backColor', false, 'transparent');
      // Strip residual transparent spans inside selection if Chromium leaves empty inline wrappers
      const curSel = window.getSelection();
      const range = curSel && curSel.rangeCount > 0 ? curSel.getRangeAt(0) : null;
      if (range) {
        el.querySelectorAll('span[style*="background"]').forEach((node) => {
          const spanEl = node as HTMLElement;
          if (!range.intersectsNode(spanEl)) return;
          if (!matchHighlightColor(spanEl.style.backgroundColor)) {
            spanEl.style.backgroundColor = '';
            if (spanEl.getAttribute('style')?.trim() === '') {
              spanEl.removeAttribute('style');
            }
          }
        });
      }
    });
    saveSelection();
    refreshActiveFormats();
    emitEditorContent('discrete');
  };

  const clearFormatting = () => {
    editorRef.current?.focus();
    runWithQuoteFormatAllowed(() => {
      document.execCommand('removeFormat', false);
      document.execCommand('hiliteColor', false, 'transparent');
    });
    saveSelection();
    refreshActiveFormats();
    emitEditorContent('discrete');
  };

  const toggleHeadingLevel = (level: 'H1' | 'H2' | 'H3') => {
    if (isSelectionInsideQuote()) return;
    editorRef.current?.focus();
    const block = (document.queryCommandValue('formatBlock') || '').toLowerCase();
    if (activeFormats.heading === level || block.includes(level.toLowerCase())) {
      document.execCommand('formatBlock', false, 'P');
    } else {
      document.execCommand('formatBlock', false, level);
    }
    saveSelection();
    refreshActiveFormats();
    emitEditorContent('discrete');
  };

  const toggleBlockquote = () => {
    if (isSelectionInsideQuote()) return;
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    const anchorEl =
      sel && sel.rangeCount > 0
        ? sel.anchorNode?.nodeType === Node.ELEMENT_NODE
          ? (sel.anchorNode as HTMLElement)
          : sel.anchorNode?.parentElement
        : null;
    const existingBq = anchorEl?.closest('blockquote') as HTMLElement | null;
    const isInBq = Boolean(
      existingBq && el.contains(existingBq) && !existingBq.closest('.sp-scripture-block')
    );
    runWithQuoteFormatAllowed(() => {
      if (isInBq && existingBq) {
        document.execCommand('formatBlock', false, 'P');
        if (existingBq.isConnected && el.contains(existingBq)) {
          const caretDesc = getCaretDescriptorIn(el);
          const parent = existingBq.parentNode;
          if (parent) {
            const frag = document.createDocumentFragment();
            while (existingBq.firstChild) {
              const child = existingBq.firstChild;
              if (
                child.nodeType === Node.ELEMENT_NODE &&
                ['P', 'DIV'].includes((child as HTMLElement).tagName)
              ) {
                frag.appendChild(child);
              } else {
                const p = document.createElement('p');
                p.appendChild(child);
                frag.appendChild(p);
              }
            }
            parent.replaceChild(frag, existingBq);
            if (caretDesc) setCaretDescriptorIn(el, caretDesc);
          }
        }
      } else {
        document.execCommand('formatBlock', false, 'BLOCKQUOTE');
      }
    });
    saveSelection();
    refreshActiveFormats();
    emitEditorContent('discrete');
  };

  const openLinkModal = () => {
    saveSelection();
    const sel = window.getSelection();
    const selectedText = sel && !sel.isCollapsed ? sel.toString().trim() : '';
    setLinkText(selectedText);
    setLinkUrl('');
    setLinkNoteQuery('');
    setLinkTab('url');

    // Collect H1/H2/H3 headings inside this note for section jumping
    const el = editorRef.current;
    const found: { id: string; text: string; level: string }[] = [];
    if (el) {
      const headingEls = el.querySelectorAll('h1, h2, h3');
      headingEls.forEach((h, idx) => {
        const text = (h.textContent || '').trim();
        if (!text) return;
        let id = h.getAttribute('id') || '';
        if (!id) {
          id = `sec-${idx}-${text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 28) || 'heading'}`;
          h.setAttribute('id', id);
        }
        found.push({ id, text, level: h.tagName });
      });
    }
    setSectionHeadings(found);
    setShowLinkModal(true);
  };

  const insertHyperlinkHTML = (html: string) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    let range: Range;
    if (savedRangeRef.current && el.contains(savedRangeRef.current.startContainer)) {
      range = savedRangeRef.current.cloneRange();
    } else {
      range =
        resolveRangeFromDescriptor(el, savedCaretByNote.get(note.id)) ||
        (() => {
          const r = document.createRange();
          r.selectNodeContents(el);
          r.collapse(false);
          return r;
        })();
    }
    sel?.removeAllRanges();
    sel?.addRange(range);

    const temp = document.createElement('div');
    temp.innerHTML = `${html}&nbsp;`;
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
    saveSelection();
    emitEditorContent('discrete');
    setShowLinkModal(false);
  };

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const eventTarget = e.target as HTMLElement;

    // 0. Quoted scripture card three-dots menu button
    const menuBtn = eventTarget.closest('.sp-scripture-menu-btn') as HTMLElement | null;
    if (menuBtn) {
      e.preventDefault();
      e.stopPropagation();
      const blockEl = menuBtn.closest('.sp-scripture-block') as HTMLElement | null;
      const el = editorRef.current;
      if (!blockEl || !el) return;
      const allBlocks = Array.from(el.querySelectorAll('.sp-scripture-block'));
      const blockIndex = allBlocks.indexOf(blockEl);
      if (blockIndex === -1) return;

      const anchorId = blockEl.getAttribute('data-anchor-id') || '';
      const matchedAnchor = anchorId ? note.anchors.find((a) => a.id === anchorId) : undefined;
      const labelText = (blockEl.querySelector('.sp-scripture-label')?.textContent || '').trim();
      const [parsedRef, parsedVer] = labelText.split('·').map((s) => s.trim());
      const reference =
        blockEl.getAttribute('data-ref') ||
        parsedRef ||
        matchedAnchor?.reference ||
        'Quoted scripture';
      const version =
        blockEl.getAttribute('data-version') ||
        parsedVer ||
        matchedAnchor?.version ||
        note.defaultVersion;
      const quoteText = (blockEl.querySelector('.sp-scripture-text')?.textContent || '')
        .replace(/^[\s“"]+|[\s”"]+$/g, '')
        .trim();

      const rect = menuBtn.getBoundingClientRect();
      const menuWidth = 212;
      const menuHeight = 112;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const x = Math.max(12, Math.min(vw - menuWidth - 12, rect.right - menuWidth));
      const y =
        rect.bottom + menuHeight + 12 <= vh
          ? rect.bottom + 6
          : Math.max(12, rect.top - menuHeight - 6);

      cardMenuBtnRef.current = menuBtn;
      setCardMenu({
        blockIndex,
        anchorId,
        reference,
        version,
        quoteText: quoteText || matchedAnchor?.textSnapshot || '',
        totalBlocks: allBlocks.length,
        x,
        y,
      });
      return;
    }

    // Never jump away when user is selecting text to format/highlight
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;

    // 1. Inline scripture reference: regular tap focuses caret for editing & reveals Open pill;
    //    Ctrl/Cmd+Click (and .sp-scripture-label on quote cards) jump immediately.
    const inlineRef = eventTarget.closest('.sp-inline-ref') as HTMLElement | null;
    if (inlineRef && !inlineRef.closest('.sp-scripture-block')) {
      if (e.ctrlKey || e.metaKey) {
        const bookId = Number(inlineRef.getAttribute('data-book-id'));
        const chapter = Number(inlineRef.getAttribute('data-chapter'));
        const versesStr = inlineRef.getAttribute('data-verses') || '1';
        const version = inlineRef.getAttribute('data-version') || note.defaultVersion;
        const verses = versesStr
          .split(',')
          .map((s) => parseInt(s.trim(), 10))
          .filter((n) => !isNaN(n));
        if (bookId && chapter && verses.length > 0) {
          e.preventDefault();
          onJumpToScripture({ bookId, chapter, verses, version });
        }
      } else {
        window.setTimeout(() => {
          saveSelection();
          updateActiveInlineRef();
        }, 0);
      }
      return;
    }

    const blockLabel = eventTarget.closest('.sp-scripture-label') as HTMLElement | null;
    const scriptureTarget = blockLabel?.closest('[data-book-id]') as HTMLElement | null;

    if (scriptureTarget) {
      const bookId = Number(scriptureTarget.getAttribute('data-book-id'));
      const chapter = Number(scriptureTarget.getAttribute('data-chapter'));
      const versesStr = scriptureTarget.getAttribute('data-verses') || '1';
      const version = scriptureTarget.getAttribute('data-version') || note.defaultVersion;
      const verses = versesStr
        .split(',')
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => !isNaN(n));
      if (bookId && chapter && verses.length > 0) {
        e.preventDefault();
        onJumpToScripture({ bookId, chapter, verses, version });
        return;
      }
    }

    // 2. Internal or external hyperlinks
    const anchor = eventTarget.closest('a') as HTMLAnchorElement | null;
    if (!anchor) return;
    const linkType = anchor.getAttribute('data-link-type');
    const noteId = anchor.getAttribute('data-note-id');
    const sectionId = anchor.getAttribute('data-section-id');

    if (linkType === 'note' || noteId) {
      e.preventDefault();
      if (noteId && onOpenNoteById) onOpenNoteById(noteId);
      return;
    }

    if (linkType === 'section' || sectionId) {
      e.preventDefault();
      const targetId = sectionId || (anchor.getAttribute('href') || '').replace(/^#section:/, '');
      const el = editorRef.current?.querySelector(`#${CSS.escape(targetId)}`) as HTMLElement | null;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.add('verse-flash');
        window.setTimeout(() => el.classList.remove('verse-flash'), 1500);
      }
      return;
    }

    const href = anchor.getAttribute('href') || '';
    if (/^https?:\/\//i.test(href)) {
      e.preventDefault();
      window.open(href, '_blank', 'noopener,noreferrer');
    }
  };

  const reconcileInlineRefsAtSelection = (options?: {
    forceAutoLink?: boolean;
    isBlur?: boolean;
  }): boolean => {
    const el = editorRef.current;
    if (!el || isComposingRef.current) return false;

    const sel = window.getSelection();
    const hasSel = Boolean(
      sel && sel.rangeCount > 0 && el.contains(sel.getRangeAt(0).startContainer)
    );
    const range = hasSel && sel ? sel.getRangeAt(0) : null;
    const activeBlock = options?.isBlur
      ? el
      : getBlockContainer(range?.startContainer || null, el);
    const savedOffset = range && range.collapsed ? getCaretCharOffsetIn(activeBlock) : null;

    if (autoLinkTimerRef.current !== null) {
      window.clearTimeout(autoLinkTimerRef.current);
      autoLinkTimerRef.current = null;
    }

    const synced = syncInlineScriptureRefs(activeBlock, note.defaultVersion, {
      isBlur: options?.isBlur,
    });
    if (synced) {
      activeBlock.normalize();
    }

    let linked = false;
    if (autoDetectRefs) {
      const textBefore =
        range && range.startContainer.nodeType === Node.TEXT_NODE
          ? (range.startContainer.nodeValue || '').slice(0, range.startOffset)
          : '';
      const endsWithDelimiter = /[\s\u00A0.;)]$/.test(textBefore);
      const waitingForNextVerse =
        /,\s*$/.test(textBefore) ||
        /[-–—]\s*$/.test(textBefore) ||
        /\d+:\d+[^:]*,\s*[123][\s\u00A0]+$/.test(textBefore);

      if (
        options?.forceAutoLink ||
        options?.isBlur ||
        (endsWithDelimiter && !waitingForNextVerse && /\d+:\d+/.test(textBefore))
      ) {
        linked = autoLinkScriptureInElement(activeBlock, note.defaultVersion);
      } else if (
        range &&
        range.collapsed &&
        !waitingForNextVerse &&
        /\d+:\d+/.test(activeBlock.textContent || '')
      ) {
        const capturedBlock = activeBlock;
        autoLinkTimerRef.current = window.setTimeout(() => {
          autoLinkTimerRef.current = null;
          const curEl = editorRef.current;
          if (!curEl || isComposingRef.current || document.activeElement !== curEl) return;
          if (!curEl.contains(capturedBlock) && capturedBlock !== curEl) return;
          const curSel = window.getSelection();
          const curRange =
            curSel && curSel.rangeCount > 0 && curEl.contains(curSel.getRangeAt(0).startContainer)
              ? curSel.getRangeAt(0)
              : null;
          const curOffset =
            curRange && curRange.collapsed ? getCaretCharOffsetIn(capturedBlock) : null;
          const didLink = autoLinkScriptureInElement(capturedBlock, note.defaultVersion);
          if (didLink) {
            if (curOffset !== null) {
              setCaretCharOffsetIn(capturedBlock, curOffset);
            }
            updateActiveInlineRef();
            saveSelection();
            emitEditorContent();
          }
        }, 160);
      }
    }

    if ((synced || linked) && savedOffset !== null) {
      setCaretCharOffsetIn(activeBlock, savedOffset);
    }
    return synced || linked;
  };

  const versionsUsed = useMemo(() => {
    const set = new Set<string>(note.anchors.map((a) => a.version));
    if (set.size === 0) set.add(note.defaultVersion);
    return Array.from(set);
  }, [note.anchors, note.defaultVersion]);

  return (
    <div
      ref={containerRef}
      onKeyDown={(e) => {
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        const target = e.target as HTMLElement | null;
        // Let the voice draft textarea keep its own native text undo
        if (target instanceof HTMLTextAreaElement) return;
        const k = e.key.toLowerCase();
        if (k === 'z' && !e.shiftKey) {
          e.preventDefault();
          handleUndo();
        } else if (k === 'y' || (k === 'z' && e.shiftKey)) {
          e.preventDefault();
          handleRedo();
        }
      }}
      className="relative flex flex-col h-full bg-background overflow-hidden"
    >
      {/* Slim Minimal Top Bar */}
      <header className="shrink-0 px-3 sm:px-5 h-13 py-2 border-b border-border/60 bg-background/90 backdrop-blur-md flex items-center justify-between gap-2 z-20">
        <div className="flex items-center gap-2 min-w-0">
          <CircleBackButton
            onClick={onBack}
            ariaLabel="Back to notes"
            title="Back to library"
            size="sm"
          />
          <span className="text-[11px] text-muted-foreground truncate">
            Saved {formatRelativeDate(note.updatedAt)}
          </span>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            disabled={!canUndo}
            onMouseDown={(e) => {
              e.preventDefault();
            }}
            onClick={handleUndo}
            className={cn(
              'p-1.5 sm:p-2 rounded-full transition-colors',
              canUndo
                ? 'hover:bg-surface-low text-foreground active:scale-95'
                : 'text-muted-foreground/35 cursor-not-allowed'
            )}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onMouseDown={(e) => {
              e.preventDefault();
            }}
            onClick={handleRedo}
            className={cn(
              'p-1.5 sm:p-2 rounded-full transition-colors',
              canRedo
                ? 'hover:bg-surface-low text-foreground active:scale-95'
                : 'text-muted-foreground/35 cursor-not-allowed'
            )}
            title="Redo (Ctrl+Y)"
            aria-label="Redo"
          >
            <Redo2 className="w-4 h-4" />
          </button>

          <button
            type="button"
            onMouseDown={() => {
              saveSelection();
            }}
            onClick={() => {
              saveSelection();
              onToggleBible();
            }}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-bold transition-colors ml-0.5',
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
        ref={canvasScrollRef}
        onScroll={handleCanvasScroll}
        className="flex-1 overflow-y-auto px-5 sm:px-10 pt-7 pb-24"
      >
        <div
          className="max-w-2xl mx-auto space-y-5"
          style={{ ['--sp-ui-scale' as any]: '1' }}
        >
          {/* Page Title & Clean Inline Metadata */}
          <div className="space-y-2.5">
            <input
              type="text"
              value={note.title}
              onChange={(e) => updateField('title', e.target.value)}
              placeholder="Note title…"
              style={{ fontSize: `${Math.round(28 + (fontSize - 16) * 0.65)}px` }}
              className={cn(
                'w-full bg-transparent font-extrabold tracking-tight leading-tight outline-none placeholder:text-muted-foreground/35',
                noteFont === 'serif'
                  ? 'font-serif'
                  : noteFont === 'mono'
                    ? 'font-mono'
                    : noteFont === 'script'
                      ? 'font-script'
                      : 'font-sans'
              )}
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
            onMouseDown={(e) => {
              const target = e.target as HTMLElement | null;
              if (target?.closest('.sp-scripture-menu-btn')) {
                e.preventDefault();
              }
            }}
            onBeforeInput={(e) => {
              if (allowQuoteFormatRef.current) return;
              if (isSelectionInsideQuote()) {
                e.preventDefault();
              }
            }}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && !e.altKey) {
                const k = e.key.toLowerCase();
                if (k === 'z' && !e.shiftKey) {
                  e.preventDefault();
                  e.stopPropagation();
                  handleUndo();
                  return;
                }
                if (k === 'y' || (k === 'z' && e.shiftKey)) {
                  e.preventDefault();
                  e.stopPropagation();
                  handleRedo();
                  return;
                }
              }
              if (e.key === 'Enter' && !e.shiftKey) {
                forceDiscreteNextInputRef.current = true;
              }
              if (!isSelectionInsideQuote()) return;
              const navKeys = [
                'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
                'Home', 'End', 'PageUp', 'PageDown', 'Shift', 'Control', 'Alt', 'Meta', 'Escape',
              ];
              if (navKeys.includes(e.key)) return;
              if ((e.ctrlKey || e.metaKey) && ['c', 'a', 'C', 'A'].includes(e.key)) return;
              // Block all typing, backspace, delete, enter, tab, cut, paste inside quoted scripture
              e.preventDefault();
            }}
            onCut={(e) => {
              if (isSelectionInsideQuote()) {
                e.preventDefault();
                return;
              }
              forceDiscreteNextInputRef.current = true;
            }}
            onDrop={(e) => {
              const target = e.target as HTMLElement | null;
              if (target?.closest('.sp-scripture-block') || isSelectionInsideQuote()) {
                e.preventDefault();
              }
            }}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={() => {
              isComposingRef.current = false;
              const el = editorRef.current;
              if (el) {
                reconcileInlineRefsAtSelection();
                updateActiveInlineRef();
                saveSelection();
                refreshActiveFormats();
                emitEditorContent();
              }
            }}
            onInput={() => {
              const el = editorRef.current;
              // Android Gboard safety net: verify quoted scripture text was not mutated
              if (el && !allowQuoteFormatRef.current && quoteTextSnapshotRef.current.size > 0) {
                let mutated = false;
                el.querySelectorAll('.sp-scripture-block').forEach((block, idx) => {
                  const id = block.getAttribute('data-anchor-id') || `q-${idx}`;
                  const expected = quoteTextSnapshotRef.current.get(id);
                  const textEl = block.querySelector('.sp-scripture-text') || block;
                  if (expected !== undefined && (textEl.textContent || '').trim() !== expected) {
                    textEl.textContent = expected;
                    mutated = true;
                  }
                });
                attachScriptureBlockMenus(el);
                if (mutated) {
                  emitEditorContent();
                  return;
                }
              } else if (el) {
                attachScriptureBlockMenus(el);
              }
              if (el && !isComposingRef.current) {
                reconcileInlineRefsAtSelection();
                updateActiveInlineRef();
              }
              saveSelection();
              refreshActiveFormats();
              emitEditorContent();
            }}
            onPaste={(e) => {
              if (isSelectionInsideQuote()) {
                e.preventDefault();
                return;
              }
              forceDiscreteNextInputRef.current = true;
              if (!autoDetectRefs) return;
              const text = e.clipboardData?.getData('text/plain');
              if (!text || !/\d+:\d+/.test(text)) return;
              e.preventDefault();
              document.execCommand('insertText', false, text);
              reconcileInlineRefsAtSelection({ forceAutoLink: true });
              updateActiveInlineRef();
              saveSelection();
              refreshActiveFormats();
              emitEditorContent('discrete');
            }}
            onKeyUp={() => {
              saveSelection();
              updateActiveInlineRef();
              refreshActiveFormats();
            }}
            onMouseUp={() => {
              saveSelection();
              updateActiveInlineRef();
              refreshActiveFormats();
            }}
            onTouchEnd={() => {
              saveSelection();
              window.setTimeout(() => {
                updateActiveInlineRef();
                refreshActiveFormats();
              }, 0);
            }}
            onBlur={() => {
              if (editorRef.current) {
                if (reconcileInlineRefsAtSelection({ isBlur: true })) {
                  emitEditorContent();
                }
              }
              saveSelection();
              setActiveInlineRef(null);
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

      {/* Contextual Open Pill when cursor is inside an editable inline Bible reference */}
      {activeInlineRef && !isSelectionInsideQuote() && (
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onJumpToScripture({
              bookId: activeInlineRef.bookId,
              chapter: activeInlineRef.chapter,
              verses: activeInlineRef.verses,
              version: activeInlineRef.version,
            });
            setActiveInlineRef(null);
          }}
          style={{ top: activeInlineRef.top, left: activeInlineRef.left }}
          className="absolute z-30 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-card/95 backdrop-blur-md border border-border/80 shadow-lg text-xs font-bold text-foreground hover:bg-surface-mid active:scale-95 transition-all"
          title={`Open ${activeInlineRef.refLabel} (${activeInlineRef.version}) in Bible`}
          aria-label={`Open ${activeInlineRef.refLabel} in Bible`}
        >
          <BibleIcon className="w-3.5 h-3.5 text-primary shrink-0" />
          <span className="truncate max-w-[165px]">{activeInlineRef.refLabel}</span>
          <span className="text-[10px] font-semibold text-muted-foreground">
            {activeInlineRef.version}
          </span>
          <ExternalLink className="w-3 h-3 text-muted-foreground shrink-0" />
        </button>
      )}

      {/* Sleek Rounded-Top Rich Text Bottom Action Sheet with Smooth In/Out Animation */}
      <div className="shrink-0 z-30 relative">
        {(voiceBoxOpen || speechState !== 'idle' || speechPartial || speechNotice) && (
          <div className="px-3.5 pb-2.5">
            <div className="mx-auto max-w-xl rounded-2xl bg-card border border-border/70 shadow-lg overflow-hidden">
              {/* Header: Live status + MM:SS countdown + engine tag + close */}
              <div className="px-3.5 pt-2.5 pb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  {speechState === 'listening' ? (
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-pulse shrink-0" />
                  ) : speechState === 'loading' || speechState === 'processing' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-primary" />
                  ) : (
                    <Mic className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="text-[11px] font-bold tracking-tight truncate">
                    {speechState === 'loading'
                      ? voiceEngine === 'gemini'
                        ? 'Connecting Gemini Live…'
                        : `Loading ${offlineSpeechModel === 'whisper-base' ? 'Whisper Base' : 'Speech AI'}…`
                      : speechState === 'processing'
                      ? 'Finishing transcription…'
                      : speechState === 'listening'
                      ? 'Recording'
                      : voiceSecondsLeft === 0
                      ? 'Time limit reached'
                      : 'Voice Draft'}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md bg-surface-low text-[10px] font-bold text-muted-foreground uppercase shrink-0">
                    {voiceEngine === 'gemini'
                      ? 'Gemini Live'
                      : voiceEngine === 'offline'
                        ? offlineSpeechModel === 'whisper-base'
                          ? 'Whisper'
                          : 'Offline'
                        : 'Native'}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={cn(
                      'text-[11px] font-extrabold tabular-nums px-2 py-0.5 rounded-full',
                      voiceSecondsLeft <= 10
                        ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300'
                        : voiceSecondsLeft <= 25
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : 'bg-surface-low text-foreground/80'
                    )}
                  >
                    {formatVoiceCountdown(voiceSecondsLeft)} left
                  </span>
                  <button
                    type="button"
                    onClick={handleCloseVoiceBox}
                    className="w-6 h-6 rounded-full bg-surface-low hover:bg-surface-mid flex items-center justify-center text-muted-foreground hover:text-foreground transition-colors"
                    title="Discard voice draft"
                    aria-label="Discard voice draft"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Smooth Countdown Progress Bar (1:30 -> 0:00) */}
              <div className="w-full h-1 bg-surface-low overflow-hidden">
                <div
                  className={cn(
                    'h-full transition-all duration-1000 linear',
                    voiceSecondsLeft <= 10
                      ? 'bg-rose-500'
                      : voiceSecondsLeft <= 25
                      ? 'bg-amber-500'
                      : 'bg-primary'
                  )}
                  style={{ width: `${Math.max(0, Math.min(100, (voiceSecondsLeft / MAX_VOICE_SECONDS) * 100))}%` }}
                />
              </div>

              {/* Editable Voice Draft Box */}
              <div className="px-3.5 pt-2.5 pb-2">
                <textarea
                  ref={voiceTextareaRef}
                  rows={voiceDraft.includes('\n') ? 5 : 3}
                  value={
                    speechPartial
                      ? voiceDraft.trim()
                        ? `${voiceDraft.trim()} ${speechPartial}`
                        : speechPartial
                      : voiceDraft
                  }
                  onChange={(e) => {
                    setSpeechPartial('');
                    setVoiceRawBeforeEnhance(null);
                    setVoiceDraft(e.target.value);
                  }}
                  placeholder={
                    speechState === 'listening'
                      ? 'Speak now — your words appear here and can be edited…'
                      : 'Tap Record to speak, tap Enhance to punctuate & organize, or edit before inserting…'
                  }
                  className="w-full resize-none rounded-xl bg-surface-low/70 border border-border/50 px-3 py-2 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground/70 outline-none focus:border-primary/60"
                />
                {speechNotice && (
                  <p role="status" aria-live="polite" className="mt-1.5 text-[11px] font-medium text-muted-foreground">
                    {speechNotice}
                  </p>
                )}
              </div>

              {/* Controls: Stop / Record More + Enhance + Revert + ArrowUp Insert Button */}
              <div className="px-3.5 pb-2.5 flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {speechState === 'listening' || speechState === 'loading' ? (
                    <button
                      type="button"
                      onClick={() => void handleStopVoice()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold transition-colors active:scale-95"
                      title="Stop recording and keep text to edit"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Stop</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void startVoiceCapture(voiceSecondsLeft <= 0)}
                      disabled={speechState === 'processing' || isEnhancingVoice}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-foreground text-xs font-bold transition-colors active:scale-95 disabled:opacity-50"
                      title={voiceSecondsLeft <= 0 ? 'Start a new 1:30 recording' : 'Continue recording'}
                    >
                      <Mic className="w-3.5 h-3.5" />
                      <span>{voiceSecondsLeft <= 0 ? 'Record again' : voiceDraft ? 'Continue' : 'Record'}</span>
                    </button>
                  )}

                  {(voiceDraft.trim() || speechPartial.trim()) && (
                    <button
                      type="button"
                      onClick={handleEnhanceVoiceDraft}
                      disabled={isEnhancingVoice || speechState === 'loading' || speechState === 'processing'}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-primary/15 hover:bg-primary/25 text-foreground border border-primary/35 text-xs font-bold transition-colors active:scale-95 disabled:opacity-50"
                      title="Clean punctuation, Bible citations, and organize into points"
                    >
                      {isEnhancingVoice ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                      ) : (
                        <Sparkles className="w-3.5 h-3.5 text-primary" />
                      )}
                      <span>{isEnhancingVoice ? 'Polishing…' : 'Enhance'}</span>
                    </button>
                  )}

                  {voiceRawBeforeEnhance !== null && !isEnhancingVoice && (
                    <button
                      type="button"
                      onClick={handleRevertEnhance}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-muted-foreground hover:text-foreground text-[11px] font-bold transition-colors"
                      title="Restore original raw voice text"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Original</span>
                    </button>
                  )}
                </div>

                {/* ArrowUp Send/Insert into Main Note */}
                <button
                  type="button"
                  onClick={handleSendVoiceToNote}
                  disabled={isEnhancingVoice || (!voiceDraft.trim() && !speechPartial.trim())}
                  className={cn(
                    'w-9 h-9 rounded-full flex items-center justify-center transition-all active:scale-90 shrink-0',
                    !isEnhancingVoice && (voiceDraft.trim() || speechPartial.trim())
                      ? 'btn-honey shadow-sm'
                      : 'bg-surface-low text-muted-foreground/50 cursor-not-allowed'
                  )}
                  title="Insert text into note"
                  aria-label="Insert voice text into note"
                >
                  <ArrowUp className="w-4 h-4 stroke-[2.5]" />
                </button>
              </div>
            </div>
          </div>
        )}

        {!toolbarExpanded ? (
          <div className="w-full py-2 px-4 bg-card/95 backdrop-blur-md border-t border-border/50 flex items-center justify-between gap-2">
            <button
              type="button"
              onPointerDown={handleToolbarTogglePointerDown}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSetToolbarExpanded(true)}
              className="flex-1 py-1 flex items-center justify-center gap-1.5 text-[11px] font-semibold text-muted-foreground hover:text-foreground transition-colors"
              title="Show rich text formatting"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              <span>Tap for formatting</span>
            </button>
            <button
              type="button"
              onClick={handleToggleVoice}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors shrink-0',
                speechState === 'listening'
                  ? 'bg-rose-500 text-white animate-pulse'
                  : speechState === 'loading' || speechState === 'processing'
                  ? 'bg-primary/20 text-foreground'
                  : 'bg-surface-low hover:bg-surface-mid text-foreground'
              )}
              title={speechState === 'listening' ? 'Stop voice typing' : 'Start voice typing'}
              aria-label={speechState === 'listening' ? 'Stop voice typing' : 'Start voice typing'}
            >
              {speechState === 'loading' || speechState === 'processing' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : speechState === 'listening' ? (
                <MicOff className="w-3.5 h-3.5" />
              ) : (
                <Mic className="w-3.5 h-3.5" />
              )}
              <span>{speechState === 'listening' ? 'Stop' : 'Voice'}</span>
            </button>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                saveSelection();
              }}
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
              type="button"
              onPointerDown={handleToolbarTogglePointerDown}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSetToolbarExpanded(false)}
              className="w-full pt-2.5 pb-1 flex flex-col items-center gap-2 focus:outline-none"
              title="Minimize formatting sheet"
            >
              <span className="w-9 h-1 rounded-full bg-foreground/80" />
              <span className="text-[11px] font-semibold text-muted-foreground tracking-wide">
                Format
              </span>
            </button>

            {/* Single horizontally scrollable row: Highlight capsule + icon/label tiles */}
            <div
              role="toolbar"
              aria-label="Note formatting tools"
              className="flex items-stretch gap-2 px-3.5 pt-1 pb-2 overflow-x-auto hide-scrollbar"
            >
              {/* Highlight Color Capsule (clear X circle + color circles + expand cluster) */}
              <div
                role="group"
                aria-label="Highlight colors"
                className="shrink-0 flex items-center gap-2 px-3 py-2 rounded-2xl bg-surface-low"
              >
                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    clearHighlight();
                  }}
                  className={cn(
                    'w-8 h-8 rounded-full shrink-0 border bg-card hover:bg-surface-mid flex items-center justify-center transition-transform active:scale-90',
                    activeFormats.highlights.length > 0
                      ? 'border-foreground/55 text-foreground'
                      : 'border-foreground/25 text-foreground/65'
                  )}
                  title="Clear highlight"
                  aria-label="Clear highlight"
                >
                  <X className="w-3.5 h-3.5 stroke-[2.2]" aria-hidden="true" />
                </button>
                {(
                  showHighlights ||
                  activeFormats.highlights.some(
                    (c) => c === 'orange' || c === 'pink' || c === 'purple'
                  )
                    ? (['yellow', 'green', 'blue', 'orange', 'pink', 'purple'] as HighlightColor[])
                    : (['yellow', 'green', 'blue'] as HighlightColor[])
                ).map((c) => {
                  const isActiveHighlight = activeFormats.highlights.includes(c);
                  return (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={isActiveHighlight}
                      aria-label={
                        isActiveHighlight
                          ? `Remove ${HIGHLIGHT_COLORS[c].label} highlight`
                          : `Highlight ${HIGHLIGHT_COLORS[c].label}`
                      }
                      onMouseDown={(e) => {
                        e.preventDefault();
                        if (isActiveHighlight) {
                          clearHighlight();
                        } else {
                          applyHighlight(c);
                        }
                      }}
                      className={cn(
                        'w-8 h-8 rounded-full shrink-0 transition-transform active:scale-90 hover:scale-105 flex items-center justify-center',
                        HIGHLIGHT_COLORS[c].dot,
                        isActiveHighlight &&
                          'ring-2 ring-offset-2 ring-offset-surface-low ring-foreground scale-105'
                      )}
                      title={
                        isActiveHighlight
                          ? `Remove ${HIGHLIGHT_COLORS[c].label} highlight`
                          : `Highlight ${HIGHLIGHT_COLORS[c].label}`
                      }
                    >
                      {isActiveHighlight && (
                        <Check
                          className="w-3.5 h-3.5 text-foreground/90 stroke-[2.6]"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
                {!(
                  showHighlights ||
                  activeFormats.highlights.some(
                    (c) => c === 'orange' || c === 'pink' || c === 'purple'
                  )
                ) && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setShowHighlights(true);
                    }}
                    className="flex items-center -space-x-2 pl-1 pr-0.5 py-1 hover:opacity-80 transition-opacity shrink-0"
                    title="More highlight colors"
                    aria-label="More highlight colors"
                  >
                    <span className="w-4 h-4 rounded-full bg-[#e68a5c] ring-1 ring-surface-low" />
                    <span className="w-4 h-4 rounded-full bg-[#e26d9f] ring-1 ring-surface-low" />
                    <span className="w-4 h-4 rounded-full bg-[#8d6ee8] ring-1 ring-surface-low" />
                  </button>
                )}
              </div>

              {/* Voice Typing Tile */}
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleToggleVoice()}
                className={cn(
                  'shrink-0 min-w-[60px] px-2.5 py-2 rounded-2xl flex flex-col items-center justify-center gap-1 transition-colors active:scale-95',
                  speechState === 'listening'
                    ? 'bg-rose-500 text-white'
                    : speechState === 'loading' || speechState === 'processing'
                    ? 'bg-primary/20 text-foreground'
                    : 'bg-surface-low hover:bg-surface-mid'
                )}
                title={
                  voiceEngine === 'gemini'
                    ? 'Voice typing (Gemini Live AI)'
                    : voiceEngine === 'offline'
                      ? `Voice typing (Offline ${offlineSpeechModel === 'whisper-base' ? 'Whisper Base' : 'Speech'})`
                      : 'Voice typing (Native)'
                }
                aria-label="Toggle voice typing"
              >
                {speechState === 'loading' || speechState === 'processing' ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : speechState === 'listening' ? (
                  <MicOff className="w-4 h-4" />
                ) : (
                  <Mic className="w-4 h-4" />
                )}
                <span className="text-[10px] font-semibold">
                  {speechState === 'listening' ? 'Stop' : 'Voice'}
                </span>
              </button>

              {/* Bible Quick-Toggle Tile (opens/closes resizable Bible below on portrait or side-by-side on landscape) */}
              <button
                type="button"
                aria-pressed={isBibleOpen}
                onMouseDown={(e) => {
                  e.preventDefault();
                  saveSelection();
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
              <div role="group" aria-label="Text formatting" className="contents">
                {(
                  [
                    { label: 'Bold', icon: Bold, onClick: () => runCmd('bold'), isToggle: true, active: activeFormats.bold },
                    { label: 'Italic', icon: Italic, onClick: () => runCmd('italic'), isToggle: true, active: activeFormats.italic },
                    { label: 'Under', icon: Underline, onClick: () => runCmd('underline'), isToggle: true, active: activeFormats.underline },
                    { label: 'Strike', icon: Strikethrough, onClick: () => runCmd('strikeThrough'), isToggle: true, active: activeFormats.strike },
                    { label: 'H1', icon: Heading1, onClick: () => toggleHeadingLevel('H1'), isToggle: true, active: activeFormats.heading === 'H1' },
                    { label: 'H2', icon: Heading2, onClick: () => toggleHeadingLevel('H2'), isToggle: true, active: activeFormats.heading === 'H2' },
                    { label: 'H3', icon: Heading3, onClick: () => toggleHeadingLevel('H3'), isToggle: true, active: activeFormats.heading === 'H3' },
                    {
                      label: 'Link',
                      icon: Link2,
                      onClick: () => (activeFormats.link ? runCmd('unlink') : openLinkModal()),
                      isToggle: true,
                      active: activeFormats.link,
                      title: activeFormats.link ? 'Remove link' : 'Link',
                    },
                    { label: 'Bullets', icon: List, onClick: () => runCmd('insertUnorderedList'), isToggle: true, active: activeFormats.ul },
                    { label: 'Numbers', icon: ListOrdered, onClick: () => runCmd('insertOrderedList'), isToggle: true, active: activeFormats.ol },
                    { label: 'Quote', icon: Quote, onClick: toggleBlockquote, isToggle: true, active: activeFormats.blockquote },
                    { label: 'Clear', icon: Eraser, onClick: clearFormatting, isToggle: false, active: false },
                    { label: 'Undo', icon: Undo2, onClick: handleUndo, disabled: !canUndo, isToggle: false, active: false },
                    { label: 'Redo', icon: Redo2, onClick: handleRedo, disabled: !canRedo, isToggle: false, active: false },
                  ] as {
                    label: string;
                    icon: React.ElementType;
                    onClick: () => void;
                    disabled?: boolean;
                    isToggle: boolean;
                    active: boolean;
                    title?: string;
                  }[]
                ).map((item) => {
                  const Icon = item.icon;
                  const isActive = item.isToggle && item.active;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      disabled={item.disabled}
                      aria-pressed={item.isToggle ? item.active : undefined}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        if (!item.disabled) item.onClick();
                      }}
                      className={cn(
                        'shrink-0 min-w-[60px] px-2.5 py-2 rounded-2xl flex flex-col items-center justify-center gap-1 transition-colors',
                        item.disabled
                          ? 'bg-surface-low/60 text-muted-foreground/40 cursor-not-allowed'
                          : isActive
                            ? 'bg-secondary text-secondary-foreground ring-2 ring-primary/50 shadow-sm active:scale-95'
                            : 'bg-surface-low hover:bg-surface-mid active:scale-95'
                      )}
                      title={item.title ?? item.label}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      <span className="text-[10px] font-semibold">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onPointerDown={handleToolbarTogglePointerDown}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleSetToolbarExpanded(false)}
              className="w-full pb-2.5 pt-0.5 flex items-center justify-center gap-1 text-[10px] font-semibold text-muted-foreground/80 hover:text-foreground transition-colors"
            >
              <ChevronDown className="w-3 h-3" />
              <span>Hide formatting</span>
            </button>
          </div>
        )}
      </div>

      {/* List Verses Sheet (Portal to viewport to prevent transform clipping) */}
      {showVersesList &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/35 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowVersesList(false)}
          >
            <div
              className="w-full sm:max-w-md max-h-[75vh] rounded-t-[28px] sm:rounded-[28px] bg-card border border-border/70 shadow-2xl flex flex-col overflow-hidden sheet-enter"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold tracking-tight">
                    Verses in This Note
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    {note.anchors.length} linked {note.anchors.length === 1 ? 'passage' : 'passages'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {readQuotedBlocks().length >= 2 && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowVersesList(false);
                        openReorderForBlock(0);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold text-foreground transition-colors"
                    >
                      <ArrowUpDown className="w-3 h-3" />
                      <span>Reorder</span>
                    </button>
                  )}
                  <button
                    onClick={() => setShowVersesList(false)}
                    className="p-2 rounded-full hover:bg-surface-low text-muted-foreground"
                    aria-label="Close verses list"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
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
          </div>,
          document.body
        )}

      {/* Quoted Scripture Card 3-Dots Action Menu (Portal) */}
      {cardMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[110]"
              onClick={() => setCardMenu(null)}
            />
            <div
              ref={cardMenuRef}
              role="menu"
              aria-label={`Actions for ${cardMenu.reference}`}
              style={{ left: `${cardMenu.x}px`, top: `${cardMenu.y}px` }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  setCardMenu(null);
                  cardMenuBtnRef.current?.focus();
                  return;
                }
                const items = Array.from(
                  e.currentTarget.querySelectorAll<HTMLButtonElement>(
                    'button[role="menuitem"]:not(:disabled)'
                  )
                );
                if (items.length === 0) return;
                const cur = items.indexOf(document.activeElement as HTMLButtonElement);
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  items[(cur + 1) % items.length]?.focus();
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  items[(cur - 1 + items.length) % items.length]?.focus();
                } else if (e.key === 'Home') {
                  e.preventDefault();
                  items[0]?.focus();
                } else if (e.key === 'End') {
                  e.preventDefault();
                  items[items.length - 1]?.focus();
                }
              }}
              className="fixed z-[120] w-[212px] rounded-2xl bg-card border border-border/80 shadow-[0_14px_34px_rgba(40,35,31,0.18)] p-1.5 space-y-0.5 sheet-enter"
            >
              <div className="px-2.5 py-1 border-b border-border/40 mb-0.5">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground truncate">
                  {cardMenu.reference} · {cardMenu.version}
                </p>
              </div>
              <button
                type="button"
                role="menuitem"
                disabled={cardMenu.totalBlocks < 2}
                onClick={() => openReorderForBlock(cardMenu.blockIndex)}
                className="w-full px-2.5 py-2 rounded-xl hover:bg-surface-low focus-visible:bg-surface-low focus-visible:outline-none flex items-center justify-between gap-2 text-left text-xs font-semibold text-foreground transition-colors disabled:opacity-45 disabled:pointer-events-none"
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <ArrowUpDown className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
                  <span>Reposition</span>
                </span>
                <span className="text-[10px] text-muted-foreground shrink-0">
                  {cardMenu.totalBlocks < 2 ? 'Need 2+' : 'Move'}
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  const target = cardMenu;
                  setCardMenu(null);
                  setDeleteBlockTarget({
                    blockIndex: target.blockIndex,
                    anchorId: target.anchorId,
                    reference: target.reference,
                    version: target.version,
                    quoteText: target.quoteText,
                  });
                }}
                className="w-full px-2.5 py-2 rounded-xl hover:bg-destructive/10 focus-visible:bg-destructive/10 focus-visible:outline-none flex items-center gap-2 text-left text-xs font-semibold text-destructive transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Delete</span>
              </button>
            </div>
          </>,
          document.body
        )}

      {/* Delete Quoted Scripture Confirmation Dialog (Native top-layer modal) */}
      <dialog
        ref={deleteDialogRef}
        className="sp-dialog w-full max-w-sm"
        aria-labelledby="delete-quote-title"
        onClose={() => {
          setDeleteBlockTarget(null);
        }}
        onPointerDown={(e) => {
          const dlg = deleteDialogRef.current;
          if (!dlg) return;
          const rect = dlg.getBoundingClientRect();
          deleteBackdropPressRef.current =
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom;
        }}
        onPointerUp={(e) => {
          const dlg = deleteDialogRef.current;
          if (!dlg || !deleteBackdropPressRef.current) return;
          deleteBackdropPressRef.current = false;
          const rect = dlg.getBoundingClientRect();
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          ) {
            setDeleteBlockTarget(null);
          }
        }}
      >
        {deleteBlockTarget && (
          <div className="w-full rounded-[28px] bg-card text-card-foreground border border-border/70 shadow-2xl p-6 space-y-4 sheet-enter">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1 min-w-0">
                <h1 id="delete-quote-title" className="text-base font-extrabold tracking-tight">
                  Remove quoted scripture?
                </h1>
                <p className="text-xs font-semibold text-foreground/85">
                  {deleteBlockTarget.reference} · {deleteBlockTarget.version}
                </p>
                {deleteBlockTarget.quoteText && (
                  <p className="text-xs font-serif italic text-muted-foreground leading-relaxed line-clamp-3">
                    &ldquo;{deleteBlockTarget.quoteText}&rdquo;
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 pt-1">
              <button
                type="button"
                autoFocus
                onClick={() => setDeleteBlockTarget(null)}
                className="flex-1 py-2.5 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-bold transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmDeleteQuotedBlock}
                className="flex-1 py-2.5 rounded-full bg-destructive text-destructive-foreground hover:opacity-90 text-xs font-bold transition-opacity"
              >
                Delete
              </button>
            </div>
          </div>
        )}
      </dialog>

      {/* Reorder Quoted Scriptures Dialog (Drag Handle + Up/Down controls) */}
      <dialog
        ref={reorderDialogRef}
        className="sp-dialog w-full max-w-md"
        aria-labelledby="reorder-quotes-title"
        onClose={() => {
          dragStateRef.current = null;
          setDraggingUid(null);
          setDropSlotIndex(null);
          setReorderModalOpen(false);
        }}
        onPointerDown={(e) => {
          const dlg = reorderDialogRef.current;
          if (!dlg) return;
          const rect = dlg.getBoundingClientRect();
          reorderBackdropPressRef.current =
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom;
        }}
        onPointerUp={(e) => {
          const dlg = reorderDialogRef.current;
          if (!dlg || !reorderBackdropPressRef.current) return;
          reorderBackdropPressRef.current = false;
          const rect = dlg.getBoundingClientRect();
          if (
            e.clientX < rect.left ||
            e.clientX > rect.right ||
            e.clientY < rect.top ||
            e.clientY > rect.bottom
          ) {
            setReorderModalOpen(false);
          }
        }}
      >
        {reorderModalOpen && (
          <div className="w-full max-h-[82dvh] rounded-[28px] bg-card text-card-foreground border border-border/70 shadow-2xl flex flex-col overflow-hidden sheet-enter">
            <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h1 id="reorder-quotes-title" className="text-sm font-extrabold tracking-tight">
                  Reorder Quoted Scriptures
                </h1>
                <p className="text-[11px] text-muted-foreground">
                  Drag handles or tap arrows to change passage order
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReorderModalOpen(false)}
                className="px-3.5 py-1.5 rounded-full btn-honey text-xs font-extrabold shrink-0"
              >
                Done
              </button>
            </div>

            <div aria-live="polite" className="sr-only">
              {reorderStatusMsg}
            </div>

            <div
              ref={reorderListRef}
              onPointerMove={handleReorderPointerMove}
              onPointerUp={handleReorderPointerUp}
              onPointerCancel={handleReorderPointerCancel}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && draggingUid) {
                  e.stopPropagation();
                  e.preventDefault();
                  handleReorderPointerCancel();
                }
              }}
              className={cn(
                'relative flex-1 overflow-y-auto p-4 space-y-2.5',
                draggingUid && 'cursor-grabbing select-none'
              )}
            >
              {reorderItems.map((item, idx) => {
                const isSelected = selectedReorderUid === item.uid;
                const isDragging = draggingUid === item.uid;
                const colorMeta = HIGHLIGHT_COLORS[item.color];
                const showDropBefore = draggingUid && dropSlotIndex === idx;
                return (
                  <React.Fragment key={item.uid}>
                    {showDropBefore && (
                      <div className="h-1 rounded-full bg-primary/80 transition-all" />
                    )}
                    <div
                      data-reorder-uid={item.uid}
                      style={
                        isDragging
                          ? { transform: `translateY(${dragDeltaY}px) scale(1.015)` }
                          : undefined
                      }
                      className={cn(
                        'rounded-2xl border p-3 flex items-center gap-2.5 transition-shadow',
                        isDragging
                          ? 'relative z-20 bg-card border-primary shadow-xl opacity-95'
                          : isSelected
                            ? 'bg-surface-low/95 border-primary/80 ring-2 ring-primary/25'
                            : 'bg-surface-low/65 border-border/60 hover:border-border'
                      )}
                    >
                      {/* Drag Handle (touch-action: none scoped strictly to handle) */}
                      <button
                        type="button"
                        aria-label={`Drag ${item.reference} to reposition`}
                        onPointerDown={(e) => startReorderDrag(e, item.uid, idx)}
                        onKeyDown={(e) => {
                          if (e.key === 'ArrowUp' && idx > 0) {
                            e.preventDefault();
                            moveScriptureItem(idx, idx - 1, 'handle');
                          } else if (e.key === 'ArrowDown' && idx < reorderItems.length - 1) {
                            e.preventDefault();
                            moveScriptureItem(idx, idx + 1, 'handle');
                          }
                        }}
                        className="p-1.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-surface-mid cursor-grab active:cursor-grabbing shrink-0 touch-none select-none [-webkit-user-select:none]"
                        title="Drag up or down"
                      >
                        <GripVertical className="w-4 h-4" />
                      </button>

                      {/* Quoted Scripture Message Card Preview */}
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="px-1.5 py-0.5 rounded-md bg-card border border-border/60 text-[10px] font-extrabold tabular-nums text-muted-foreground shrink-0">
                            #{idx + 1}
                          </span>
                          <span className={cn('w-2 h-2 rounded-full shrink-0', colorMeta.dot)} />
                          <span className="text-xs font-extrabold truncate">
                            {item.reference}
                          </span>
                          <span className="text-[10px] font-bold text-muted-foreground shrink-0">
                            {item.version}
                          </span>
                        </div>
                        {item.quoteText && (
                          <p className="text-xs font-serif italic text-foreground/85 leading-snug line-clamp-2">
                            &ldquo;{item.quoteText}&rdquo;
                          </p>
                        )}
                      </div>

                      {/* Accessible Step Up / Down Buttons */}
                      <div className="flex flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          data-reorder-up={item.uid}
                          onClick={() => moveScriptureItem(idx, idx - 1, 'up')}
                          aria-label={`Move ${item.reference} up`}
                          title="Move up"
                          className="w-7 h-7 rounded-full bg-card border border-border/70 hover:bg-surface-mid flex items-center justify-center text-foreground transition-colors disabled:opacity-30 disabled:pointer-events-none"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === reorderItems.length - 1}
                          data-reorder-down={item.uid}
                          onClick={() => moveScriptureItem(idx, idx + 1, 'down')}
                          aria-label={`Move ${item.reference} down`}
                          title="Move down"
                          className="w-7 h-7 rounded-full bg-card border border-border/70 hover:bg-surface-mid flex items-center justify-center text-foreground transition-colors disabled:opacity-30 disabled:pointer-events-none"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </React.Fragment>
                );
              })}
              {draggingUid && dropSlotIndex === reorderItems.length && (
                <div className="h-1 rounded-full bg-primary/80 transition-all" />
              )}
            </div>
          </div>
        )}
      </dialog>

      {/* Delete Note Confirmation Modal (Portal to viewport to prevent transform clipping) */}
      {showDeleteConfirm &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-5"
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
          </div>,
          document.body
        )}

      {/* Insert Hyperlink Modal (External URL | Another Note | Section Heading) */}
      {showLinkModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowLinkModal(false)}
          >
            <div
              className="w-full sm:max-w-md max-h-[80vh] rounded-t-[28px] sm:rounded-[28px] bg-card border border-border/70 shadow-2xl flex flex-col overflow-hidden sheet-enter"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
            >
              <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between">
                <h3 className="text-sm font-extrabold tracking-tight flex items-center gap-2">
                  <Link2 className="w-4 h-4 text-primary" />
                  Add Link
                </h3>
                <button
                  onClick={() => setShowLinkModal(false)}
                  className="p-2 rounded-full hover:bg-surface-low text-muted-foreground"
                  aria-label="Close link modal"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* 3-Tab Switcher */}
              <div className="px-5 pt-3">
                <div className="grid grid-cols-3 gap-1 bg-surface-low p-1 rounded-full">
                  {([
                    { id: 'url', label: 'Web URL', icon: ExternalLink },
                    { id: 'note', label: 'Note', icon: BookOpen },
                    { id: 'section', label: 'Section', icon: Hash },
                  ] as const).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setLinkTab(t.id)}
                        className={cn(
                          'flex items-center justify-center gap-1.5 py-2 rounded-full text-xs font-bold transition-colors',
                          linkTab === t.id
                            ? 'bg-card shadow-sm text-foreground'
                            : 'text-muted-foreground hover:text-foreground'
                        )}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{t.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="p-5 space-y-3 overflow-y-auto flex-1">
                {linkTab === 'url' && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const raw = linkUrl.trim();
                      if (!raw) return;
                      const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
                      const label = linkText.trim() || raw;
                      insertHyperlinkHTML(
                        `<a href="${escapeHTML(normalized)}" target="_blank" rel="noopener noreferrer" data-link-type="url">${escapeHTML(label)}</a>`
                      );
                    }}
                    className="space-y-3"
                  >
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider px-1">
                        URL
                      </label>
                      <input
                        type="text"
                        value={linkUrl}
                        onChange={(e) => setLinkUrl(e.target.value)}
                        placeholder="https://example.com"
                        autoFocus
                        className="w-full px-4 py-2.5 rounded-2xl bg-surface-low text-sm outline-none focus:ring-2 focus:ring-primary/50"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider px-1">
                        Display Text (optional)
                      </label>
                      <input
                        type="text"
                        value={linkText}
                        onChange={(e) => setLinkText(e.target.value)}
                        placeholder="Label shown in note"
                        className="w-full px-4 py-2.5 rounded-2xl bg-surface-low text-sm outline-none focus:ring-2 focus:ring-primary/50"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={!linkUrl.trim()}
                      className="w-full py-2.5 rounded-full btn-honey text-xs font-extrabold disabled:opacity-40 transition-opacity"
                    >
                      Insert Link
                    </button>
                  </form>
                )}

                {linkTab === 'note' && (
                  <div className="space-y-2.5">
                    <div className="relative">
                      <input
                        type="search"
                        value={linkNoteQuery}
                        onChange={(e) => setLinkNoteQuery(e.target.value)}
                        placeholder="Search your notes…"
                        className="w-full pl-4 pr-9 py-2.5 rounded-2xl bg-surface-low text-sm outline-none focus:ring-2 focus:ring-primary/50 [&::-webkit-search-cancel-button]:hidden"
                      />
                      {linkNoteQuery && (
                        <button
                          type="button"
                          onClick={() => setLinkNoteQuery('')}
                          aria-label="Clear note search"
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {allNotes
                        .filter(
                          (n) =>
                            n.id !== note.id &&
                            (!linkNoteQuery.trim() ||
                              (n.title || '').toLowerCase().includes(linkNoteQuery.trim().toLowerCase()))
                        )
                        .map((target) => {
                          const label = linkText.trim() || target.title || 'Untitled Note';
                          return (
                            <button
                              key={target.id}
                              type="button"
                              onClick={() =>
                                insertHyperlinkHTML(
                                  `<a href="#note:${escapeHTML(target.id)}" class="sp-note-link" data-link-type="note" data-note-id="${escapeHTML(target.id)}">${escapeHTML(label)}</a>`
                                )
                              }
                              className="w-full text-left px-4 py-3 rounded-2xl bg-surface-low/70 hover:bg-surface-mid flex items-center justify-between gap-2 transition-colors"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-bold truncate">{target.title || 'Untitled Note'}</p>
                                <p className="text-[10px] text-muted-foreground">{target.date}</p>
                              </div>
                              <span className="text-[10px] font-bold text-primary shrink-0">Link →</span>
                            </button>
                          );
                        })}
                      {allNotes.filter((n) => n.id !== note.id).length === 0 && (
                        <p className="py-6 text-center text-xs text-muted-foreground">
                          Create another note first to link to it.
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {linkTab === 'section' && (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto">
                    {sectionHeadings.length === 0 ? (
                      <div className="py-8 text-center space-y-1">
                        <p className="text-xs font-bold">No headings in this note yet</p>
                        <p className="text-[11px] text-muted-foreground">
                          Add an H1, H2, or H3 heading first, then link straight to it.
                        </p>
                      </div>
                    ) : (
                      sectionHeadings.map((sec) => {
                        const label = linkText.trim() || sec.text;
                        return (
                          <button
                            key={sec.id}
                            type="button"
                            onClick={() =>
                              insertHyperlinkHTML(
                                `<a href="#section:${escapeHTML(sec.id)}" class="sp-section-link" data-link-type="section" data-section-id="${escapeHTML(sec.id)}">${escapeHTML(label)}</a>`
                              )
                            }
                            className="w-full text-left px-4 py-3 rounded-2xl bg-surface-low/70 hover:bg-surface-mid flex items-center justify-between gap-2 transition-colors"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-1.5 py-0.5 rounded bg-card border border-border/60 text-[9px] font-extrabold text-muted-foreground shrink-0">
                                {sec.level}
                              </span>
                              <span className="text-xs font-bold truncate">{sec.text}</span>
                            </div>
                            <span className="text-[10px] font-bold text-primary shrink-0">Jump →</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
