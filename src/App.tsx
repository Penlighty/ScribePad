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

  const [bottomSplitRatio, setBottomSplitRatio] = useState<number>(0.46); // top pane height ratio in portrait split
  const [splitOrder, setSplitOrder] = useState<'note-top' | 'bible-top'>('note-top');
  const [portraitMode, setPortraitMode] = useState<'note' | 'split' | 'bible'>('note');
  const [isSideBySide, setIsSideBySide] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 || (window.innerWidth > window.innerHeight && window.innerWidth >= 560) : true
  );

  // React to resize / phone orientation change (landscape => side-by-side)
  useEffect(() => {
    const updateLayout = () => {
      const side =
        window.innerWidth >= 768 ||
        (window.innerWidth > window.innerHeight && window.innerWidth >= 560);
      setIsSideBySide(side);
    };
    updateLayout();
    window.addEventListener('resize', updateLayout);
    window.addEventListener('orientationchange', updateLayout);
    return () => {
      window.removeEventListener('resize', updateLayout);
      window.removeEventListener('orientationchange', updateLayout);
    };
  }, []);

  // Drag-to-resize split divider (vertical in side-by-side, horizontal in portrait bottom sheet)
  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    isResizingRef.current = true;
    const handle = e.currentTarget;
    handle.setPointerCapture(e.pointerId);

    const onMove = (ev: PointerEvent) => {
      if (!isResizingRef.current || !splitContainerRef.current) return;
      const rect = splitContainerRef.current.getBoundingClientRect();
      if (isSideBySide) {
        const ratio = (ev.clientX - rect.left) / rect.width;
        const clamped = Math.max(0.3, Math.min(0.7, ratio));
        updateSettings({ splitRatio: clamped });
      } else {
        const ratio = (ev.clientY - rect.top) / rect.height;
        const clamped = Math.max(0.24, Math.min(0.76, ratio));
        setBottomSplitRatio(clamped);
      }
    };

    const onUp = () => {
      isResizingRef.current = false;
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
    };

    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };

  // Sync portraitMode when Bible is toggled or jumped from note/bible actions
  const handleToggleBiblePane = () => {
    if (isSideBySide) {
      setIsBibleOpen((v) => !v);
      return;
    }
    if (portraitMode === 'note') {
      setIsBibleOpen(true);
      setSplitOrder('note-top');
      setPortraitMode('split');
    } else if (portraitMode === 'bible') {
      setSplitOrder('bible-top');
      setPortraitMode('split');
    } else {
      setPortraitMode(splitOrder === 'note-top' ? 'note' : 'bible');
    }
  };

  const renderBiblePane = () => (
    <BiblePane
      activeVersion={activeVersion}
      onVersionChange={(v) => {
        setActiveVersion(v);
        if (activeNote) handleUpdateNote({ ...activeNote, defaultVersion: v });
      }}
      existingAnchors={activeNote?.anchors || []}
      jumpTarget={jumpTarget}
      fontSize={settings.fontSize}
      onCreateAnchor={handleCreateAnchorFromBible}
      onSelectExistingAnchor={(id) => {
        setActiveAnchorId(id);
        if (!isSideBySide) {
          setSplitOrder('bible-top');
          setPortraitMode('split');
        }
      }}
      onClose={() => {
        if (isSideBySide) {
          setIsBibleOpen(false);
        } else {
          setPortraitMode('note');
        }
      }}
    />
  );

  const renderNotePane = () =>
    activeNote ? (
      <NoteEditorPane
        note={activeNote}
        isBibleOpen={isSideBySide ? isBibleOpen : portraitMode !== 'note'}
        activeAnchorId={activeAnchorId}
        autoDetectRefs={settings.autoDetectRefs}
        fontSize={settings.fontSize}
        onBack={() => setActiveNoteId(null)}
        onToggleBible={handleToggleBiblePane}
        onUpdateNote={handleUpdateNote}
        onDeleteNote={handleDeleteNote}
        onJumpToScripture={(target) => {
          handleJumpToScripture(target);
          if (!isSideBySide) {
            setSplitOrder('note-top');
            setPortraitMode('split');
          }
        }}
      />
    ) : null;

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
          {/* Portrait Mode Compact Switcher: Note | Split | Bible + Swap */}
          {!isSideBySide && (
            <div className="shrink-0 px-3 py-1.5 bg-card border-b border-border/60 flex items-center gap-1.5">
              <button
                onClick={() => setPortraitMode('note')}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-bold transition-colors',
                  portraitMode === 'note'
                    ? 'bg-secondary text-secondary-foreground'
                    : 'bg-surface-low text-muted-foreground'
                )}
              >
                <StickyNote className="w-3.5 h-3.5" />
                Note
              </button>
              <button
                onClick={() => {
                  setIsBibleOpen(true);
                  setPortraitMode('split');
                }}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-bold transition-colors',
                  portraitMode === 'split'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-surface-low text-muted-foreground'
                )}
              >
                Split
              </button>
              <button
                onClick={() => {
                  setIsBibleOpen(true);
                  setPortraitMode('bible');
                }}
                className={cn(
                  'flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-full text-xs font-bold transition-colors',
                  portraitMode === 'bible'
                    ? 'bg-secondary text-secondary-foreground'
                    : 'bg-surface-low text-muted-foreground'
                )}
              >
                <BookOpen className="w-3.5 h-3.5" />
                {activeVersion}
              </button>
              {portraitMode === 'split' && (
                <button
                  onClick={() =>
                    setSplitOrder((prev) => (prev === 'note-top' ? 'bible-top' : 'note-top'))
                  }
                  className="px-2 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-bold shrink-0"
                  title="Swap top and bottom panes"
                >
                  ⇅
                </button>
              )}
            </div>
          )}

          {/* Split Container: Side-by-Side (Landscape / Desktop) OR Resizable Bottom Drawer (Portrait) */}
          <div
            ref={splitContainerRef}
            className={cn(
              'flex-1 flex overflow-hidden relative',
              isSideBySide ? 'flex-row' : 'flex-col'
            )}
          >
            {isSideBySide ? (
              <>
                {isBibleOpen && (
                  <>
                    <div
                      className="h-full overflow-hidden border-r border-border/70 shrink-0"
                      style={{ width: `${Math.round(settings.splitRatio * 100)}%` }}
                    >
                      {renderBiblePane()}
                    </div>
                    <div
                      onPointerDown={startResize}
                      style={{ touchAction: 'none' }}
                      className="w-2 cursor-col-resize bg-transparent hover:bg-primary/40 active:bg-primary/60 transition-colors shrink-0 flex items-center justify-center z-10 -mx-1"
                      title="Drag to resize split screen"
                    >
                      <span className="w-1 h-10 rounded-full bg-border" />
                    </div>
                  </>
                )}
                <div className="flex-1 h-full overflow-hidden">{renderNotePane()}</div>
              </>
            ) : portraitMode === 'note' ? (
              <div className="flex-1 overflow-hidden">{renderNotePane()}</div>
            ) : portraitMode === 'bible' ? (
              <div className="flex-1 overflow-hidden">{renderBiblePane()}</div>
            ) : (
              /* Portrait Resizable Bottom Sheet / Split View */
              <>
                <div
                  className="w-full overflow-hidden shrink-0"
                  style={{ height: `${Math.round(bottomSplitRatio * 100)}%` }}
                >
                  {splitOrder === 'note-top' ? renderNotePane() : renderBiblePane()}
                </div>

                {/* Touch-Friendly Horizontal Drag Handle */}
                <div
                  onPointerDown={startResize}
                  style={{ touchAction: 'none' }}
                  className="shrink-0 h-5 w-full bg-surface-low border-y border-border/70 flex items-center justify-center cursor-row-resize select-none z-20 active:bg-surface-mid transition-colors"
                  title="Drag up or down to resize"
                >
                  <span className="w-11 h-1.5 rounded-full bg-muted-foreground/35" />
                </div>

                <div className="flex-1 w-full overflow-hidden">
                  {splitOrder === 'note-top' ? renderBiblePane() : renderNotePane()}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Draggable Floating Quick-Note Bubble (visible while studying, positioned cleanly above bottom bars) */}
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
