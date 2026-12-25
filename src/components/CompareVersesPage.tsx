import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, ListFilter, Plus, Search, X } from 'lucide-react';
import { BIBLE_TRANSLATIONS, ChapterVerse, fetchChapter, getBookById } from '@/services/bible';
import { getDownloadedVersionsMeta } from '@/services/offline-bible';
import { formatVerseRange } from '@/lib/scripture-utils';
import { ReaderFont } from '@/types';
import { cn } from '@/lib/utils';

const COMPARE_VERSIONS_KEY = 'scribepad_compare_versions_v1';

interface CompareVersesPageProps {
  bookId: number;
  chapter: number;
  verses: number[];
  activeVersion: string;
  fontSize?: number;
  readerFont?: ReaderFont;
  readerFontWeight?: number;
  readerLineHeight?: number;
  onSelectVersionAndJump?: (version: string) => void;
  onBack: () => void;
}

function loadSavedCompareVersions(activeVersion: string): string[] {
  const defaults = [activeVersion, 'NKJV', 'NLT', 'ESV', 'KJV']
    .map((v) => v.toUpperCase())
    .filter((v, idx, arr) => arr.indexOf(v) === idx)
    .filter((v) => BIBLE_TRANSLATIONS.some((t) => t.id.toUpperCase() === v))
    .slice(0, 4);

  try {
    const raw = localStorage.getItem(COMPARE_VERSIONS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      const valid = parsed
        .map((v: unknown) => String(v).toUpperCase())
        .filter((v) => BIBLE_TRANSLATIONS.some((t) => t.id.toUpperCase() === v));
      if (valid.length > 0) return valid;
    }
  } catch {
    // ignore
  }
  return defaults;
}

export function CompareVersesPage({
  bookId,
  chapter,
  verses,
  activeVersion,
  fontSize = 16,
  readerFont = 'serif',
  readerFontWeight = 400,
  readerLineHeight = 1.75,
  onSelectVersionAndJump,
  onBack,
}: CompareVersesPageProps) {
  const [selectedVersions, setSelectedVersions] = useState<string[]>(() =>
    loadSavedCompareVersions(activeVersion)
  );
  const [versionData, setVersionData] = useState<
    Record<string, { loading: boolean; error?: string; verses: ChapterVerse[] }>
  >({});
  const [showVersionPicker, setShowVersionPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  const book = useMemo(() => getBookById(bookId), [bookId]);
  const sortedVerses = useMemo(
    () => Array.from(new Set(verses)).sort((a, b) => a - b),
    [verses]
  );
  const refLabel = useMemo(
    () => formatVerseRange(book.name, chapter, sortedVerses),
    [book.name, chapter, sortedVerses]
  );

  const downloadedMeta = useMemo(() => getDownloadedVersionsMeta(), [showVersionPicker]);

  const fontCls =
    readerFont === 'sans'
      ? 'font-sans'
      : readerFont === 'mono'
        ? 'font-mono'
        : 'font-serif';

  // Persist chosen compare versions
  useEffect(() => {
    try {
      localStorage.setItem(COMPARE_VERSIONS_KEY, JSON.stringify(selectedVersions));
    } catch {
      // ignore
    }
  }, [selectedVersions]);

  // Allow Android back button to close the version picker sheet first
  useEffect(() => {
    const onBackEvent = (e: Event) => {
      if (showVersionPicker) {
        e.preventDefault();
        setShowVersionPicker(false);
      }
    };
    window.addEventListener('scribepad-back', onBackEvent);
    return () => window.removeEventListener('scribepad-back', onBackEvent);
  }, [showVersionPicker]);

  // Fetch passage for every selected version
  useEffect(() => {
    let cancelled = false;
    selectedVersions.forEach((ver) => {
      if (versionData[ver]?.verses?.length || versionData[ver]?.loading) return;

      setVersionData((prev) => ({
        ...prev,
        [ver]: { loading: true, verses: [] },
      }));

      fetchChapter(ver, bookId, chapter)
        .then((chVerses) => {
          if (cancelled) return;
          const matching = chVerses.filter((v) => sortedVerses.includes(v.verse));
          setVersionData((prev) => ({
            ...prev,
            [ver]: { loading: false, verses: matching },
          }));
        })
        .catch(() => {
          if (cancelled) return;
          const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
          setVersionData((prev) => ({
            ...prev,
            [ver]: {
              loading: false,
              verses: [],
              error: isOffline
                ? 'Not downloaded for offline reading.'
                : 'Could not load this version right now.',
            },
          }));
        });
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedVersions, bookId, chapter, sortedVerses.join(',')]);

  const toggleVersion = (id: string) => {
    const upper = id.toUpperCase();
    setSelectedVersions((prev) => {
      if (prev.includes(upper)) {
        if (prev.length <= 1) return prev; // Keep at least 1 version
        return prev.filter((v) => v !== upper);
      }
      return [...prev, upper];
    });
  };

  const filteredTranslations = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return BIBLE_TRANSLATIONS.filter((t) => {
      if (!q) return true;
      return (
        t.id.toLowerCase().includes(q) ||
        t.label.toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q)
      );
    });
  }, [pickerQuery]);

  return (
    <div className="min-h-full bg-background flex flex-col">
      {/* Minimal Header matching reference screenshot */}
      <header className="sticky top-0 z-20 bg-background/95 backdrop-blur-md border-b border-border/40">
        <div className="max-w-xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              onClick={onBack}
              className="p-2 -ml-1 rounded-full hover:bg-surface-low text-foreground transition-colors"
              aria-label="Back to Bible"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-base font-extrabold tracking-tight truncate">
              Compare Versions
            </h1>
          </div>

          <button
            onClick={() => setShowVersionPicker(true)}
            className="p-2 rounded-full hover:bg-surface-low text-foreground transition-colors"
            title="Select versions to compare"
            aria-label="Select versions to compare"
          >
            <ListFilter className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Comparison Feed */}
      <main className="w-full max-w-xl mx-auto px-5 py-6 pb-24 space-y-8 flex-1">
        {selectedVersions.map((verId) => {
          const meta = BIBLE_TRANSLATIONS.find((t) => t.id.toUpperCase() === verId);
          const entry = versionData[verId];

          return (
            <section key={verId} className="space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs leading-snug truncate">
                  <span className="font-extrabold text-foreground tracking-wide">
                    {meta?.label || verId}
                  </span>{' '}
                  <span className="text-muted-foreground font-medium">
                    {meta?.name || ''}
                  </span>
                </p>
                {selectedVersions.length > 1 && (
                  <button
                    onClick={() => toggleVersion(verId)}
                    className="text-muted-foreground/60 hover:text-foreground p-1 rounded-full transition-colors shrink-0"
                    title={`Remove ${meta?.label || verId}`}
                    aria-label={`Remove ${meta?.label || verId}`}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div
                role="button"
                tabIndex={0}
                onClick={() => onSelectVersionAndJump?.(verId)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectVersionAndJump?.(verId);
                  }
                }}
                className="border-l-2 border-foreground/80 pl-4 py-1 pr-2 -ml-0.5 rounded-r-xl space-y-2.5 cursor-pointer hover:bg-surface-low/60 active:bg-surface-low transition-colors"
                title={`Open ${refLabel} in ${meta?.label || verId}`}
              >
                {!entry || entry.loading ? (
                  <div className="space-y-2 py-1">
                    <div className="h-3.5 w-11/12 rounded bg-surface-mid animate-pulse" />
                    <div className="h-3.5 w-4/5 rounded bg-surface-mid animate-pulse" />
                  </div>
                ) : entry.error ? (
                  <p className="text-xs text-muted-foreground italic">{entry.error}</p>
                ) : entry.verses.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">
                    Verse not found in this translation.
                  </p>
                ) : (
                  <div
                    className={cn(fontCls, 'text-foreground space-y-2')}
                    style={{
                      fontSize: `${fontSize}px`,
                      lineHeight: readerLineHeight,
                      fontWeight: readerFontWeight,
                      ['--sp-ui-scale' as any]: '1',
                    }}
                  >
                    {entry.verses.map((v) => (
                      <p key={v.verse}>
                        <sup className="font-sans font-bold text-[0.68em] text-muted-foreground mr-1.5 select-none">
                          {v.verse}
                        </sup>
                        {v.text}
                      </p>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <p className="text-[11px] font-extrabold text-foreground/90">
                    {refLabel}
                  </p>
                  <span className="text-[10px] font-semibold text-muted-foreground">
                    Open in {meta?.label || verId} →
                  </span>
                </div>
              </div>
            </section>
          );
        })}
      </main>

      {/* Bottom Sticky "+ ADD VERSION" Bar matching reference screenshot */}
      <div className="fixed bottom-0 left-0 right-0 z-20 bg-background/95 backdrop-blur-md border-t border-border/50">
        <div className="max-w-xl mx-auto px-5 h-14 flex items-center justify-center">
          <button
            onClick={() => setShowVersionPicker(true)}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full hover:bg-surface-low text-xs font-extrabold tracking-widest uppercase text-foreground transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Version</span>
          </button>
        </div>
      </div>

      {/* Version Selector Sheet */}
      {showVersionPicker && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowVersionPicker(false)}
        >
          <div
            className="w-full sm:max-w-md max-h-[82vh] rounded-t-[28px] sm:rounded-[28px] bg-card border border-border/70 shadow-2xl flex flex-col overflow-hidden sheet-enter"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-border/50 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold tracking-tight">Select Versions</h2>
                <p className="text-[11px] text-muted-foreground">
                  {selectedVersions.length} selected · {refLabel}
                </p>
              </div>
              <button
                onClick={() => setShowVersionPicker(false)}
                className="px-3.5 py-1.5 rounded-full btn-honey text-xs font-bold"
              >
                Done
              </button>
            </div>

            <div className="px-4 py-3 border-b border-border/40">
              <div className="relative">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Search translations (e.g. NKJV, ESV, MSG)…"
                  className="w-full pl-9 pr-8 py-2 rounded-full bg-surface-low text-xs outline-none focus:ring-2 focus:ring-primary/50"
                />
                {pickerQuery && (
                  <button
                    onClick={() => setPickerQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {filteredTranslations.map((t) => {
                const upper = t.id.toUpperCase();
                const isSelected = selectedVersions.includes(upper);
                const isOfflineReady = Boolean(downloadedMeta[upper]);

                return (
                  <button
                    key={t.id}
                    onClick={() => toggleVersion(upper)}
                    className={cn(
                      'w-full px-3.5 py-3 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors',
                      isSelected
                        ? 'bg-primary/18 hover:bg-primary/25'
                        : 'hover:bg-surface-low'
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-extrabold tracking-wide text-foreground">
                          {t.label}
                        </span>
                        {isOfflineReady && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9px] font-bold">
                            Offline
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                        {t.name}
                      </p>
                    </div>

                    <span
                      className={cn(
                        'w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors',
                        isSelected
                          ? 'bg-primary text-primary-foreground'
                          : 'border-2 border-muted-foreground/35'
                      )}
                    >
                      {isSelected && <Check className="w-3 h-3 stroke-[3]" />}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
