import React, { useEffect, useRef, useState } from 'react';
import { BookOpen, StickyNote } from 'lucide-react';
import { AppSettings, HighlightColor, ScriptureAnchor, SermonNote } from '@/types';
import {
  createNewNote,
  loadNotes,
  loadSettings,
  saveNotes,
  saveSettings,
} from '@/services/storage';
import { LibraryView } from '@/components/LibraryView';
import { NoteEditorPane, buildScriptureBlockHTML } from '@/components/NoteEditorPane';
import { BibleJumpTarget, BiblePane } from '@/components/BiblePane';
import { FloatingBubble, QuickNoteOverlay } from '@/components/FloatingQuickNote';
import { SettingsModal } from '@/components/SettingsModal';
import { cn } from '@/lib/utils';

export function App() {
  const [notes, setNotes] = useState<SermonNote[]>(() => loadNotes());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const [activeNoteId, setActiveNoteId] = useState<string | null>(null);
  const [isBibleOpen, setIsBibleOpen] = useState<boolean>(true);
  const [activeVersion, setActiveVersion] = useState<string>(settings.defaultVersion);
  const [jumpTarget, setJumpTarget] = useState<BibleJumpTarget | null>(null);
  const [activeAnchorId, setActiveAnchorId] = useState<string | null>(null);
  const [mobileTab, setMobileTab] = useState<'note' | 'bible'>('note');

  const [showSettings, setShowSettings] = useState(false);
  const [showQuickNote, setShowQuickNote] = useState(false);

  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const isResizingRef = useRef(false);

  // Sync theme class on document root
  useEffect(() => {
    const root = document.documentElement;
    root.classList.remove('dark', 'sepia');
    if (settings.theme === 'dark') root.classList.add('dark');
    if (settings.theme === 'sepia') root.classList.add('sepia');
  }, [settings.theme]);

  // Persist notes & settings
  useEffect(() => {
    saveNotes(notes);
  }, [notes]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // Handle widget / floating bubble deep links on launch (e.g. ?action=quick)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get('action');
    const noteId = params.get('noteId');
    if (action === 'quick') {
      setShowQuickNote(true);
    } else if (action === 'new') {
      handleCreateNote();
    } else if (noteId && notes.some((n) => n.id === noteId)) {
      setActiveNoteId(noteId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeNote = notes.find((n) => n.id === activeNoteId) || null;

  const updateSettings = (patch: Partial<AppSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleCreateNote = () => {
    const fresh = createNewNote(settings.defaultVersion);
    setNotes((prev) => [fresh, ...prev]);
    setActiveNoteId(fresh.id);
    setActiveVersion(settings.defaultVersion);
    setIsBibleOpen(true);
    setMobileTab('note');
  };

  const handleOpenNote = (noteId: string, jumpTo?: ScriptureAnchor) => {
    const target = notes.find((n) => n.id === noteId);
    if (!target) return;
    setActiveNoteId(noteId);
    setActiveVersion(jumpTo?.version || target.defaultVersion || settings.defaultVersion);
    setIsBibleOpen(true);
    if (jumpTo) {
      setJumpTarget({
        bookId: jumpTo.bookId,
        chapter: jumpTo.chapter,
        verses: jumpTo.verses,
        version: jumpTo.version,
        ts: Date.now(),
      });
      setActiveAnchorId(jumpTo.id);
      setMobileTab('bible');
    } else {
      setActiveAnchorId(null);
      setMobileTab('note');
    }
  };

  const handleUpdateNote = (updated: SermonNote) => {
    setNotes((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
  };

  const handleDeleteNote = (noteId: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    if (activeNoteId === noteId) {
      setActiveNoteId(null);
    }
  };

  const handleCreateAnchorFromBible = (payload: {
    reference: string;
    bookId: number;
    bookName: string;
    chapter: number;
    verses: number[];
    version: string;
    textSnapshot: string;
    color: HighlightColor;
  }) => {
    if (!activeNote) return;
    const newAnchor: ScriptureAnchor = {
      id: `anchor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      ...payload,
      note: '',
      createdAt: new Date().toISOString(),
    };
    const snippet = buildScriptureBlockHTML(newAnchor);
    const updated: SermonNote = {
      ...activeNote,
      anchors: [...activeNote.anchors, newAnchor],
      richContent: `${activeNote.richContent || ''}${snippet}`,
      updatedAt: new Date().toISOString(),
    };
    handleUpdateNote(updated);
    setActiveAnchorId(newAnchor.id);
    setMobileTab('note');
  };

  const handleJumpToScripture = (target: {
    bookId: number;
    chapter: number;
    verses: number[];
    version: string;
  }) => {
    setIsBibleOpen(true);
    setActiveVersion(target.version.toUpperCase());
    setJumpTarget({ ...target, ts: Date.now() });
    setMobileTab('bible');
  };

  const handleSaveQuickAnchor = (
    targetNoteId: string | 'NEW',
    anchor: ScriptureAnchor,
    titleIfNew: string
  ) => {
    const snippet = buildScriptureBlockHTML(anchor);
    if (targetNoteId === 'NEW') {
      const fresh = createNewNote(anchor.version);
      fresh.title = titleIfNew;
      fresh.anchors = [anchor];
      fresh.richContent = `${snippet}${anchor.note ? `<p>${anchor.note}</p>` : ''}`;
      fresh.body = anchor.note || anchor.reference;
      setNotes((prev) => [fresh, ...prev]);
      setActiveNoteId(fresh.id);
      setActiveVersion(anchor.version);
      setIsBibleOpen(true);
      setActiveAnchorId(anchor.id);
      setMobileTab('note');
      return;
    }

    setNotes((prev) =>
      prev.map((n) =>
        n.id === targetNoteId
          ? {
              ...n,
              anchors: [...n.anchors, anchor],
              richContent: `${n.richContent || ''}${snippet}${anchor.note ? `<p>${anchor.note}</p>` : ''}`,
              updatedAt: new Date().toISOString(),
            }
          : n
      )
    );
    setActiveNoteId(targetNoteId);
    setActiveAnchorId(anchor.id);
    setActiveVersion(anchor.version);
    setIsBibleOpen(true);
    setMobileTab('note');
  };

  // Drag-to-resize split divider (desktop)
  const startResize = () => {
    isResizingRef.current = true;
    const onMove = (e: MouseEvent) => {
      if (!isResizingRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      const ratio = (e.clientX - rect.left) / rect.width;
      const clamped = Math.max(0.32, Math.min(0.68, ratio));
      updateSettings({ splitRatio: clamped });
    };
    const onUp = () => {
      isResizingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  return (
    <div className="h-screen w-screen overflow-hidden bg-background text-foreground flex flex-col">
      {!activeNote ? (
        <div className="flex-1 overflow-y-auto">
          <LibraryView
            notes={notes}
            floatingBubbleEnabled={settings.floatingBubbleEnabled}
            onCreateNote={handleCreateNote}
            onOpenNote={handleOpenNote}
            onOpenSettings={() => setShowSettings(true)}
            onOpenQuickNote={() => setShowQuickNote(true)}
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Mobile Tab Switcher (only shown on narrow screens when Bible is open) */}
          {isBibleOpen && (
            <div className="md:hidden shrink-0 px-3 py-2 bg-card border-b border-border/70 flex items-center gap-2">
              <button
                onClick={() => setMobileTab('note')}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 py-2 rounded-full text-xs font-bold transition-colors',
                  mobileTab === 'note' ? 'bg-foreground text-background' : 'bg-surface-low text-muted-foreground'
                )}
              >
                <StickyNote className="w-3.5 h-3.5" />
                Note
              </button>
              <button
                onClick={() => setMobileTab('bible')}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 py-2 rounded-full text-xs font-bold transition-colors',
                  mobileTab === 'bible' ? 'bg-primary text-primary-foreground' : 'bg-surface-low text-muted-foreground'
                )}
              >
                <BookOpen className="w-3.5 h-3.5" />
                Bible ({activeVersion})
              </button>
            </div>
          )}

          {/* Desktop Resizable Split Screen + Mobile Tabbed Container */}
          <div ref={splitContainerRef} className="flex-1 flex overflow-hidden relative">
            {/* Bible Split Pane */}
            {isBibleOpen && (
              <div
                className={cn(
                  'h-full overflow-hidden border-r border-border/70',
                  'hidden md:block',
                  mobileTab === 'bible' && 'block w-full md:w-auto'
                )}
                style={{
                  width: window.innerWidth >= 768 ? `${Math.round(settings.splitRatio * 100)}%` : undefined,
                }}
              >
                <BiblePane
                  activeVersion={activeVersion}
                  onVersionChange={(v) => {
                    setActiveVersion(v);
                    handleUpdateNote({ ...activeNote, defaultVersion: v });
                  }}
                  existingAnchors={activeNote.anchors}
                  jumpTarget={jumpTarget}
                  fontSize={settings.fontSize}
                  onCreateAnchor={handleCreateAnchorFromBible}
                  onSelectExistingAnchor={(id) => {
                    setActiveAnchorId(id);
                    setMobileTab('note');
                  }}
                  onClose={() => setIsBibleOpen(false)}
                />
              </div>
            )}

            {/* Draggable Split Divider (Desktop only) */}
            {isBibleOpen && (
              <div
                onMouseDown={startResize}
                className="hidden md:block w-1.5 cursor-col-resize bg-transparent hover:bg-primary/40 transition-colors shrink-0 -ml-0.5 z-10"
                title="Drag to resize split screen"
              />
            )}

            {/* Note Editor Pane */}
            <div
              className={cn(
                'flex-1 h-full overflow-hidden',
                isBibleOpen && mobileTab === 'bible' && 'hidden md:block'
              )}
            >
              <NoteEditorPane
                note={activeNote}
                isBibleOpen={isBibleOpen}
                activeAnchorId={activeAnchorId}
                autoDetectRefs={settings.autoDetectRefs}
                fontSize={settings.fontSize}
                onBack={() => setActiveNoteId(null)}
                onToggleBible={() => {
                  setIsBibleOpen((v) => !v);
                  setMobileTab((prev) => (isBibleOpen ? 'note' : prev));
                }}
                onUpdateNote={handleUpdateNote}
                onDeleteNote={handleDeleteNote}
                onJumpToScripture={handleJumpToScripture}
              />
            </div>
          </div>
        </div>
      )}

      {/* Draggable Floating Quick-Note Bubble (visible while studying a note, enabled in Settings) */}
      <FloatingBubble
        enabled={settings.floatingBubbleEnabled && !!activeNote}
        onTap={() => setShowQuickNote(true)}
      />

      {/* Quick Scripture Note Overlay */}
      <QuickNoteOverlay
        open={showQuickNote}
        notes={notes}
        activeNoteId={activeNoteId}
        defaultVersion={activeNote?.defaultVersion || settings.defaultVersion}
        onClose={() => setShowQuickNote(false)}
        onSaveAnchorToNote={handleSaveQuickAnchor}
      />

      {/* Settings, Theme, Floating Icon & Home Screen Widgets */}
      <SettingsModal
        open={showSettings}
        settings={settings}
        notes={notes}
        onClose={() => setShowSettings(false)}
        onUpdate={updateSettings}
      />
    </div>
  );
}

export default App;
