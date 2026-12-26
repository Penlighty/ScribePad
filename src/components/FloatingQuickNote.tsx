import React, { useRef, useState } from 'react';
import { BookOpen, Loader2, PenLine, Search, X } from 'lucide-react';
import {
  BIBLE_TRANSLATIONS,
  fetchPassage,
  findBookByName,
} from '@/services/bible';
import { parseScriptureReference } from '@/lib/scripture-utils';
import { HIGHLIGHT_COLORS, HighlightColor, ScriptureAnchor, SermonNote } from '@/types';
import { ScribeBookSIcon } from '@/components/icons/ScribeIcons';
import { AppSelect } from '@/components/ui/AppSelect';
import { cn } from '@/lib/utils';

interface FloatingBubbleProps {
  enabled: boolean;
  onTap: () => void;
}

/**
 * Draggable floating draw-over quick-note bubble.
 * On Android Capacitor builds, the companion native FloatingBubbleService
 * mirrors this behavior system-wide over other apps.
 */
export function FloatingBubble({ enabled, onTap }: FloatingBubbleProps) {
  const [pos, setPos] = useState<{ right: number; bottom: number }>({ right: 16, bottom: 118 });
  const draggingRef = useRef(false);
  const movedRef = useRef(false);
  const startRef = useRef<{ x: number; y: number; right: number; bottom: number }>({
    x: 0,
    y: 0,
    right: 16,
    bottom: 118,
  });

  if (!enabled) return null;

  const onPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    draggingRef.current = true;
    movedRef.current = false;
    startRef.current = { x: e.clientX, y: e.clientY, right: pos.right, bottom: pos.bottom };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) movedRef.current = true;
    const nextRight = Math.max(10, Math.min(window.innerWidth - 58, startRef.current.right - dx));
    const nextBottom = Math.max(88, Math.min(window.innerHeight - 100, startRef.current.bottom - dy));
    setPos({ right: nextRight, bottom: nextBottom });
  };

  const onPointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    e.currentTarget.releasePointerCapture(e.pointerId);
    if (!movedRef.current) {
      onTap();
    }
  };

  return (
    <button
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      style={{ right: `${pos.right}px`, bottom: `${pos.bottom}px`, touchAction: 'none' }}
      className="fixed z-40 w-11 h-11 rounded-full btn-honey shadow-[0_8px_22px_rgba(25,28,28,0.22)] flex items-center justify-center cursor-grab active:cursor-grabbing hover:scale-105 transition-transform border-2 border-[#3F3328] text-[#3F3328] opacity-95"
      title="ScribePad Quick Note (drag to move, tap to jot)"
      aria-label="Quick Scripture Note"
    >
      <ScribeBookSIcon className="w-5 h-5" />
    </button>
  );
}

interface QuickNoteOverlayProps {
  open: boolean;
  notes: SermonNote[];
  activeNoteId: string | null;
  defaultVersion: string;
  onClose: () => void;
  onSaveAnchorToNote: (targetNoteId: string | 'NEW', anchor: ScriptureAnchor, titleIfNew: string) => void;
}

export function QuickNoteOverlay({
  open,
  notes,
  activeNoteId,
  defaultVersion,
  onClose,
  onSaveAnchorToNote,
}: QuickNoteOverlayProps) {
  const [reference, setReference] = useState('John 3:16');
  const [version, setVersion] = useState(defaultVersion);
  const [color, setColor] = useState<HighlightColor>('yellow');
  const [noteText, setNoteText] = useState('');
  const [targetNoteId, setTargetNoteId] = useState<string>(activeNoteId || 'NEW');
  const [previewText, setPreviewText] = useState('');
  const [previewRef, setPreviewRef] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  React.useEffect(() => {
    if (open) {
      setTargetNoteId(activeNoteId || notes[0]?.id || 'NEW');
      setVersion(defaultVersion);
      setError('');
    }
  }, [open, activeNoteId, defaultVersion, notes]);

  if (!open) return null;

  const handleLookup = async () => {
    const parsed = parseScriptureReference(reference);
    if (!parsed) {
      setError('Enter a valid reference like "John 3:16" or "Romans 8:28-30".');
      return;
    }
    const book = findBookByName(parsed.bookName);
    if (!book) {
      setError(`Unknown Bible book: "${parsed.bookName}"`);
      return;
    }
    const verses: number[] = [];
    for (let v = parsed.startVerse; v <= parsed.endVerse; v++) verses.push(v);

    setLoading(true);
    setError('');
    try {
      const res = await fetchPassage(version, book.id, parsed.chapter, verses);
      setPreviewRef(res.reference);
      setPreviewText(res.text);
    } catch (e: any) {
      setError(e.message || 'Could not load verse.');
    } finally {
      setLoading(false);
    }
  };

  const handleSave = () => {
    const parsed = parseScriptureReference(reference);
    if (!parsed) {
      setError('Enter a scripture reference first (e.g. John 3:16).');
      return;
    }
    const book = findBookByName(parsed.bookName);
    if (!book) {
      setError(`Unknown book: "${parsed.bookName}"`);
      return;
    }
    const verses: number[] = [];
    for (let v = parsed.startVerse; v <= parsed.endVerse; v++) verses.push(v);

    const anchor: ScriptureAnchor = {
      id: `anchor-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      reference: previewRef || parsed.raw,
      bookId: book.id,
      bookName: book.name,
      chapter: parsed.chapter,
      verses,
      version: version.toUpperCase(),
      textSnapshot: previewText,
      color,
      note: noteText.trim(),
      createdAt: new Date().toISOString(),
    };

    onSaveAnchorToNote(
      targetNoteId === 'NEW' ? 'NEW' : targetNoteId,
      anchor,
      `Quick Note — ${anchor.reference}`
    );
    setNoteText('');
    setPreviewText('');
    setPreviewRef('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-sm p-3">
      <div className="w-full max-w-md rounded-3xl bg-card border border-border shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-border/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl btn-honey flex items-center justify-center">
              <PenLine className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold leading-none">Quick Scripture Note</h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">Floating Drawer Overlay</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-surface-low text-muted-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex gap-2">
            <div className="relative flex-1 min-w-0">
              <input
                type="search"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleLookup()}
                placeholder="e.g. John 3:16 or Psalm 23:1-3"
                className="w-full pl-3.5 pr-8 py-2.5 rounded-xl bg-surface-low text-sm outline-none focus:ring-2 focus:ring-primary/50 [&::-webkit-search-cancel-button]:hidden"
              />
              {reference && (
                <button
                  type="button"
                  onClick={() => setReference('')}
                  aria-label="Clear reference search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full hover:bg-card text-muted-foreground hover:text-foreground transition-colors"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <AppSelect
              value={version}
              onChange={setVersion}
              ariaLabel="Bible version"
              searchable
              searchPlaceholder="Search translation…"
              align="right"
              menuMinWidth={240}
              triggerClassName="px-2.5 py-2.5 rounded-xl bg-surface-low text-xs font-bold border-transparent"
              options={BIBLE_TRANSLATIONS.map((t) => ({
                value: t.id,
                label: t.label,
                hint: t.title,
              }))}
            />
            <button
              onClick={handleLookup}
              disabled={loading}
              className="px-3 rounded-xl bg-secondary text-secondary-foreground hover:opacity-90 transition-opacity"
              title="Preview scripture"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
            </button>
          </div>

          {error && <p className="text-xs text-destructive font-medium">{error}</p>}

          {previewText && (
            <div className="p-3 rounded-xl bg-surface-low/80 border border-border/60 text-xs font-serif italic leading-relaxed">
              <p className="inline-flex items-center gap-1.5 font-sans font-bold not-italic text-[10px] uppercase tracking-wider mb-1 text-foreground">
                <span className={cn('w-2 h-2 rounded-full', HIGHLIGHT_COLORS[color].dot)} />
                {previewRef} ({version})
              </p>
              <p className="text-muted-foreground">&ldquo;{previewText}&rdquo;</p>
            </div>
          )}

          <textarea
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder="Write your quick thought against this scripture…"
            rows={4}
            className="w-full p-3.5 rounded-2xl bg-surface-low text-sm outline-none focus:ring-2 focus:ring-primary/50 resize-none"
            autoFocus
          />

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((c) => (
                <button
                  key={c}
                  onClick={() => setColor(c)}
                  className={cn(
                    'w-5 h-5 rounded-full transition-transform',
                    HIGHLIGHT_COLORS[c].dot,
                    color === c ? 'ring-2 ring-offset-1 ring-foreground scale-110' : 'opacity-55 hover:opacity-100'
                  )}
                />
              ))}
            </div>

            <AppSelect
              value={targetNoteId}
              onChange={setTargetNoteId}
              ariaLabel="Save to note"
              menuTitle="Save Destination"
              align="right"
              menuMinWidth={220}
              triggerClassName="max-w-[180px] px-2.5 py-1.5 text-xs font-medium border-transparent"
              options={[
                { value: 'NEW', label: '+ Save as new note' },
                ...notes.map((n) => ({
                  value: n.id,
                  label: `Add to: ${n.title || 'Untitled'}`,
                })),
              ]}
            />
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-border/60 flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 rounded-full text-xs font-semibold text-muted-foreground hover:bg-surface-low"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full btn-honey text-xs font-bold shadow-sm"
          >
            <BookOpen className="w-3.5 h-3.5" />
            Save Note
          </button>
        </div>
      </div>
    </div>
  );
}
