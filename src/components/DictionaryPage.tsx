import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronDown,
  Clock,
  Download,
  GitFork,
  Loader2,
  MapPin,
  ScrollText,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { getBookById } from '@/services/bible';
import { BibleReferencePicker } from '@/components/BibleReferencePicker';
import { BibleMapsTab } from '@/components/BibleMapsTab';
import { BibleTimelineTab } from '@/components/BibleTimelineTab';
import { CrossReferencesTab } from '@/components/CrossReferencesTab';
import { AdamsChartTab } from '@/components/AdamsChartTab';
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
import {
  type DownloadedStudyMeta,
  downloadStudyPack,
  formatPackSize,
  getDownloadedStudyMeta,
  removeStudyPack,
  STUDY_PACKS,
  type StudyPackId,
} from '@/services/study-data';
import { cn } from '@/lib/utils';

type GlobalStudyTab = 'study' | 'maps' | 'timeline' | 'crossrefs' | 'adams';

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
  embedded?: boolean;
  hasActiveNote?: boolean;
  onBack: () => void;
  onOpenVerse?: (target: { bookId: number; chapter: number; verse: number }) => void;
  onInsertDefinition?: (payload: { topic: string; source: string; text: string }) => void;
}

export function DictionaryPage({
  initialVerse,
  mode = 'global',
  embedded = false,
  hasActiveNote = false,
  onBack,
  onOpenVerse,
  onInsertDefinition,
}: DictionaryPageProps) {
  const isGlobal = mode === 'global';
  const [activeTab, setActiveTab] = useState<GlobalStudyTab>('study');
  const [activeDict, setActiveDict] = useState<DictionaryId>('BDBT');
  const [query, setQuery] = useState('');
  const [activeTerm, setActiveTerm] = useState('');
  const [entries, setEntries] = useState<DictionaryEntry[]>([]);
  const [fromOffline, setFromOffline] = useState(false);
  const [needsDownload, setNeedsDownload] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Selected verse for Strong's word chips & Cross-References (editable via app's stepped reference picker in global mode)
  const [selectedBookId, setSelectedBookId] = useState<number>(initialVerse?.bookId || 43);
  const [selectedChapter, setSelectedChapter] = useState<number>(initialVerse?.chapter || 3);
  const [selectedVerseNum, setSelectedVerseNum] = useState<number>(initialVerse?.verse || 16);
  const [showVersePicker, setShowVersePicker] = useState(false);

  // Verse Strong's word tokens
  const [tokens, setTokens] = useState<StrongsWordToken[]>([]);
  const [tokensLoading, setTokensLoading] = useState(false);
  const [tokensError, setTokensError] = useState('');
  const [tokensRetryTick, setTokensRetryTick] = useState(0);
  const [selectedStrongs, setSelectedStrongs] = useState<string>('');

  // Offline download manager state (dictionaries + study packs)
  const [showDownloads, setShowDownloads] = useState(false);
  const [downloadedMeta, setDownloadedMeta] = useState<Partial<Record<DictionaryId, DownloadedDictMeta>>>(
    () => getDownloadedDictionariesMeta()
  );
  const [busyDictId, setBusyDictId] = useState<DictionaryId | null>(null);
  const [downloadPct, setDownloadPct] = useState(0);
  const [studyMeta, setStudyMeta] = useState<Partial<Record<StudyPackId, DownloadedStudyMeta>>>(
    () => getDownloadedStudyMeta()
  );
  const [busyStudyId, setBusyStudyId] = useState<StudyPackId | null>(null);
  const [studyDlPct, setStudyDlPct] = useState(0);
  const [dlMessage, setDlMessage] = useState('');

  const activeBook = getBookById(selectedBookId);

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
    setTokensError('');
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
      .catch((err: any) => {
        if (cancelled) return;
        setTokens([]);
        setTokensError(err?.message || 'Could not load Strong’s data.');
      })
      .finally(() => {
        if (!cancelled) setTokensLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBookId, selectedChapter, selectedVerseNum, tokensRetryTick]);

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

  const handleDownloadStudyPack = async (id: StudyPackId) => {
    const info = STUDY_PACKS.find((p) => p.id === id);
    setBusyStudyId(id);
    setStudyDlPct(0);
    setDlMessage(`Downloading ${info?.shortLabel || id}…`);
    try {
      const meta = await downloadStudyPack(id, (pct) => setStudyDlPct(pct));
      setStudyMeta((prev) => ({ ...prev, [id]: meta }));
      setDlMessage(`${info?.shortLabel || id} ready offline (${formatPackSize(meta.sizeBytes)}).`);
    } catch (err: any) {
      setDlMessage(err?.message || `Failed to download ${info?.shortLabel || id}.`);
    } finally {
      setBusyStudyId(null);
      setStudyDlPct(0);
    }
  };

  const handleRemoveStudyPack = async (id: StudyPackId) => {
    const info = STUDY_PACKS.find((p) => p.id === id);
    await removeStudyPack(id);
    setStudyMeta(getDownloadedStudyMeta());
    setDlMessage(`Removed offline ${info?.shortLabel || id}.`);
  };

  const currentDictInfo = DICTIONARIES.find((d) => d.id === activeDict) || DICTIONARIES[0];

  return (
    <div className="min-h-full bg-background flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-background/92 backdrop-blur-md border-b border-border/50">
        {!embedded && (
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
                ? 'Study'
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
        )}
        {isGlobal && (
          <div
            className={cn(
              'max-w-xl mx-auto px-4 flex items-center gap-1.5',
              embedded ? 'py-2' : 'pb-2.5'
            )}
          >
            <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'study', label: 'Words', Icon: BookOpen },
                  { id: 'maps', label: 'Maps', Icon: MapPin },
                  { id: 'timeline', label: 'Timeline', Icon: Clock },
                  { id: 'crossrefs', label: 'Cross-Refs', Icon: GitFork },
                  { id: 'adams', label: 'Adams', Icon: ScrollText },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setActiveTab(id);
                    setShowVersePicker(false);
                  }}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors shrink-0',
                    activeTab === id
                      ? 'bg-foreground text-background'
                      : 'bg-surface-low text-foreground hover:bg-surface-mid'
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
            {embedded && (
              <button
                type="button"
                onClick={() => setShowDownloads((v) => !v)}
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors',
                  showDownloads
                    ? 'bg-secondary text-secondary-foreground'
                    : 'bg-surface-low hover:bg-surface-mid text-foreground'
                )}
                title="Offline downloads"
                aria-label="Offline downloads"
              >
                <Download className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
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
            <div className="px-4 py-2 bg-surface-low/50">
              <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Maps, Timeline &amp; Cross-References
              </p>
            </div>
            {STUDY_PACKS.map((p) => {
              const meta = studyMeta[p.id];
              const isBusy = busyStudyId === p.id;
              return (
                <div key={p.id} className="px-4 py-3 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate">{p.name}</p>
                      <p className="text-[11px] text-muted-foreground truncate">
                        {meta
                          ? `Downloaded · ${meta.itemCount.toLocaleString()} items · ${formatPackSize(meta.sizeBytes)}`
                          : `~${formatPackSize(p.expectedBytes)} · ${p.description}`}
                      </p>
                    </div>
                    {isBusy ? (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground shrink-0 tabular-nums">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        {studyDlPct}%
                      </span>
                    ) : meta ? (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                          <Check className="w-3 h-3" />
                          Ready
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleRemoveStudyPack(p.id)}
                          className="w-7 h-7 rounded-full bg-surface-low hover:bg-destructive/15 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                          title={`Delete ${p.shortLabel}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyStudyId !== null}
                        onClick={() => void handleDownloadStudyPack(p.id)}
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
                        style={{ width: `${Math.max(4, studyDlPct)}%` }}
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

        {/* Maps / Timeline / Cross-References Tabs (global study mode) */}
        {isGlobal && activeTab === 'maps' && (
          <BibleMapsTab
            hasActiveNote={hasActiveNote}
            isFullDownloaded={Boolean(studyMeta.places)}
            isDownloading={busyStudyId === 'places'}
            downloadPct={studyDlPct}
            onDownloadFull={() => void handleDownloadStudyPack('places')}
            onInsertPlace={(place) => {
              if (!onInsertDefinition) return;
              onInsertDefinition({
                topic: place.name,
                source: 'Atlas',
                text: [place.comment, place.summary].filter(Boolean).join(' — '),
              });
            }}
          />
        )}

        {isGlobal && activeTab === 'timeline' && (
          <BibleTimelineTab
            isFullDownloaded={Boolean(studyMeta.timeline)}
            isDownloading={busyStudyId === 'timeline'}
            downloadPct={studyDlPct}
            onDownloadFull={() => void handleDownloadStudyPack('timeline')}
            onOpenVerse={onOpenVerse}
          />
        )}

        {isGlobal && activeTab === 'crossrefs' && (
          <>
            <CrossReferencesTab
              bookId={selectedBookId}
              chapter={selectedChapter}
              verse={selectedVerseNum}
              version={initialVerse?.version || 'NKJV'}
              isDownloaded={Boolean(studyMeta.crossrefs)}
              isDownloading={busyStudyId === 'crossrefs'}
              downloadPct={studyDlPct}
              hasActiveNote={hasActiveNote}
              onDownload={() => void handleDownloadStudyPack('crossrefs')}
              onOpenPicker={() => setShowVersePicker(true)}
              onOpenVerse={onOpenVerse}
              onInsertCrossRef={(refText, quoteText) => {
                if (!onInsertDefinition) return;
                onInsertDefinition({
                  topic: `${activeBook.name} ${selectedChapter}:${selectedVerseNum} → ${refText}`,
                  source: initialVerse?.version || 'Cross-Ref',
                  text: quoteText ? `“${quoteText}”` : `Cross-reference to ${refText}`,
                });
              }}
            />
            {showVersePicker && (
              <BibleReferencePicker
                bookId={selectedBookId}
                chapter={selectedChapter}
                verse={selectedVerseNum}
                onSelect={(bId, ch, vNum) => {
                  setSelectedBookId(bId);
                  setSelectedChapter(ch);
                  setSelectedVerseNum(vNum);
                  setShowVersePicker(false);
                }}
                onClose={() => setShowVersePicker(false)}
              />
            )}
          </>
        )}

        {isGlobal && activeTab === 'adams' && <AdamsChartTab />}

        {(!isGlobal || activeTab === 'study') && (
          <>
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

          {/* App's Stepped Reference Picker (Book → Ch → Verse) */}
          {isGlobal && showVersePicker && (
            <BibleReferencePicker
              bookId={selectedBookId}
              chapter={selectedChapter}
              verse={selectedVerseNum}
              onSelect={(bId, ch, vNum) => {
                setSelectedBookId(bId);
                setSelectedChapter(ch);
                setSelectedVerseNum(vNum);
                setActiveTerm('');
                setShowVersePicker(false);
              }}
              onClose={() => setShowVersePicker(false)}
            />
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
          ) : tokensError ? (
            <div className="flex items-center justify-between gap-3 py-1">
              <p className="text-xs text-muted-foreground leading-relaxed">{tokensError}</p>
              <button
                type="button"
                onClick={() => setTokensRetryTick((t) => t + 1)}
                className="px-3 py-1 rounded-full bg-secondary text-secondary-foreground text-[11px] font-bold shrink-0"
              >
                Retry
              </button>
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
          </>
        )}
      </main>
    </div>
  );
}
