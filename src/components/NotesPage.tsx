import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowUpDown,
  Check,
  LayoutGrid,
  LayoutList,
  Plus,
  Search,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import {
  HIGHLIGHT_COLORS,
  HighlightColor,
  HomeViewMode,
  NotesSortMode,
  PRESET_TAGS,
  SermonNote,
} from '@/types';
import { cn, formatRelativeDate } from '@/lib/utils';
import {
  BibleIcon,
  HomeIcon,
  NoteIcon,
  SettingsIcon,
} from '@/components/icons/ScribeIcons';
import { AppSelect } from '@/components/ui/AppSelect';
import { expandBibleSearchQuery } from '@/services/semantic-search';

interface NotesPageProps {
  notes: SermonNote[];
  viewMode?: HomeViewMode;
  customTags?: string[];
  pendingAnchorLabel?: string | null;
  pendingAnchorMode?: 'quote' | 'annotate';
  onCancelPicker?: () => void;
  onChangeViewMode: (mode: HomeViewMode) => void;
  onAddCustomTag: (tag: string) => void;
  onCreateNote: (initialTag?: string) => void;
  onOpenNote: (noteId: string) => void;
  onDeleteNotes?: (noteIds: string[]) => void;
  onOpenHome: () => void;
  onOpenBible: () => void;
  onOpenSettings: () => void;
  onSubmitSearch?: (query: string) => void;
}

const PASTEL_ICON_COLORS: HighlightColor[] = ['orange', 'green', 'pink', 'blue', 'purple', 'yellow'];

const SORT_OPTIONS: { id: NotesSortMode; label: string }[] = [
  { id: 'modified', label: 'Last Modified' },
  { id: 'created', label: 'Date Created' },
  { id: 'name', label: 'Name (A–Z)' },
  { id: 'size', label: 'Size (Largest)' },
];

function getNoteSize(note: SermonNote): number {
  return (note.body || '').length + (note.title || '').length + note.anchors.length * 120;
}

function getPreviewSnippet(note: SermonNote, query: string): string {
  const plain = (note.body || '').replace(/\s+/g, ' ').trim();
  const q = query.trim().toLowerCase();
  if (q && plain) {
    const idx = plain.toLowerCase().indexOf(q);
    if (idx >= 0) {
      const start = Math.max(0, idx - 32);
      const end = Math.min(plain.length, idx + q.length + 72);
      return `${start > 0 ? '…' : ''}${plain.slice(start, end)}${end < plain.length ? '…' : ''}`;
    }
  }
  if (plain) return plain;
  if (note.anchors.length > 0) return `${note.anchors[0].reference}: ${note.anchors[0].textSnapshot}`;
  return 'Tap to start writing…';
}

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const idx = lowerText.indexOf(lowerQ);
  if (idx === -1) return <>{text}</>;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-primary/40 text-foreground rounded px-0.5 not-italic font-semibold">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export function NotesPage({
  notes,
  viewMode = 'grid',
  customTags = [],
  pendingAnchorLabel = null,
  pendingAnchorMode = 'annotate',
  onCancelPicker,
  onChangeViewMode,
  onAddCustomTag,
  onCreateNote,
  onOpenNote,
  onDeleteNotes,
  onOpenHome,
  onOpenBible,
  onOpenSettings,
  onSubmitSearch,
}: NotesPageProps) {
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [searchSubmitted, setSearchSubmitted] = useState(false);
  const [sortBy, setSortBy] = useState<NotesSortMode>('modified');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [showTagInput, setShowTagInput] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const resultsSectionRef = useRef<HTMLDivElement | null>(null);

  // Multi-select state for long-press bulk delete
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showBulkDeleteConfirm, setShowBulkDeleteConfirm] = useState(false);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);

  const isSelecting = selectedIds.length > 0;
  const isPickerMode = Boolean(pendingAnchorLabel);

  useEffect(() => {
    const onBack = (e: Event) => {
      if (showBulkDeleteConfirm) {
        e.preventDefault();
        setShowBulkDeleteConfirm(false);
      } else if (selectedIds.length > 0) {
        e.preventDefault();
        setSelectedIds([]);
      }
    };
    window.addEventListener('scribepad-back', onBack);
    return () => window.removeEventListener('scribepad-back', onBack);
  }, [showBulkDeleteConfirm, selectedIds.length]);

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  const handleCardPointerDown = (e: React.PointerEvent, noteId: string) => {
    if (isPickerMode || !onDeleteNotes) return;
    longPressTriggeredRef.current = false;
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    cancelLongPress();
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      try {
        navigator.vibrate?.(18);
      } catch {
        // ignore
      }
      setSelectedIds((prev) => (prev.includes(noteId) ? prev : [...prev, noteId]));
    }, 450);
  };

  const handleCardPointerMove = (e: React.PointerEvent) => {
    if (!longPressStartRef.current) return;
    const dx = Math.abs(e.clientX - longPressStartRef.current.x);
    const dy = Math.abs(e.clientY - longPressStartRef.current.y);
    if (dx > 10 || dy > 10) cancelLongPress();
  };

  const handleCardClick = (noteId: string) => {
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false;
      return;
    }
    if (isSelecting) {
      setSelectedIds((prev) =>
        prev.includes(noteId) ? prev.filter((id) => id !== noteId) : [...prev, noteId]
      );
      return;
    }
    onOpenNote(noteId);
  };

  // Merge preset tags, user-created custom tags, and any tags already used on notes
  const allTags = useMemo(() => {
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
    notes.forEach((n) => (n.tags || []).forEach(add));
    return list;
  }, [customTags, notes]);

  // Intelligent live search suggestions (tags, speakers, scripture references) as user types
  const smartSuggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const items: { label: string; kind: string; value: string }[] = [];
    const seen = new Set<string>();
    const push = (label: string, kind: string, value: string) => {
      const key = `${kind}:${value.toLowerCase()}`;
      if (seen.has(key) || value.toLowerCase() === q) return;
      seen.add(key);
      items.push({ label, kind, value });
    };

    allTags.forEach((t) => {
      if (t.toLowerCase().includes(q)) push(t, 'tag', t);
    });
    notes.forEach((n) => {
      if (n.speaker && n.speaker.toLowerCase().includes(q)) push(n.speaker, 'speaker', n.speaker);
      n.anchors.forEach((a) => {
        if (a.reference.toLowerCase().includes(q)) push(a.reference, 'verse', a.reference);
      });
    });
    return items.slice(0, 6);
  }, [query, allTags, notes]);

  const handleCreateCustomTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTagName.trim();
    if (!clean) return;
    onAddCustomTag(clean);
    setSelectedTag(clean);
    setNewTagName('');
    setShowTagInput(false);
  };

  const filteredAndSorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = notes.filter((n) => {
      if (selectedTag !== 'ALL') {
        const hasTag = (n.tags || []).some((t) => t.toLowerCase() === selectedTag.toLowerCase());
        if (!hasTag) return false;
      }
      if (!q) return true;
      const hay = `${n.title || ''} ${n.body || ''} ${n.speaker || ''} ${n.series || ''} ${(n.tags || []).join(' ')} ${n.anchors.map((a) => `${a.reference} ${a.textSnapshot || ''}`).join(' ')}`.toLowerCase();
      if (hay.includes(q)) return true;
      const expanded = expandBibleSearchQuery(q);
      if (expanded.variants.some((v) => hay.includes(v.toLowerCase()))) return true;
      if (expanded.expandedGroups.length > 0) {
        const hits = expanded.expandedGroups.filter((grp) => grp.some((t) => hay.includes(t))).length;
        if (hits >= (expanded.expandedGroups.length <= 2 ? expanded.expandedGroups.length : Math.ceil(expanded.expandedGroups.length * 0.65))) {
          return true;
        }
      }
      return false;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'modified' && Boolean(a.pinned) !== Boolean(b.pinned)) {
        return a.pinned ? -1 : 1;
      }
      switch (sortBy) {
        case 'created':
          return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
        case 'name':
          return (a.title || 'Untitled Note').localeCompare(b.title || 'Untitled Note', undefined, {
            sensitivity: 'base',
          });
        case 'size':
          return getNoteSize(b) - getNoteSize(a);
        case 'modified':
        default:
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }
    });
  }, [notes, query, selectedTag, sortBy]);

  return (
    <div className="min-h-full bg-background flex flex-col">
      <main className="w-full max-w-xl mx-auto px-5 pt-7 pb-28 space-y-5 flex-1">
        {/* Multi-Select Bulk Action Bar */}
        {isSelecting && (
          <div className="sticky top-2 z-30 rounded-2xl bg-secondary text-secondary-foreground px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-2 sheet-enter">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="p-1.5 rounded-full hover:bg-white/10 transition-colors"
                aria-label="Cancel selection"
              >
                <X className="w-4 h-4" />
              </button>
              <span className="text-xs font-extrabold truncate">
                {selectedIds.length} selected
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (selectedIds.length === filteredAndSorted.length) {
                    setSelectedIds([]);
                  } else {
                    setSelectedIds(filteredAndSorted.map((n) => n.id));
                  }
                }}
                className="px-2.5 py-1.5 rounded-full bg-white/12 hover:bg-white/20 text-[11px] font-bold transition-colors"
              >
                {selectedIds.length === filteredAndSorted.length ? 'Clear' : 'All'}
              </button>
              <button
                type="button"
                onClick={() => setShowBulkDeleteConfirm(true)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-destructive text-destructive-foreground text-[11px] font-bold hover:opacity-90 transition-opacity"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>
          </div>
        )}

        {/* Picker Banner when quoting/annotating a Bible verse with no active note */}
        {isPickerMode && (
          <div className="rounded-2xl bg-primary/18 border border-primary/45 px-4 py-3.5 flex items-center justify-between gap-3 sheet-enter">
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-foreground">
                Select a note to {pendingAnchorMode === 'quote' ? 'quote' : 'annotate'}
              </p>
              <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                {pendingAnchorLabel}
              </p>
            </div>
            {onCancelPicker && (
              <button
                onClick={onCancelPicker}
                className="px-3 py-1.5 rounded-full bg-card border border-border/60 text-xs font-bold shrink-0 hover:bg-surface-low transition-colors"
              >
                Cancel
              </button>
            )}
          </div>
        )}

        {/* Header */}
        <header className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-[26px] font-extrabold tracking-tight leading-tight">
              {isPickerMode ? 'Choose Note' : 'Notes'}
            </h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {query.trim()
                ? `${filteredAndSorted.length} match${filteredAndSorted.length === 1 ? '' : 'es'} for "${query.trim()}"`
                : `${filteredAndSorted.length} ${filteredAndSorted.length === 1 ? 'note' : 'notes'}${selectedTag !== 'ALL' ? ` · ${selectedTag}` : ''}`}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowSearch((v) => !v)}
              className={cn(
                'w-9 h-9 rounded-full flex items-center justify-center transition-colors',
                showSearch || query
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-card border border-border/60 text-foreground hover:bg-surface-low'
              )}
              title="Search notes"
              aria-label="Search notes"
            >
              {showSearch ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Intelligent Live Search with Instant Results Dropdown & Search Submit Button */}
        {(showSearch || query) && (
          <div className="space-y-2 relative z-20">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const cleaned = query.trim();
                if (!cleaned) return;
                setSearchSubmitted(true);
                (document.activeElement as HTMLElement | null)?.blur?.();
                if (onSubmitSearch) {
                  onSubmitSearch(cleaned);
                } else {
                  requestAnimationFrame(() => {
                    resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  });
                }
              }}
              className="flex items-center gap-2 rounded-2xl bg-card border border-border/70 shadow-sm pl-4 pr-1.5 py-1.5 focus-within:ring-2 focus-within:ring-primary/50"
            >
              <input
                type="search"
                enterKeyHint="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setSearchSubmitted(false);
                }}
                placeholder="Type any word, tag, speaker, or verse…"
                autoFocus={showSearch}
                className="flex-1 min-w-0 bg-transparent py-1.5 text-sm outline-none placeholder:text-muted-foreground/60 [&::-webkit-search-cancel-button]:hidden"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setSearchSubmitted(false);
                  }}
                  className="p-1.5 rounded-full hover:bg-surface-low text-muted-foreground shrink-0"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="submit"
                aria-label="Search notes"
                title="Search"
                className="w-9 h-9 rounded-xl btn-honey flex items-center justify-center shrink-0 active:scale-95 transition-transform"
              >
                <Search className="w-4 h-4 stroke-[2.5]" />
              </button>
            </form>

            {smartSuggestions.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar py-0.5">
                <Sparkles className="w-3 h-3 text-amber-500 shrink-0 mr-0.5" />
                {smartSuggestions.map((s) => (
                  <button
                    key={`${s.kind}-${s.value}`}
                    type="button"
                    onClick={() => {
                      if (s.kind === 'tag') {
                        setSelectedTag(s.value);
                        setQuery('');
                      } else {
                        setQuery(s.value);
                      }
                      setSearchSubmitted(true);
                      requestAnimationFrame(() => {
                        resultsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      });
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-card border border-border/60 hover:border-primary/60 text-[11px] font-semibold transition-colors"
                  >
                    <span>{s.label}</span>
                    <span className="text-[9px] uppercase tracking-wider text-muted-foreground">
                      {s.kind}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Instant matching note dropdown right under the search bar */}
            {query.trim().length > 0 && !searchSubmitted && (
              <div className="rounded-2xl bg-card border border-border/70 shadow-[0_14px_34px_rgba(40,35,31,0.14)] overflow-hidden max-h-[240px] overflow-y-auto sheet-enter">
                <div className="px-3.5 py-2 border-b border-border/40 flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                  <span>
                    {filteredAndSorted.length} {filteredAndSorted.length === 1 ? 'result' : 'results'}
                  </span>
                  <span className="text-[10px]">Tap to open</span>
                </div>
                {filteredAndSorted.length === 0 ? (
                  <div className="px-4 py-4 text-center text-xs text-muted-foreground">
                    No notes match &ldquo;{query.trim()}&rdquo;
                  </div>
                ) : (
                  <div className="divide-y divide-border/40">
                    {filteredAndSorted.slice(0, 6).map((note) => (
                      <button
                        key={note.id}
                        type="button"
                        onClick={() => onOpenNote(note.id)}
                        className="w-full px-4 py-2.5 text-left hover:bg-surface-low transition-colors flex flex-col gap-0.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold truncate">
                            <HighlightMatch text={note.title || 'Untitled Note'} query={query} />
                          </span>
                          <span className="text-[10px] text-muted-foreground shrink-0">
                            {formatRelativeDate(note.updatedAt)}
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground line-clamp-1">
                          <HighlightMatch text={getPreviewSnippet(note, query)} query={query} />
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Controls Row: Sort dropdown + List/2-Col Grid Toggle */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5">
            <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <AppSelect
              value={sortBy}
              onChange={(val) => setSortBy(val as NotesSortMode)}
              ariaLabel="Sort notes"
              menuTitle="Sort Notes"
              align="left"
              triggerClassName="bg-card border-border/60 px-3 py-1.5 text-xs font-semibold"
              options={SORT_OPTIONS.map((opt) => ({
                value: opt.id,
                label: opt.label,
              }))}
            />
          </div>

          <div className="flex items-center gap-1 bg-surface-low p-0.5 rounded-full shrink-0">
            <button
              onClick={() => onChangeViewMode('list')}
              className={cn(
                'p-1.5 rounded-full transition-colors',
                viewMode === 'list'
                  ? 'bg-card shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
              title="List view"
              aria-label="List view"
            >
              <LayoutList className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={() => onChangeViewMode('grid')}
              className={cn(
                'p-1.5 rounded-full transition-colors',
                viewMode === 'grid'
                  ? 'bg-card shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
              title="Grid view (2-column)"
              aria-label="Grid view"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Tag Filter Strip (Preset + Custom Tags + Create Tag) */}
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar -mx-5 px-5 py-0.5">
            <button
              onClick={() => setSelectedTag('ALL')}
              className={cn(
                'shrink-0 px-3 py-1 rounded-full text-xs font-semibold transition-colors',
                selectedTag === 'ALL'
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-card border border-border/60 text-muted-foreground hover:text-foreground'
              )}
            >
              All
            </button>
            {allTags.map((tag) => {
              const active = selectedTag.toLowerCase() === tag.toLowerCase();
              return (
                <button
                  key={tag}
                  onClick={() => setSelectedTag(active ? 'ALL' : tag)}
                  className={cn(
                    'shrink-0 px-3 py-1 rounded-full text-xs font-semibold transition-colors',
                    active
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-card border border-border/60 text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tag}
                </button>
              );
            })}
            <button
              onClick={() => setShowTagInput((v) => !v)}
              className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-surface-low hover:bg-surface-mid text-foreground/80 transition-colors"
              title="Create custom tag"
            >
              <Tag className="w-3 h-3" />
              <span>+ Tag</span>
            </button>
          </div>

          {showTagInput && (
            <form onSubmit={handleCreateCustomTag} className="flex items-center gap-2">
              <input
                type="text"
                value={newTagName}
                onChange={(e) => setNewTagName(e.target.value)}
                placeholder="New tag name (e.g. Sunday Notes)…"
                autoFocus
                className="flex-1 px-3.5 py-2 rounded-full bg-card border border-border/70 text-xs outline-none focus:ring-2 focus:ring-primary/50"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-full btn-honey text-xs font-bold shrink-0"
              >
                Add
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowTagInput(false);
                  setNewTagName('');
                }}
                className="p-2 rounded-full hover:bg-surface-mid text-muted-foreground"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </form>
          )}
        </div>

        {/* Notes Collection: First Card is ALWAYS Create New Note */}
        <div ref={resultsSectionRef} className="scroll-mt-4">
        {viewMode === 'grid' ? (
          <div className="grid grid-cols-2 gap-3">
            {/* First card: Create New Note */}
            <button
              onClick={() => onCreateNote(selectedTag !== 'ALL' ? selectedTag : undefined)}
              className="min-h-[160px] rounded-2xl border-2 border-dashed border-primary/55 bg-primary/10 hover:bg-primary/15 p-4 flex flex-col items-center justify-center gap-2 text-center transition-all active:scale-[0.98]"
            >
              <span className="w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-sm">
                <Plus className="w-5 h-5 stroke-[2.5]" />
              </span>
              <span className="text-sm font-bold text-foreground">
                {isPickerMode ? 'New Note' : 'New Note'}
              </span>
              <span className="text-[10px] font-semibold text-muted-foreground">
                {isPickerMode
                  ? 'Add verse to new note'
                  : selectedTag !== 'ALL'
                    ? `Tagged as ${selectedTag}`
                    : 'Start writing'}
              </span>
            </button>

            {filteredAndSorted.map((note, idx) => {
              const tintKey = PASTEL_ICON_COLORS[idx % PASTEL_ICON_COLORS.length];
              const tint = HIGHLIGHT_COLORS[tintKey];
              const firstTag = note.tags?.[0];
              const snippet = getPreviewSnippet(note, query);
              const isSelected = selectedIds.includes(note.id);
              return (
                <button
                  key={note.id}
                  onPointerDown={(e) => handleCardPointerDown(e, note.id)}
                  onPointerMove={handleCardPointerMove}
                  onPointerUp={cancelLongPress}
                  onPointerCancel={cancelLongPress}
                  onPointerLeave={cancelLongPress}
                  onContextMenu={(e) => {
                    if (isSelecting || longPressTriggeredRef.current) e.preventDefault();
                  }}
                  onClick={() => handleCardClick(note.id)}
                  className={cn(
                    'relative min-h-[160px] rounded-2xl bg-card border shadow-[0_4px_14px_rgba(40,35,31,0.04)] p-4 flex flex-col justify-between text-left transition-all active:scale-[0.98] select-none',
                    isSelected
                      ? 'border-primary ring-2 ring-primary/50 bg-primary/10'
                      : 'border-border/60 hover:border-primary/60'
                  )}
                >
                  <div className="space-y-2 w-full">
                    <div className="flex items-center justify-between gap-1.5">
                      {isSelecting ? (
                        <span
                          className={cn(
                            'w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors',
                            isSelected
                              ? 'bg-primary text-primary-foreground'
                              : 'border-2 border-muted-foreground/40 bg-background'
                          )}
                        >
                          {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                      ) : firstTag ? (
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded-full text-[9px] font-bold truncate max-w-[75%]',
                            tint.cardTint,
                            tint.text
                          )}
                        >
                          {firstTag}
                        </span>
                      ) : (
                        <span className={cn('w-2 h-2 rounded-full shrink-0', tint.dot)} />
                      )}
                      <span className="text-[9px] font-bold text-muted-foreground shrink-0">
                        {note.defaultVersion}
                      </span>
                    </div>

                    <h3 className="text-[13px] font-bold leading-snug line-clamp-2">
                      <HighlightMatch text={note.title || 'Untitled Note'} query={query} />
                    </h3>

                    <p className="text-[11px] leading-relaxed text-muted-foreground line-clamp-2">
                      <HighlightMatch text={snippet} query={query} />
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-1 pt-2.5 mt-2 border-t border-border/40 text-[10px] font-semibold text-muted-foreground w-full">
                    <span className="truncate">{formatRelativeDate(note.updatedAt)}</span>
                    <span className="shrink-0">{note.date.slice(5)}</span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          /* List View with extra breathable card padding */
          <div className="space-y-3">
            {/* First card: Create New Note */}
            <button
              onClick={() => onCreateNote(selectedTag !== 'ALL' ? selectedTag : undefined)}
              className="w-full rounded-2xl border-2 border-dashed border-primary/55 bg-primary/10 hover:bg-primary/15 px-5 py-4 flex items-center gap-3.5 text-left transition-all active:scale-[0.99]"
            >
              <span className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                <Plus className="w-4 h-4 stroke-[2.5]" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground">Create a new note</p>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {isPickerMode
                    ? `Add ${pendingAnchorLabel} to a brand new note`
                    : selectedTag !== 'ALL'
                      ? `Starts with tag "${selectedTag}"`
                      : 'Write freely or link scriptures'}
                </p>
              </div>
            </button>

            {filteredAndSorted.map((note, idx) => {
              const tintKey = PASTEL_ICON_COLORS[idx % PASTEL_ICON_COLORS.length];
              const tint = HIGHLIGHT_COLORS[tintKey];
              const snippet = getPreviewSnippet(note, query);
              const isSelected = selectedIds.includes(note.id);
              return (
                <button
                  key={note.id}
                  onPointerDown={(e) => handleCardPointerDown(e, note.id)}
                  onPointerMove={handleCardPointerMove}
                  onPointerUp={cancelLongPress}
                  onPointerCancel={cancelLongPress}
                  onPointerLeave={cancelLongPress}
                  onContextMenu={(e) => {
                    if (isSelecting || longPressTriggeredRef.current) e.preventDefault();
                  }}
                  onClick={() => handleCardClick(note.id)}
                  className={cn(
                    'w-full rounded-2xl bg-card border shadow-[0_4px_14px_rgba(40,35,31,0.04)] p-4 sm:p-5 flex flex-col gap-2.5 text-left transition-all active:scale-[0.99] select-none',
                    isSelected
                      ? 'border-primary ring-2 ring-primary/50 bg-primary/10'
                      : 'border-border/60 hover:border-primary/60'
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isSelecting ? (
                        <span
                          className={cn(
                            'w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors',
                            isSelected
                              ? 'bg-primary text-primary-foreground'
                              : 'border-2 border-muted-foreground/40 bg-background'
                          )}
                        >
                          {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                        </span>
                      ) : (
                        <span className={cn('w-2 h-2 rounded-full shrink-0', tint.dot)} />
                      )}
                      <h3 className="text-sm font-bold truncate">
                        <HighlightMatch text={note.title || 'Untitled Note'} query={query} />
                      </h3>
                    </div>
                    <span className="text-[10px] font-semibold text-muted-foreground shrink-0">
                      {formatRelativeDate(note.updatedAt)}
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-muted-foreground line-clamp-2 pl-[18px]">
                    <HighlightMatch text={snippet} query={query} />
                  </p>

                  <div className="flex items-center justify-between gap-2 pl-[18px] pt-1">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      {(note.tags || []).slice(0, 3).map((t) => (
                        <span
                          key={t}
                          className="px-2.5 py-0.5 rounded-full bg-surface-low text-[10px] font-semibold text-foreground/80"
                        >
                          {t}
                        </span>
                      ))}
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
        </div>

        {filteredAndSorted.length === 0 && query.trim() && (
          <div className="rounded-2xl bg-card border border-border/50 p-6 text-center space-y-1.5">
            <p className="text-sm font-bold">No matching notes</p>
            <p className="text-xs text-muted-foreground">
              Try another keyword or clear your tag filter.
            </p>
          </div>
        )}
      </main>

      {/* Clean 5-Slot Bottom Navigation Bar: Home | Bible | + | Notes | Settings */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-card/90 backdrop-blur-md border-t border-border/50">
        <div className="max-w-xl mx-auto px-5 min-h-[66px] py-1.5 flex items-center justify-between">
          <button
            onClick={onOpenHome}
            className="flex flex-col items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors min-w-[48px]"
          >
            <HomeIcon className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Home</span>
          </button>

          <button
            onClick={onOpenBible}
            className="flex flex-col items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors min-w-[48px]"
          >
            <BibleIcon className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Bible</span>
          </button>

          <button
            onClick={() => onCreateNote(selectedTag !== 'ALL' ? selectedTag : undefined)}
            className="w-12 h-12 -mt-4 rounded-full btn-honey shadow-[0_8px_20px_rgba(249,189,59,0.42)] flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shrink-0"
            title="New note"
            aria-label="New note"
          >
            <Plus className="w-6 h-6 stroke-[2.5]" />
          </button>

          <button
            onClick={() => {}}
            className="flex flex-col items-center gap-0.5 text-foreground min-w-[48px]"
          >
            <NoteIcon className="w-5 h-5" />
            <span className="text-[10px] font-bold">Notes</span>
          </button>

          <button
            onClick={onOpenSettings}
            className="flex flex-col items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors min-w-[48px]"
          >
            <SettingsIcon className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Settings</span>
          </button>
        </div>
      </nav>

      {/* Bulk Delete Confirmation Modal (Portal to viewport) */}
      {showBulkDeleteConfirm &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[100] bg-black/40 backdrop-blur-[2px] flex items-center justify-center p-5"
            onClick={() => setShowBulkDeleteConfirm(false)}
          >
            <div
              className="w-full max-w-sm rounded-[28px] bg-card border border-border/70 shadow-2xl p-6 space-y-5 sheet-enter"
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-10 h-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center shrink-0">
                  <Trash2 className="w-5 h-5" />
                </div>
                <div className="space-y-1 min-w-0">
                  <h3 className="text-base font-extrabold tracking-tight">
                    Delete {selectedIds.length} {selectedIds.length === 1 ? 'note' : 'notes'}?
                  </h3>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    The selected {selectedIds.length === 1 ? 'note' : 'notes'} and linked scripture highlights will be permanently removed.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setShowBulkDeleteConfirm(false)}
                  className="flex-1 py-2.5 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-bold transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDeleteNotes?.(selectedIds);
                    setSelectedIds([]);
                    setShowBulkDeleteConfirm(false);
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
    </div>
  );
}
