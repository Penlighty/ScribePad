import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Compass,
  FolderDown,
  Loader2,
  Package,
  X,
} from 'lucide-react';
import { getBookById } from '@/services/bible';
import { BibleReferencePicker } from '@/components/BibleReferencePicker';
import { StudyPassageView } from '@/components/StudyPassageView';
import { ExploreTool, StudyExploreView } from '@/components/StudyExploreView';
import { StudyLibrarySheet } from '@/components/StudyLibrarySheet';
import { CircleBackButton } from '@/components/ui/BackButton';
import {
  type DictionaryId,
  downloadDictionary,
  type DownloadedDictMeta,
  formatDictSize,
  getDownloadedDictionariesMeta,
  removeDictionary,
} from '@/services/dictionary';
import {
  type BiblicalEraId,
  dismissStudyPrompt,
  type DownloadedStudyMeta,
  downloadStudyPack,
  formatPackSize,
  getDownloadedStudyMeta,
  getRecentStudyItems,
  isStudyPromptDismissed,
  type RecentStudyItem,
  recordRecentStudyItem,
  removeStudyPack,
  STUDY_PACKS,
  type StudyPackId,
} from '@/services/study-data';
import {
  downloadTopicsPack,
  type DownloadedTopicsMeta,
  getDownloadedTopicsMeta,
  NAVES_EXPECTED_BYTES,
  removeTopicsPack,
} from '@/services/topical';
import {
  type CommentaryId,
  downloadCommentary,
  type DownloadedCommentaryMeta,
  formatCommentarySize,
  getActiveCommentaryId,
  getCommentaryInfo,
  getDownloadedCommentariesMeta,
  removeCommentary,
  setActiveCommentaryId,
} from '@/services/commentaries';
import { type AdamsOfflineMeta, getAdamsOfflineMeta } from '@/services/adams-chart';
import { SermonNote, type StudyPassageLayout } from '@/types';
import { cn } from '@/lib/utils';

type StudyHubMode = 'passage' | 'explore';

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
  studyLayout?: StudyPassageLayout;
  allNotes?: SermonNote[];
  activeNoteTitle?: string | null;
  onBack: () => void;
  onOpenVerse?: (target: { bookId: number; chapter: number; verse: number }) => void;
  onOpenNote?: (noteId: string, anchorId?: string) => void;
  onOpenActiveNote?: () => void;
  onInsertDefinition?: (payload: { topic: string; source: string; text: string; passageLabel?: string }) => string | void;
}

export function DictionaryPage({
  initialVerse,
  mode = 'global',
  embedded = false,
  studyLayout = 'stack',
  allNotes = [],
  activeNoteTitle = null,
  onBack,
  onOpenVerse,
  onOpenNote,
  onOpenActiveNote,
  onInsertDefinition,
}: DictionaryPageProps) {
  const isGlobal = mode === 'global';

  // Top-level mode: This Passage vs Explore (defaults to This Passage for zero-friction study)
  const [hubMode, setHubMode] = useState<StudyHubMode>('passage');
  const [exploreTool, setExploreTool] = useState<ExploreTool>('home');
  const [atlasTargetPlace, setAtlasTargetPlace] = useState<string | null>(null);
  const [timelineTargetEra, setTimelineTargetEra] = useState<BiblicalEraId | 'all'>('all');
  const [exploreSearchTerm, setExploreSearchTerm] = useState('');

  // Shared Passage state driving Meaning, Related Verses, Places, People & When
  const [selectedBookId, setSelectedBookId] = useState<number>(initialVerse?.bookId || 43);
  const [selectedChapter, setSelectedChapter] = useState<number>(initialVerse?.chapter || 3);
  const [selectedVerseNum, setSelectedVerseNum] = useState<number>(initialVerse?.verse || 16);
  const [showVersePicker, setShowVersePicker] = useState(false);

  // Sync initialVerse when passed from Bible reader
  useEffect(() => {
    if (!initialVerse) return;
    setSelectedBookId(initialVerse.bookId);
    setSelectedChapter(initialVerse.chapter);
    setSelectedVerseNum(initialVerse.verse);
  }, [initialVerse?.bookId, initialVerse?.chapter, initialVerse?.verse]);

  // Recent study history
  const [recentItems, setRecentItems] = useState<RecentStudyItem[]>(() => getRecentStudyItems());

  const handleRecordRecent = useCallback((item: Omit<RecentStudyItem, 'ts'>) => {
    setRecentItems(recordRecentStudyItem(item));
  }, []);

  // Record current passage cleanly when changed
  useEffect(() => {
    const b = getBookById(selectedBookId);
    setRecentItems(
      recordRecentStudyItem({
        id: `passage:${selectedBookId}:${selectedChapter}:${selectedVerseNum}`,
        kind: 'passage',
        label: `${b.name} ${selectedChapter}:${selectedVerseNum}`,
        sublabel: 'Passage',
        bookId: selectedBookId,
        chapter: selectedChapter,
        verse: selectedVerseNum,
      })
    );
  }, [selectedBookId, selectedChapter, selectedVerseNum]);

  // Offline Library & Download manager state
  const [showLibrary, setShowLibrary] = useState(false);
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

  const [topicsMeta, setTopicsMeta] = useState<DownloadedTopicsMeta | null>(
    () => getDownloadedTopicsMeta()
  );
  const [busyTopics, setBusyTopics] = useState(false);
  const [topicsPct, setTopicsPct] = useState(0);

  const [activeCommentaryId, setSelectedCommentaryId] = useState<CommentaryId>(() =>
    getActiveCommentaryId()
  );
  const [commentaryMeta, setCommentaryMeta] = useState<
    Partial<Record<CommentaryId, DownloadedCommentaryMeta>>
  >(() => getDownloadedCommentariesMeta());
  const [busyCommentaryId, setBusyCommentaryId] = useState<CommentaryId | null>(null);
  const [commentaryPct, setCommentaryPct] = useState(0);

  const [adamsMeta, setAdamsMeta] = useState<AdamsOfflineMeta | null>(() => getAdamsOfflineMeta());
  const [dlMessage, setDlMessage] = useState('');

  // First-run non-blocking offline pack banner state
  const [promptDismissed, setPromptDismissed] = useState<boolean>(() => isStudyPromptDismissed());
  const [bundleDownloading, setBundleDownloading] = useState(false);

  // Subtle confirmation toast when saving any study snippet to a Note
  const [savedToast, setSavedToast] = useState<string | null>(null);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const subHeaderRef = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    const hdr = subHeaderRef.current;
    if (!root || !hdr) return;
    const syncTop = () => {
      const h = hdr.getBoundingClientRect().height;
      if (h > 0) {
        root.style.setProperty('--study-sticky-top', `${Math.round(h)}px`);
      }
    };
    syncTop();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(syncTop);
      ro.observe(hdr);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', syncTop);
    return () => window.removeEventListener('resize', syncTop);
  }, [embedded]);

  const activeBook = getBookById(selectedBookId);
  const version = initialVerse?.version || 'NKJV';

  // Register Android hardware back button
  useEffect(() => {
    const onBackEvt = (e: Event) => {
      e.preventDefault();
      if (showVersePicker) {
        setShowVersePicker(false);
      } else if (showLibrary) {
        setShowLibrary(false);
      } else if (hubMode === 'explore' && exploreTool !== 'home') {
        setExploreTool('home');
      } else if (hubMode === 'explore') {
        setHubMode('passage');
      } else {
        onBack();
      }
    };
    window.addEventListener('scribepad-back', onBackEvt);
    return () => window.removeEventListener('scribepad-back', onBackEvt);
  }, [showVersePicker, showLibrary, hubMode, exploreTool, onBack]);

  // Download handlers
  const handleDownloadDict = async (id: DictionaryId) => {
    setBusyDictId(id);
    setDownloadPct(0);
    setDlMessage(`Downloading ${id}…`);
    try {
      const meta = await downloadDictionary(id, (pct) => setDownloadPct(pct));
      setDownloadedMeta((prev) => ({ ...prev, [id]: meta }));
      setDlMessage(`Ready offline (${formatDictSize(meta.sizeBytes)}).`);
    } catch (err: any) {
      setDlMessage(err?.message || `Download failed.`);
    } finally {
      setBusyDictId(null);
      setDownloadPct(0);
    }
  };

  const handleRemoveDict = async (id: DictionaryId) => {
    await removeDictionary(id);
    setDownloadedMeta(getDownloadedDictionariesMeta());
    setDlMessage('Removed offline lexicon.');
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
    setDlMessage(`Removed ${info?.shortLabel || id}.`);
  };

  const handleDownloadTopics = async () => {
    setBusyTopics(true);
    setTopicsPct(0);
    setDlMessage('Downloading Nave’s Topical Bible…');
    try {
      const meta = await downloadTopicsPack((pct) => setTopicsPct(pct));
      setTopicsMeta(meta);
      setDlMessage(`Topics ready offline (${meta.topicCount.toLocaleString()} topics).`);
    } catch (err: any) {
      setDlMessage(err?.message || 'Failed to download topics.');
    } finally {
      setBusyTopics(false);
      setTopicsPct(0);
    }
  };

  const handleRemoveTopics = async () => {
    await removeTopicsPack();
    setTopicsMeta(null);
    setDlMessage('Removed offline topics.');
  };

  const handleChangeCommentary = (id: CommentaryId) => {
    setSelectedCommentaryId(id);
    setActiveCommentaryId(id);
  };

  const handleDownloadCommentary = async (id: CommentaryId) => {
    const info = getCommentaryInfo(id);
    setBusyCommentaryId(id);
    setCommentaryPct(0);
    setDlMessage(`Downloading ${info.shortLabel}…`);
    try {
      const meta = await downloadCommentary(id, (pct) => setCommentaryPct(pct));
      setCommentaryMeta((prev) => ({ ...prev, [id]: meta }));
      setDlMessage(`${info.shortLabel} ready offline (${formatCommentarySize(meta.sizeBytes)}).`);
    } catch (err: any) {
      setDlMessage(err?.message || `Failed to download ${info.shortLabel}.`);
    } finally {
      setBusyCommentaryId(null);
      setCommentaryPct(0);
    }
  };

  const handleRemoveCommentary = async (id: CommentaryId) => {
    const info = getCommentaryInfo(id);
    await removeCommentary(id);
    setCommentaryMeta(getDownloadedCommentariesMeta());
    setDlMessage(`Removed ${info.shortLabel}.`);
  };

  const handleDownloadCompleteBundle = async () => {
    setBundleDownloading(true);
    dismissStudyPrompt();
    setPromptDismissed(true);
    try {
      for (const pack of STUDY_PACKS) {
        if (!studyMeta[pack.id]) {
          await handleDownloadStudyPack(pack.id);
        }
      }
      if (!topicsMeta) {
        await handleDownloadTopics();
      }
      setDlMessage('Complete Study Pack downloaded for offline study.');
    } finally {
      setBundleDownloading(false);
    }
  };

  const handleSaveToNote = (payload: { topic: string; source: string; text: string }) => {
    const passageLabel = `${activeBook.name} ${selectedChapter}:${selectedVerseNum}`;
    const returnedTitle = onInsertDefinition?.({ ...payload, passageLabel });
    const label =
      typeof returnedTitle === 'string' && returnedTitle
        ? `Saved to "${returnedTitle}"`
        : activeNoteTitle
          ? `Added to "${activeNoteTitle}"`
          : 'Saved to study note';
    setSavedToast(label);
    window.setTimeout(() => {
      setSavedToast((prev) => (prev === label ? null : prev));
    }, 4000);
  };

  const downloadedCount =
    Object.keys(studyMeta).length +
    Object.keys(downloadedMeta).length +
    Object.keys(commentaryMeta).length +
    (topicsMeta ? 1 : 0) +
    (adamsMeta ? 1 : 0);

  const missingCoreBundle =
    !studyMeta.crossrefs || !studyMeta.places || !studyMeta.timeline || !studyMeta.chapters || !topicsMeta;
  const missingBundleBytes =
    STUDY_PACKS.reduce((sum, pack) => sum + (studyMeta[pack.id] ? 0 : pack.expectedBytes), 0) +
    (topicsMeta ? 0 : NAVES_EXPECTED_BYTES);
  const anyDownloading =
    bundleDownloading ||
    busyDictId !== null ||
    busyStudyId !== null ||
    busyTopics ||
    busyCommentaryId !== null;

  // Keyboard arrow navigation for top mode tablist (per Modern Web Guidance)
  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      setHubMode((prev) => (prev === 'passage' ? 'explore' : 'passage'));
      setShowLibrary(false);
    }
  };

  return (
    <div ref={rootRef} className="min-h-full bg-background flex flex-col">
      {/* Compact Single-Row Sub-Header */}
      <header ref={subHeaderRef} className="sticky top-0 z-20 bg-background/92 backdrop-blur-md border-b border-border/50">
        {!embedded ? (
          <div className="max-w-xl mx-auto px-4 h-13 flex items-center justify-between gap-2 py-2">
            <CircleBackButton onClick={onBack} ariaLabel="Back" size="sm" />
            <h1 className="text-sm font-extrabold tracking-tight truncate">
              {activeBook.name} {selectedChapter}:{selectedVerseNum}
            </h1>
            <button
              type="button"
              onClick={() => setShowLibrary((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-[11px] font-bold transition-colors shrink-0',
                showLibrary
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-surface-low hover:bg-surface-mid text-foreground'
              )}
              aria-label="Offline Study Library"
            >
              {anyDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FolderDown className="w-3.5 h-3.5" />
              )}
              <span>Library</span>
            </button>
          </div>
        ) : (
          <div className="max-w-xl mx-auto px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
            {/* Clean 2-tab segmented control: This Passage | Explore */}
            <div
              role="tablist"
              aria-label="Study mode"
              onKeyDown={handleTabKeyDown}
              className="inline-flex items-center gap-0.5 sm:gap-1 bg-surface-low p-0.5 rounded-full max-w-full"
            >
              <button
                type="button"
                role="tab"
                id="study-tab-passage"
                aria-selected={hubMode === 'passage' && !showLibrary}
                onClick={() => {
                  setHubMode('passage');
                  setShowLibrary(false);
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors',
                  hubMode === 'passage' && !showLibrary
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>This Passage</span>
              </button>

              <button
                type="button"
                role="tab"
                id="study-tab-explore"
                aria-selected={hubMode === 'explore' && !showLibrary}
                onClick={() => {
                  setHubMode('explore');
                  setShowLibrary(false);
                }}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition-colors',
                  hubMode === 'explore' && !showLibrary
                    ? 'bg-card text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <Compass className="w-3.5 h-3.5 shrink-0" />
                <span>Explore</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setShowLibrary((v) => !v)}
              className={cn(
                'inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors shrink-0 ml-auto',
                showLibrary
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-surface-low hover:bg-surface-mid text-foreground'
              )}
              title="Offline Study Library"
              aria-label="Open offline Study Library"
            >
              {anyDownloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              ) : (
                <FolderDown className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>Library</span>
              {downloadedCount > 0 && !anyDownloading && (
                <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-[10px]">
                  {downloadedCount}
                </span>
              )}
            </button>
          </div>
        )}
      </header>

      <main className="w-full max-w-xl mx-auto px-4 pt-4 pb-3 space-y-3.5 flex-1 flex flex-col">
        {/* Non-blocking One-Time Study Pack Offline Prompt */}
        {!showLibrary && !promptDismissed && missingCoreBundle && (
          <section
            aria-label="Offline Study Pack offer"
            className="rounded-2xl bg-card border border-border/60 px-4 py-3 flex items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl btn-honey flex items-center justify-center shrink-0 mt-0.5">
                <Package className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <p className="text-xs font-extrabold">Take Study offline (~{formatPackSize(missingBundleBytes)})</p>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  Save Maps, Timeline, People, Topics &amp; Related Verses for any time.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  dismissStudyPrompt();
                  setPromptDismissed(true);
                }}
                className="px-2.5 py-1.5 rounded-full text-[11px] font-bold text-muted-foreground hover:text-foreground"
              >
                Later
              </button>
              <button
                type="button"
                disabled={anyDownloading}
                onClick={() => void handleDownloadCompleteBundle()}
                className="px-3 py-1.5 rounded-full btn-honey text-[11px] font-bold disabled:opacity-60"
              >
                {bundleDownloading ? `${studyDlPct || topicsPct}%` : 'Get Pack'}
              </button>
            </div>
          </section>
        )}

        {/* Unified Offline Study Library View */}
        {showLibrary ? (
          <StudyLibrarySheet
            downloadedMeta={downloadedMeta}
            studyMeta={studyMeta}
            topicsMeta={topicsMeta}
            commentaryMeta={commentaryMeta}
            adamsMeta={adamsMeta}
            busyDictId={busyDictId}
            downloadPct={downloadPct}
            busyStudyId={busyStudyId}
            studyDlPct={studyDlPct}
            busyTopics={busyTopics}
            topicsPct={topicsPct}
            busyCommentaryId={busyCommentaryId}
            commentaryPct={commentaryPct}
            dlMessage={dlMessage}
            onDownloadDict={(id) => void handleDownloadDict(id)}
            onRemoveDict={(id) => void handleRemoveDict(id)}
            onDownloadStudyPack={handleDownloadStudyPack}
            onRemoveStudyPack={(id) => void handleRemoveStudyPack(id)}
            onDownloadTopics={handleDownloadTopics}
            onRemoveTopics={() => void handleRemoveTopics()}
            onDownloadCommentary={handleDownloadCommentary}
            onRemoveCommentary={(id) => void handleRemoveCommentary(id)}
            onDownloadBundle={handleDownloadCompleteBundle}
            onAdamsMetaChange={setAdamsMeta}
            onClose={() => setShowLibrary(false)}
          />
        ) : !isGlobal || hubMode === 'passage' ? (
          <div
            role="tabpanel"
            aria-labelledby={isGlobal ? 'study-tab-passage' : undefined}
            className="flex-1 flex flex-col"
          >
            <StudyPassageView
              bookId={selectedBookId}
              chapter={selectedChapter}
              verse={selectedVerseNum}
              version={version}
              initialText={
                selectedBookId === initialVerse?.bookId &&
                selectedChapter === initialVerse?.chapter &&
                selectedVerseNum === initialVerse?.verse
                  ? initialVerse?.text
                  : ''
              }
              allowPicker
              studyLayout={studyLayout}
              allNotes={allNotes}
              downloadedDictMeta={downloadedMeta}
              studyMeta={studyMeta}
              commentaryMeta={commentaryMeta}
              activeCommentaryId={activeCommentaryId}
              busyStudyId={busyStudyId}
              studyDlPct={studyDlPct}
              onChangePassage={(bId, ch, vNum) => {
                setSelectedBookId(bId);
                setSelectedChapter(ch);
                setSelectedVerseNum(vNum);
              }}
              onOpenPicker={() => setShowVersePicker(true)}
              onOpenVerse={onOpenVerse}
              onOpenNote={onOpenNote}
              onSaveToNote={handleSaveToNote}
              onDownloadStudyPack={(id) => void handleDownloadStudyPack(id)}
              onChangeCommentary={handleChangeCommentary}
              onOpenCommentariesExplorer={
                isGlobal
                  ? (id) => {
                      handleChangeCommentary(id);
                      setHubMode('explore');
                      setExploreTool('commentaries');
                    }
                  : undefined
              }
              onOpenAtlasAtPlace={(placeName) => {
                setAtlasTargetPlace(placeName);
                setHubMode('explore');
                setExploreTool('atlas');
              }}
              onOpenTimelineAtEra={(eraId) => {
                setTimelineTargetEra(eraId);
                setHubMode('explore');
                setExploreTool('timeline');
              }}
              onExploreTopicOrWord={(term) => {
                setExploreSearchTerm(term);
                setHubMode('explore');
                setExploreTool('words_topics');
              }}
            />
          </div>
        ) : (
          <div role="tabpanel" aria-labelledby="study-tab-explore">
            <StudyExploreView
              activeTool={exploreTool}
              atlasTargetPlace={atlasTargetPlace}
              timelineTargetEra={timelineTargetEra}
              initialSearchTerm={exploreSearchTerm}
              bookId={selectedBookId}
              chapter={selectedChapter}
              verse={selectedVerseNum}
              version={version}
              recentItems={recentItems}
              downloadedDictMeta={downloadedMeta}
              studyMeta={studyMeta}
              topicsMeta={topicsMeta}
              commentaryMeta={commentaryMeta}
              activeCommentaryId={activeCommentaryId}
              busyDictId={busyDictId}
              downloadPct={downloadPct}
              busyStudyId={busyStudyId}
              studyDlPct={studyDlPct}
              busyTopics={busyTopics}
              topicsPct={topicsPct}
              busyCommentaryId={busyCommentaryId}
              commentaryPct={commentaryPct}
              onSelectTool={(t) => {
                setExploreTool(t);
                if (t === 'home') {
                  setAtlasTargetPlace(null);
                  setTimelineTargetEra('all');
                  setExploreSearchTerm('');
                }
              }}
              onSelectRecent={(item) => {
                if (item.bookId && item.chapter) {
                  setSelectedBookId(item.bookId);
                  setSelectedChapter(item.chapter);
                  setSelectedVerseNum(item.verse || 1);
                  if (item.kind === 'commentary') {
                    if (item.commentaryId) {
                      handleChangeCommentary(item.commentaryId as CommentaryId);
                    }
                    setHubMode('explore');
                    setExploreTool('commentaries');
                  } else {
                    setHubMode('passage');
                  }
                }
              }}
              onRecordRecent={handleRecordRecent}
              onDownloadDict={(id) => void handleDownloadDict(id)}
              onDownloadStudyPack={(id) => void handleDownloadStudyPack(id)}
              onDownloadTopics={() => void handleDownloadTopics()}
              onChangeCommentary={handleChangeCommentary}
              onDownloadCommentary={(id) => void handleDownloadCommentary(id)}
              onOpenVerse={onOpenVerse}
              onSaveToNote={handleSaveToNote}
            />
          </div>
        )}
      </main>

      {/* Stepped Reference Picker Modal (shared across Study) */}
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

      {/* Non-intrusive confirmation toast when saving to Notes */}
      {savedToast && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 px-3.5 py-2 rounded-full bg-secondary text-secondary-foreground shadow-lg flex items-center gap-2.5 text-xs font-bold max-w-[92vw]">
          <span className="truncate">{savedToast}</span>
          {onOpenActiveNote && (
            <button
              type="button"
              onClick={() => {
                setSavedToast(null);
                onOpenActiveNote();
              }}
              className="px-2.5 py-0.5 rounded-full bg-primary text-primary-foreground text-[11px] font-extrabold shrink-0"
            >
              Open Note
            </button>
          )}
          <button
            type="button"
            onClick={() => setSavedToast(null)}
            className="opacity-70 hover:opacity-100"
            aria-label="Dismiss notice"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
