import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Home,
  PenLine,
  Plus,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { HIGHLIGHT_COLORS, HighlightColor, ScriptureAnchor, SermonNote } from '@/types';
import { cn, formatRelativeDate } from '@/lib/utils';
import {
  BibleIcon,
  HomeIcon,
  QuickNoteIcon,
  SettingsIcon,
} from '@/components/icons/ScribeIcons';

interface LibraryViewProps {
  notes: SermonNote[];
  floatingBubbleEnabled: boolean;
  onCreateNote: () => void;
  onOpenNote: (noteId: string, jumpTo?: ScriptureAnchor) => void;
  onOpenSettings: () => void;
  onOpenQuickNote: () => void;
}

const PASTEL_CARD_CLASSES = [
  'bg-[#fceae8] dark:bg-rose-500/15',
  'bg-[#ebe5fc] dark:bg-purple-500/15',
  'bg-[#e2f5e9] dark:bg-emerald-500/15',
  'bg-[#fff0dc] dark:bg-amber-500/15',
];

const PASTEL_ICON_COLORS: HighlightColor[] = ['orange', 'green', 'pink', 'blue', 'purple', 'yellow'];

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getWeekDays() {
  const now = new Date();
  const day = now.getDay(); // 0 = Sun
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const monday = new Date(now);
  monday.setDate(now.getDate() + mondayOffset);
  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return labels.map((label, i) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    return {
      label,
      num: d.getDate(),
      iso: d.toISOString().slice(0, 10),
      isToday: d.toISOString().slice(0, 10) === now.toISOString().slice(0, 10),
    };
  });
}

export function LibraryView({
  notes,
  onCreateNote,
  onOpenNote,
  onOpenSettings,
  onOpenQuickNote,
}: LibraryViewProps) {
  const [query, setQuery] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [selectedDay, setSelectedDay] = useState<string | null>(null);

  const weekDays = useMemo(() => getWeekDays(), []);
  const formattedToday = useMemo(
    () =>
      new Date().toLocaleDateString(undefined, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }),
    []
  );

  const noteDatesSet = useMemo(() => new Set(notes.map((n) => n.date)), [notes]);

  const sortedNotes = useMemo(
    () =>
      [...notes].sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }),
    [notes]
  );

  const filteredNotes = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortedNotes.filter((n) => {
      if (selectedDay && n.date !== selectedDay) return false;
      if (!q) return true;
      return (
        n.title.toLowerCase().includes(q) ||
        n.speaker.toLowerCase().includes(q) ||
        n.series.toLowerCase().includes(q) ||
        n.body.toLowerCase().includes(q) ||
        n.anchors.some(
          (a) => a.reference.toLowerCase().includes(q) || a.version.toLowerCase().includes(q)
        )
      );
    });
  }, [sortedNotes, query, selectedDay]);

  const latestNote = sortedNotes[0];

  return (
    <div className="min-h-full bg-background flex flex-col">
      <main className="w-full max-w-xl mx-auto px-5 pt-7 pb-28 space-y-6 flex-1">
        {/* Friendly Greeting Header (Samples 1 & 2) */}
        <header className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-[28px] sm:text-[32px] font-extrabold tracking-tight leading-tight">
              {getGreeting()}
            </h1>
            <p className="text-xs sm:text-sm text-muted-foreground mt-0.5">{formattedToday}</p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowSearch((v) => !v)}
              className={cn(
                'w-10 h-10 rounded-full flex items-center justify-center transition-colors',
                showSearch
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-card shadow-sm border border-border/50 text-foreground hover:bg-surface-low'
              )}
              title="Search notes"
            >
              {showSearch ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
            </button>
            <button
              onClick={onOpenSettings}
              className="w-10 h-10 rounded-full bg-card shadow-sm border border-border/50 flex items-center justify-center text-foreground hover:bg-surface-low transition-colors"
              title="Settings, theme & widgets"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Optional Collapsible Search */}
        {showSearch && (
          <div className="relative">
            <Search className="w-4 h-4 text-muted-foreground absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search notes, speakers, or verses…"
              autoFocus
              className="w-full pl-11 pr-4 py-3 rounded-2xl bg-card border border-border/60 shadow-sm text-sm outline-none focus:ring-2 focus:ring-primary/60"
            />
          </div>
        )}

        {/* 7-Day Horizontal Calendar Strip (Samples 1 & 2) */}
        <section className="flex items-center justify-between gap-1 pt-1">
          {weekDays.map((d) => {
            const isSelected = selectedDay ? selectedDay === d.iso : d.isToday;
            const hasNote = noteDatesSet.has(d.iso);
            return (
              <button
                key={d.iso}
                onClick={() => setSelectedDay((prev) => (prev === d.iso ? null : d.iso))}
                className="flex flex-col items-center gap-1.5 flex-1 group"
                title={hasNote ? `Filter notes from ${d.iso}` : d.iso}
              >
                <span
                  className={cn(
                    'text-[11px] font-semibold transition-colors',
                    isSelected ? 'text-foreground' : 'text-muted-foreground'
                  )}
                >
                  {d.label}
                </span>
                <span
                  className={cn(
                    'w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold transition-all',
                    isSelected
                      ? 'bg-secondary text-secondary-foreground shadow-sm scale-105'
                      : 'bg-card text-foreground/85 group-hover:bg-surface-mid'
                  )}
                >
                  {d.num}
                </span>
                <span
                  className={cn(
                    'w-1.5 h-1.5 rounded-full transition-opacity',
                    hasNote ? 'bg-[#f49b6c] opacity-100' : 'opacity-0'
                  )}
                />
              </button>
            );
          })}
        </section>

        {/* Warm Amber Featured Hero Card (Sample 1) */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-extrabold tracking-tight">
              {latestNote ? 'Continue Studying' : "Today's Note"}
            </h2>
            {selectedDay && (
              <button
                onClick={() => setSelectedDay(null)}
                className="text-xs font-semibold text-muted-foreground hover:text-foreground"
              >
                Show all days
              </button>
            )}
          </div>

          <div className="hero-amber-card rounded-[26px] p-5 relative overflow-hidden shadow-[0_12px_32px_rgba(249,189,59,0.22)]">
            <div className="relative z-10 max-w-[70%] space-y-1.5">
              <h3 className="text-xl font-extrabold leading-snug tracking-tight">
                {latestNote ? latestNote.title : 'Ready to take notes?'}
              </h3>
              <p className="text-xs sm:text-[13px] opacity-80 leading-relaxed">
                {latestNote
                  ? `${latestNote.anchors.length} linked verse${latestNote.anchors.length === 1 ? '' : 's'} · ${latestNote.defaultVersion}`
                  : 'Open your note and pull up the Bible whenever you need it.'}
              </p>
            </div>

            {/* Soft Minimal Decorative Sun / Open-Book SVG */}
            <svg
              className="absolute -right-3 -bottom-3 w-32 h-32 opacity-90 pointer-events-none"
              viewBox="0 0 120 120"
              fill="none"
            >
              <circle cx="82" cy="48" r="24" fill="#ff9f43" />
              <circle cx="82" cy="48" r="34" fill="#ff9f43" fillOpacity="0.22" />
              <path d="M18 112C38 86 68 82 118 96V120H18V112Z" fill="#7cb342" fillOpacity="0.72" />
              <path d="M-8 118C18 92 48 94 78 120H-8V118Z" fill="#558b2f" fillOpacity="0.6" />
            </svg>
          </div>

          <button
            onClick={() => (latestNote ? onOpenNote(latestNote.id) : onCreateNote())}
            className="w-full py-3.5 px-5 rounded-full btn-honey font-bold text-sm flex items-center justify-center gap-2 shadow-sm transition-transform active:scale-[0.99]"
          >
            <span>{latestNote ? 'Open Note & Bible' : 'Start New Note'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>

        {/* Horizontal Quick Notes Pastel Cards (Sample 1) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-extrabold tracking-tight">Quick Notes</h2>
            <button
              onClick={onOpenQuickNote}
              className="text-xs font-semibold text-muted-foreground hover:text-foreground"
            >
              Quick capture
            </button>
          </div>

          <div className="flex gap-3 overflow-x-auto hide-scrollbar pb-1 -mx-5 px-5">
            {sortedNotes.slice(0, 4).map((note, idx) => (
              <button
                key={note.id}
                onClick={() => onOpenNote(note.id)}
                className={cn(
                  'shrink-0 w-[168px] rounded-[22px] p-4 text-left flex flex-col justify-between gap-4 transition-transform hover:-translate-y-0.5',
                  PASTEL_CARD_CLASSES[idx % PASTEL_CARD_CLASSES.length]
                )}
              >
                <div className="space-y-1">
                  <p className="text-[13px] font-extrabold leading-snug line-clamp-2">
                    {note.title || 'Untitled Note'}
                  </p>
                  <p className="text-[11px] text-foreground/65 line-clamp-2 leading-relaxed">
                    {note.anchors[0]?.reference || note.speaker || 'Tap to add scripture'}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold text-foreground/55">
                    {formatRelativeDate(note.updatedAt)}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-card/85 text-[10px] font-bold shadow-sm">
                    {note.defaultVersion}
                  </span>
                </div>
              </button>
            ))}

            {/* + Quick Scripture Card */}
            <button
              onClick={onOpenQuickNote}
              className="shrink-0 w-[144px] rounded-[22px] p-4 border-2 border-dashed border-border hover:border-primary/70 text-left flex flex-col items-start justify-between gap-4 transition-colors"
            >
              <span className="w-8 h-8 rounded-full bg-surface-low flex items-center justify-center">
                <Plus className="w-4 h-4" />
              </span>
              <div>
                <p className="text-[13px] font-bold leading-snug">Quick Note</p>
                <p className="text-[11px] text-muted-foreground">Link a verse fast</p>
              </div>
            </button>
          </div>
        </section>

        {/* Soft Vertical Timeline List of Sermon Notes (Sample 2) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[15px] font-extrabold tracking-tight">
              {selectedDay ? 'Notes on this day' : 'Your Notes'}
            </h2>
            <span className="text-xs font-semibold text-muted-foreground">
              {filteredNotes.length} {filteredNotes.length === 1 ? 'note' : 'notes'}
            </span>
          </div>

          {filteredNotes.length === 0 ? (
            <div className="rounded-3xl bg-card p-8 text-center space-y-2 shadow-sm">
              <p className="text-sm font-bold">No notes here yet</p>
              <p className="text-xs text-muted-foreground">
                Tap the <span className="font-bold">+</span> button below to start a new sermon note.
              </p>
            </div>
          ) : (
            <div className="relative space-y-3">
              {/* Vertical subtle dashed guide line */}
              <div className="absolute left-[10px] top-5 bottom-5 border-l border-dashed border-border pointer-events-none" />

              {filteredNotes.map((note, idx) => {
                const tintKey = PASTEL_ICON_COLORS[idx % PASTEL_ICON_COLORS.length];
                const tint = HIGHLIGHT_COLORS[tintKey];
                return (
                  <div key={note.id} className="flex items-center gap-3 relative">
                    {/* Timeline Node Dot */}
                    <span
                      className={cn(
                        'w-5 h-5 rounded-full flex items-center justify-center shrink-0 z-10 border-2',
                        note.anchors.length > 0
                          ? 'bg-[#f49b6c] border-[#f49b6c] text-white'
                          : 'bg-background border-border'
                      )}
                    >
                      {note.anchors.length > 0 && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>

                    {/* Soft Note Row Card */}
                    <button
                      onClick={() => onOpenNote(note.id)}
                      className="flex-1 min-w-0 rounded-[22px] bg-card p-3.5 shadow-[0_6px_22px_rgba(40,35,31,0.04)] hover:shadow-[0_10px_28px_rgba(40,35,31,0.08)] flex items-center justify-between gap-3 text-left transition-all"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            'w-10 h-10 rounded-2xl flex items-center justify-center shrink-0',
                            tint.cardTint,
                            tint.text
                          )}
                        >
                          <BookOpen className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold truncate">
                            {note.title || 'Untitled Note'}
                          </p>
                          <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                            {note.speaker || note.series || note.date}
                          </p>
                        </div>
                      </div>

                      <div className="shrink-0 text-right pl-2">
                        <p className="text-[11px] font-bold text-foreground/80">
                          {note.anchors.length} {note.anchors.length === 1 ? 'verse' : 'verses'}
                        </p>
                        <p className="text-[10px] text-muted-foreground">{note.defaultVersion}</p>
                      </div>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </main>

      {/* Minimal Floating Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 bg-card/90 backdrop-blur-md border-t border-border/50">
        <div className="max-w-xl mx-auto px-6 h-[68px] flex items-center justify-between">
          <button
            onClick={() => {
              setSelectedDay(null);
              setQuery('');
              setShowSearch(false);
            }}
            className="flex flex-col items-center gap-0.5 text-foreground"
          >
            <HomeIcon className="w-5 h-5" />
            <span className="text-[10px] font-bold">Home</span>
          </button>

          <button
            onClick={() => (latestNote ? onOpenNote(latestNote.id) : onCreateNote())}
            className="flex flex-col items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors"
          >
            <BibleIcon className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Bible</span>
          </button>

          <button
            onClick={onCreateNote}
            className="w-12 h-12 -mt-4 rounded-full btn-honey shadow-[0_8px_20px_rgba(249,189,59,0.42)] flex items-center justify-center hover:scale-105 active:scale-95 transition-transform"
            title="New note"
            aria-label="New note"
          >
            <Plus className="w-6 h-6 stroke-[2.5]" />
          </button>

          <button
            onClick={onOpenQuickNote}
            className="flex flex-col items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors"
          >
            <QuickNoteIcon className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Quick</span>
          </button>

          <button
            onClick={onOpenSettings}
            className="flex flex-col items-center gap-0.5 text-muted-foreground hover:text-foreground transition-colors"
          >
            <SettingsIcon className="w-5 h-5" />
            <span className="text-[10px] font-semibold">Settings</span>
          </button>
        </div>
      </nav>
    </div>
  );
}
