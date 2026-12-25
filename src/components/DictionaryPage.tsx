import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Loader2,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { BIBLE_BOOKS, fetchChapter, getBookById } from '@/services/bible';
import {
  DICTIONARIES,
  type DictionaryEntry,
  type DictionaryId,
  downloadDictionary,
  type DownloadedDictMeta,
  fetchVerseStrongsTokens,
  formatDictSize,
  getDownloadedDictionariesMeta,
  lookupDictionary,
  removeDictionary,
  type StrongsWordToken,
} from '@/services/dictionary';
import { cn } from '@/lib/utils';

export interface DictionaryVerseTarget {
  bookId: number;
  bookName: string;
  chapter: number;
  verse: number;
  text: string;
  version: string;
}

interface DictionaryPageProps {
  initialVerse?: DictionaryVerseTarget | null;
  mode?: 'global' | 'verse';
  hasActiveNote?: boolean;
  onBack: () => void;
  onInsertDefinition?: (payload: { topic: string; source: string; text: string }) => void;
}

export function DictionaryPage({
  initialVerse,
  mode = 'global',
  hasActiveNote = false,
  onBack,
  onInsertDefinition,
}: DictionaryPageProps) {
  const isGlobal = mode === 'global';
  const [activeDict, setActiveDict] = useState<DictionaryId>('BDBT');
  const [query, setQuery] = useState('');
  const [activeTerm, setActiveTerm] = useState('');
  const [entries, setEntries] = useState<DictionaryEntry[]>([]);
  const [fromOffline, setFromOffline] = useState(false);
  const [needsDownload, setNeedsDownload] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Selected verse for Strong's word chips (editable via selector in global mode)
  const [selectedBookId, setSelectedBookId] = useState<number>(initialVerse?.bookId || 43);
  const [selectedChapter, setSelectedChapter] = useState<number>(initialVerse?.chapter || 3);
  const [selectedVerseNum, setSelectedVerseNum] = useState<number>(initialVerse?.verse || 16);
  const [chapterVerseCount, setChapterVerseCount] = useState<number>(36);
  const [showVersePicker, setShowVersePicker] = useState(false);

  // Verse Strong's word tokens
  const [tokens, setTokens] = useState<StrongsWordToken[]>([]);
  const [tokensLoading, setTokensLoading] = useState(false);
  const [selectedStrongs, setSelectedStrongs] = useState<string>('');

  // Offline download manager state
  const [showDownloads, setShowDownloads] = useState(false);
  const [downloadedMeta, setDownloadedMeta] = useState<Partial<Record<DictionaryId, DownloadedDictMeta>>>(
    () => getDownloadedDictionariesMeta()
  );
  const [busyDictId, setBusyDictId] = useState<DictionaryId | null>(null);
  const [downloadPct, setDownloadPct] = useState(0);
  const [dlMessage, setDlMessage] = useState('');

  const activeBook = getBookById(selectedBookId);

  // Sync verse count when book/chapter changes in global selector
  useEffect(() => {
    if (!isGlobal) return;
    let cancelled = false;
    fetchChapter('KJV', selectedBookId, selectedChapter)
      .then((list) => {
        if (cancelled) return;
        const count = Math.max(1, list.length);
        setChapterVerseCount(count);
        if (selectedVerseNum > count) setSelectedVerseNum(1);
      })
      .catch(() => {
        if (!cancelled) setChapterVerseCount(50);
      });
    return () => {
      cancelled = true;
    };
  }, [isGlobal, selectedBookId, selectedChapter]);

  // Register Android back button
  useEffect(() => {
    const onBackEvt = (e: Event) => {
      e.preventDefault();
      if (showDownloads) {
        setShowDownloads(false);
      } else if (showVersePicker) {
        setShowVersePicker(false);
      } else {
        onBack();
      }
    };
    window.addEventListener('scribepad-back', onBackEvt);
    return () => window.removeEventListener('scribepad-back', onBackEvt);
  }, [showDownloads, showVersePicker, onBack]);

  // Fetch Strong's word chips for the selected verse
  useEffect(() => {
    let cancelled = false;
    setTokensLoading(true);
    fetchVerseStrongsTokens(selectedBookId, selectedChapter, selectedVerseNum)
      .then((list) => {
        if (cancelled) return;
        setTokens(list);
        const firstStrong = list.find((t) => t.strongs)?.strongs;
        if (firstStrong) {
          setSelectedStrongs(firstStrong);
          // Only auto-populate search box in verse mode or initial load before user searches
          if (!isGlobal || !activeTerm) {
            setQuery(isGlobal ? '' : firstStrong);
            void runLookup(activeDict, firstStrong);
          }
        }
      })
      .finally(() => {
        if (!cancelled) setTokensLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBookId, selectedChapter, selectedVerseNum]);

  const runLookup = async (dictId: DictionaryId, term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setActiveTerm(clean);
    setLoading(true);
    setError('');
    setNeedsDownload(false);
    try {
      const res = await lookupDictionary(dictId, clean);
      setEntries(res.entries);
      setFromOffline(res.fromOffline);
      setNeedsDownload(Boolean(res.needsDownload));
      if (!res.needsDownload && res.entries.length === 0) {
        setError(`No entries found for "${clean}" in ${dictId}.`);
      }
    } catch (err: any) {
      setEntries([]);
      setError(err?.message || 'Could not look up definition.');
    } finally {
      setLoading(false);
    }
  };

  const handleDictSwitch = (dictId: DictionaryId) => {
    setActiveDict(dictId);
    const term = activeTerm || query.trim() || selectedStrongs;
    if (term) {
      void runLookup(dictId, term);
    }
  };

  const handleDownload = async (id: DictionaryId) => {
    setBusyDictId(id);
    setDownloadPct(0);
    setDlMessage(`Downloading ${id}…`);
    try {
      const meta = await downloadDictionary(id, (pct) => setDownloadPct(pct));
      setDownloadedMeta((prev) => ({ ...prev, [id]: meta }));
      setDlMessage(`${id} ready offline (${formatDictSize(meta.sizeBytes)}).`);
      if (id === activeDict && (activeTerm || query.trim())) {
        void runLookup(id, activeTerm || query.trim());
      }
    } catch (err: any) {
      setDlMessage(err?.message || `Failed to download ${id}.`);
    } finally {
      setBusyDictId(null);
      setDownloadPct(0);
    }
  };

  const handleRemove = async (id: DictionaryId) => {
    await removeDictionary(id);
    setDownloadedMeta(getDownloadedDictionariesMeta());
    setDlMessage(`Removed offline ${id}.`);
  };

  const currentDictInfo = DICTIONARIES.find((d) => d.id === activeDict) || DICTIONARIES[0];

  return (
    <div className="min-h-full bg-background flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-background/92 backdrop-blur-md border-b border-border/50">
        <div className="max-w-xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-surface-low text-sm font-semibold transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <h1 className="text-sm font-extrabold tracking-tight truncate">
            {isGlobal
              ? 'Word Study & Dictionary'
              : `${activeBook.name} ${selectedChapter}:${selectedVerseNum}`}
          </h1>
          <button
            type="button"
            onClick={() => setShowDownloads((v) => !v)}
            className={cn(
              'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full text-[11px] font-bold transition-colors shrink-0',
              showDownloads
                ? 'bg-secondary text-secondary-foreground'
                : 'bg-surface-low hover:bg-surface-mid text-foreground'
            )}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Offline</span>
          </button>
        </div>
      </header>

      <main className="w-full max-w-xl mx-auto px-4 py-4 pb-16 space-y-4 flex-1">
        {/* Offline Dictionaries Manager */}
        {showDownloads && (
          <section className="rounded-2xl bg-card border border-border/60 divide-y divide-border/50 overflow-hidden">
            <div className="px-4 py-3 flex items-center justify-between">
              <div>
                <p className="text-xs font-extrabold tracking-tight">Offline Dictionaries</p>
                <p className="text-[11px] text-muted-foreground">
                  Saved in Documents/ScribePad/dictionaries so updates keep them
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowDownloads(false)}
                className="w-7 h-7 rounded-full hover:bg-surface-low flex items-center justify-center"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {DICTIONARIES.map((d) => {
              const meta = downloadedMeta[d.id];
              const isBusy = busyDictId === d.id;
              return (
                <div key={d.id} className="px-4 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{d.name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {meta
                          ? `Downloaded · ${meta.entryCount.toLocaleString()} entries · ${formatDictSize(meta.sizeBytes)}`
                          : `~${formatDictSize(d.expectedBytes)} · ${d.supportsLiveLookup ? 'Live online + offline' : 'Download for offline'}`}
                      </p>
                    </div>
                    {isBusy ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground shrink-0 tabular-nums">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        {downloadPct}%
                      </span>
                    ) : meta ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                          <Check className="w-3 h-3" />
                          Ready
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRemove(d.id)}
                          className="w-7 h-7 rounded-full bg-surface-low hover:bg-destructive/15 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                          title={`Delete ${d.shortLabel}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyDictId !== null}
                        onClick={() => void handleDownload(d.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full btn-honey text-[11px] font-bold shrink-0 disabled:opacity-50"
                      >
                        <Download className="w-3 h-3" />
                        Get
                      </button>
                    )}
                  </div>
                  {isBusy && (
                    <div className="w-full h-1.5 rounded-full bg-surface-low overflow-hidden">
                      <div
                        className="h-full bg-primary transition-all duration-150"
                        style={{ width: `${Math.max(4, downloadPct)}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
            {dlMessage && (
              <p className="px-4 py-2.5 text-[11px] font-medium text-muted-foreground">{dlMessage}</p>
            )}
          </section>
        )}

        {/* Search Input (global study mode only — pinned at top for quick lookups) */}
        {isGlobal && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runLookup(activeDict, query);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Word, Strong’s (G25, H157), or topic…"
                className="w-full pl-9 pr-8 py-2.5 rounded-2xl bg-card border border-border/60 text-sm outline-none focus:ring-2 focus:ring-primary/50"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setActiveTerm('');
                    setEntries([]);
                    setError('');
                  }}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="w-11 h-11 rounded-2xl btn-honey flex items-center justify-center shrink-0 transition-transform active:scale-95"
              aria-label="Search dictionary"
            >
              <Search className="w-4 h-4" />
            </button>
          </form>
        )}

        {/* Interactive Strong's Word-by-Word Chips (+ Verse Selector in global mode) */}
        <section className="rounded-2xl bg-card border border-border/60 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            {isGlobal ? (
              <button
                type="button"
                onClick={() => setShowVersePicker((v) => !v)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-extrabold tracking-tight transition-colors"
              >
                <span>
                  {activeBook.name} {selectedChapter}:{selectedVerseNum}
                </span>
                <ChevronDown
                  className={cn(
                    'w-3.5 h-3.5 text-muted-foreground transition-transform',
                    showVersePicker && 'rotate-180'
                  )}
                />
              </button>
            ) : (
              <span className="text-xs font-extrabold tracking-tight">
                {activeBook.name} {selectedChapter}:{selectedVerseNum}
              </span>
            )}
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-surface-low text-muted-foreground">
              KJV Strong’s Tags
            </span>
          </div>

          {/* Compact Book / Chapter / Verse Selector (Global Study) */}
          {isGlobal && showVersePicker && (
            <div className="grid grid-cols-12 gap-2 pt-1 pb-1.5 border-b border-border/40">
              <select
                value={selectedBookId}
                onChange={(e) => {
                  const nextBook = Number(e.target.value);
                  setSelectedBookId(nextBook);
                  setSelectedChapter(1);
                  setSelectedVerseNum(1);
                  setActiveTerm('');
                }}
                className="col-span-6 px-2.5 py-2 rounded-xl bg-surface-low border border-border/50 text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/50"
                aria-label="Select Bible book"
              >
                {BIBLE_BOOKS.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
              <select
                value={selectedChapter}
                onChange={(e) => {
                  setSelectedChapter(Number(e.target.value));
                  setSelectedVerseNum(1);
                  setActiveTerm('');
                }}
                className="col-span-3 px-2 py-2 rounded-xl bg-surface-low border border-border/50 text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/50"
                aria-label="Select chapter"
              >
                {Array.from({ length: activeBook.chapters }, (_, i) => i + 1).map((ch) => (
                  <option key={ch} value={ch}>
                    Ch {ch}
                  </option>
                ))}
              </select>
              <select
                value={selectedVerseNum}
                onChange={(e) => {
                  setSelectedVerseNum(Number(e.target.value));
                  setActiveTerm('');
                  setShowVersePicker(false);
                }}
                className="col-span-3 px-2 py-2 rounded-xl bg-surface-low border border-border/50 text-xs font-semibold outline-none focus:ring-2 focus:ring-primary/50"
                aria-label="Select verse"
              >
                {Array.from({ length: chapterVerseCount }, (_, i) => i + 1).map((v) => (
                  <option key={v} value={v}>
                    v.{v}
                  </option>
                ))}
              </select>
            </div>
          )}

          {tokensLoading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading Strong’s word tags…</span>
            </div>
          ) : tokens.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {tokens.map((tok, i) =>
                tok.strongs ? (
                  <button
                    key={`${tok.strongs}-${i}`}
                    type="button"
                    onClick={() => {
                      setSelectedStrongs(tok.strongs!);
                      if (isGlobal) setQuery(tok.strongs!);
                      void runLookup(activeDict, tok.strongs!);
                    }}
                    className={cn(
                      'inline-flex items-baseline gap-1 px-2.5 py-1 rounded-xl text-xs font-semibold transition-colors border',
                      selectedStrongs === tok.strongs
                        ? 'btn-honey border-transparent shadow-sm'
                        : 'bg-surface-low hover:bg-surface-mid border-border/40 text-foreground'
                    )}
                  >
                    <span>{tok.word}</span>
                    <span className="text-[9px] font-bold opacity-75">{tok.strongs}</span>
                  </button>
                ) : (
                  <span key={`w-${i}`} className="px-1 py-1 text-xs text-muted-foreground">
                    {tok.word}
                  </span>
                )
              )}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground italic leading-relaxed">
              {initialVerse?.text ? `“${initialVerse.text}”` : 'No Strong’s tags available for this verse.'}
              {isGlobal ? ' — search any word or Strong’s code above.' : ''}
            </p>
          )}
        </section>

        {/* Dictionary Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-0.5">
          {DICTIONARIES.map((d) => {
            const isActive = activeDict === d.id;
            const isOffline = Boolean(downloadedMeta[d.id]);
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => handleDictSwitch(d.id)}
                className={cn(
                  'shrink-0 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors border',
                  isActive
                    ? 'bg-secondary text-secondary-foreground border-transparent'
                    : 'bg-card hover:bg-surface-low border-border/50 text-foreground'
                )}
              >
                <span>{d.shortLabel}</span>
                {isOffline && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-500"
                    title="Available offline"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Results */}
        {loading ? (
          <div className="rounded-2xl bg-card border border-border/50 p-10 flex flex-col items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-5 h-5 animate-spin text-primary" />
            <span>Looking up “{activeTerm}” in {currentDictInfo.shortLabel}…</span>
          </div>
        ) : needsDownload ? (
          <div className="rounded-2xl bg-card border border-border/50 p-8 text-center space-y-3">
            <BookOpen className="w-6 h-6 text-muted-foreground mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-bold">{currentDictInfo.name}</p>
              <p className="text-xs text-muted-foreground">
                One-time download (~{formatDictSize(currentDictInfo.expectedBytes)}) for instant offline lookup of Bible people, places, and topics.
              </p>
            </div>
            <button
              type="button"
              disabled={busyDictId !== null}
              onClick={() => void handleDownload(currentDictInfo.id)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full btn-honey text-xs font-bold"
            >
              {busyDictId === currentDictInfo.id ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{downloadPct}%</span>
                </>
              ) : (
                <>
                  <Download className="w-3.5 h-3.5" />
                  <span>Download ({formatDictSize(currentDictInfo.expectedBytes)})</span>
                </>
              )}
            </button>
          </div>
        ) : error ? (
          <div className="rounded-2xl bg-card border border-border/50 p-8 text-center text-xs text-muted-foreground">
            {error}
          </div>
        ) : entries.length > 0 ? (
          <div className="space-y-3">
            {entries.map((entry, idx) => (
              <article
                key={`${entry.source}-${entry.topic}-${idx}`}
                className="rounded-2xl bg-card border border-border/60 p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-base font-extrabold tracking-tight">{entry.topic}</h2>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      {currentDictInfo.name} · {fromOffline ? 'Offline' : 'Live'}
                    </p>
                  </div>
                  {hasActiveNote && onInsertDefinition && (
                    <button
                      type="button"
                      onClick={() =>
                        onInsertDefinition({
                          topic: entry.topic,
                          source: currentDictInfo.shortLabel,
                          text: entry.plainText.slice(0, 600),
                        })
                      }
                      className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[11px] font-bold shrink-0 transition-colors"
                    >
                      + Note
                    </button>
                  )}
                </div>
                <div
                  className="text-sm leading-relaxed text-foreground/90 space-y-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_hr]:my-2 [&_hr]:border-border/50"
                  dangerouslySetInnerHTML={{ __html: entry.definitionHtml }}
                />
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl bg-card border border-border/50 p-8 text-center space-y-1.5">
            <p className="text-sm font-bold">Explore original meanings</p>
            <p className="text-xs text-muted-foreground">
              Tap a word above or search a Strong’s number (like <strong>G25</strong> or <strong>H157</strong>), word, or Bible topic.
            </p>
          </div>
        )}
      </main>
    </div>
  );
}
