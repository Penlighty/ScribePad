import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  LayoutGrid,
  LayoutList,
  Plus,
  Search,
  Tag,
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

interface NotesPageProps {
  notes: SermonNote[];
  viewMode?: HomeViewMode;
  customTags?: string[];
  onChangeViewMode: (mode: HomeViewMode) => void;
  onAddCustomTag: (tag: string) => void;
  onCreateNote: (initialTag?: string) => void;
  onOpenNote: (noteId: string) => void;
  onOpenHome: () => void;
  onOpenBible: () => void;
  onOpenSettings: () => void;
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

function getPreviewSnippet(note: SermonNote): string {
  const plain = (note.body || '').replace(/\s+/g, ' ').trim();
  if (plain) return plain;
  if (note.anchors.length > 0) return `${note.anchors[0].reference}: ${note.anchors[0].textSnapshot}`;
  return 'Tap to start writing…';
}

export function NotesPage({
  notes,
  viewMode = 'grid',
  customTags = [],
  onChangeViewMode,
  onAddCustomTag,
  onCreateNote,
  onOpenNote,
  onOpenHome,
  onOpenBible,
  onOpenSettings,
}: NotesPageProps) {
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [sortBy, setSortBy] = useState<NotesSortMode>('modified');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [showTagInput, setShowTagInput] = useState(false);
  const [newTagName, setNewTagName] = useState('');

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
      return (
        (n.title || '').toLowerCase().includes(q) ||
        (n.body || '').toLowerCase().includes(q) ||
        (n.speaker || '').toLowerCase().includes(q) ||
        (n.tags || []).some((t) => t.toLowerCase().includes(q)) ||
        n.anchors.some((a) => a.reference.toLowerCase().includes(q))
      );
    });

    return [...filtered].sort((a, b) => {
      // Pinned notes gently stay on top when sorting by modified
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
        {/* Header */}
        <header className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-[26px] font-extrabold tracking-tight leading-tight">Notes</h1>
            <p className="text-xs text-muted-foreground mt-0.5">
              {filteredAndSorted.length} {filteredAndSorted.length === 1 ? 'note' : 'notes'}
              {selectedTag !== 'ALL' ? ` · ${selectedTag}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setShowSearch((v) => !v)}
              className={cn(
                'w-9 h-9 rounded-full flex items-center justify-center transition-colors',
                showSearch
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

        {/* Collapsible Search */}
        {showSearch && (
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search titles, text, tags, or verses…"
              autoFocus
              className="w-full pl-11 pr-4 py-2.5 rounded-2xl bg-card border border-border/60 shadow-sm text-sm outline-none focus:ring-2 focus:ring-primary/50"
            />
          </div>
        )}

        {/* Controls Row: Sort dropdown + List/2-Col Grid Toggle */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-card border border-border/60 text-xs">
            <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as NotesSortMode)}
              aria-label="Sort notes"
              className="bg-transparent font-semibold text-foreground outline-none cursor-pointer pr-1"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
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
        {viewMode === 'grid' ? (
          <div className="grid grid-cols-2 gap-3">
            {/* First card: Create New Note */}
            <button
              onClick={() => onCreateNote(selectedTag !== 'ALL' ? selectedTag : undefined)}
              className="min-h-[156px] rounded-2xl border-2 border-dashed border-primary/55 bg-primary/10 hover:bg-primary/15 p-4 flex flex-col items-center justify-center gap-2 text-center transition-all active:scale-[0.98]"
            >
              <span className="w-10 h-10 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow-sm">
                <Plus className="w-5 h-5 stroke-[2.5]" />
              </span>
              <span className="text-sm font-bold text-foreground">New Note</span>
              {selectedTag !== 'ALL' && (
                <span className="text-[10px] font-semibold text-muted-foreground">
                  Tagged as {selectedTag}
                </span>
              )}
            </button>

            {filteredAndSorted.map((note, idx) => {
              const tintKey = PASTEL_ICON_COLORS[idx % PASTEL_ICON_COLORS.length];
              const tint = HIGHLIGHT_COLORS[tintKey];
              const firstTag = note.tags?.[0];
              return (
                <button
                  key={note.id}
                  onClick={() => onOpenNote(note.id)}
                  className="min-h-[156px] rounded-2xl bg-card border border-border/60 shadow-[0_4px_14px_rgba(40,35,31,0.04)] hover:border-primary/60 p-3.5 flex flex-col justify-between text-left transition-all active:scale-[0.98]"
                >
                  <div className="space-y-2 w-full">
                    <div className="flex items-center justify-between gap-1.5">
                      {firstTag ? (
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
                      {note.title || 'Untitled Note'}
                    </h3>

                    <p className="text-[11px] leading-relaxed text-muted-foreground line-clamp-2">
                      {getPreviewSnippet(note)}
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
          <div className="space-y-2.5">
            {/* First card: Create New Note */}
            <button
              onClick={() => onCreateNote(selectedTag !== 'ALL' ? selectedTag : undefined)}
              className="w-full rounded-2xl border-2 border-dashed border-primary/55 bg-primary/10 hover:bg-primary/15 px-4 py-3.5 flex items-center gap-3 text-left transition-all active:scale-[0.99]"
            >
              <span className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0">
                <Plus className="w-4 h-4 stroke-[2.5]" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-bold text-foreground">Create a new note</p>
                <p className="text-[11px] text-muted-foreground">
                  {selectedTag !== 'ALL'
                    ? `Starts with tag "${selectedTag}"`
                    : 'Write freely or link scriptures'}
                </p>
              </div>
            </button>

            {filteredAndSorted.map((note, idx) => {
              const tintKey = PASTEL_ICON_COLORS[idx % PASTEL_ICON_COLORS.length];
              const tint = HIGHLIGHT_COLORS[tintKey];
              return (
                <button
                  key={note.id}
                  onClick={() => onOpenNote(note.id)}
                  className="w-full rounded-2xl bg-card border border-border/60 shadow-[0_4px_14px_rgba(40,35,31,0.04)] hover:border-primary/60 p-3.5 flex flex-col gap-1.5 text-left transition-all active:scale-[0.99]"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={cn('w-2 h-2 rounded-full shrink-0', tint.dot)} />
                      <h3 className="text-sm font-bold truncate">
                        {note.title || 'Untitled Note'}
                      </h3>
                    </div>
                    <span className="text-[10px] font-semibold text-muted-foreground shrink-0">
                      {formatRelativeDate(note.updatedAt)}
                    </span>
                  </div>

                  <p className="text-xs text-muted-foreground line-clamp-2 pl-4">
                    {getPreviewSnippet(note)}
                  </p>

                  <div className="flex items-center justify-between gap-2 pl-4 pt-0.5">
                    <div className="flex items-center gap-1 flex-wrap min-w-0">
                      {(note.tags || []).slice(0, 3).map((t) => (
                        <span
                          key={t}
                          className="px-2 py-0.5 rounded-full bg-surface-low text-[10px] font-semibold text-foreground/80"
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
      </main>

      {/* Clean 5-Slot Bottom Navigation Bar: Home | Bible | + | Notes | Settings */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-card/90 backdrop-blur-md border-t border-border/50">
        <div className="max-w-xl mx-auto px-5 h-[66px] flex items-center justify-between">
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
    </div>
  );
}
