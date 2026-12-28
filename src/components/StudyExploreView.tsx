import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookMarked,
  BookOpen,
  ChevronDown,
  Clock,
  Compass,
  Download,
  History,
  Languages,
  Loader2,
  MapPin,
  ScrollText,
  Search,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { fetchChapter, getBookById } from '@/services/bible';
import {
  DICTIONARIES,
  type DictionaryEntry,
  type DictionaryId,
  type DownloadedDictMeta,
  formatDictSize,
  lookupDictionary,
} from '@/services/dictionary';
import {
  type BiblicalEraId,
  type BiblicalPerson,
  type DownloadedStudyMeta,
  type RecentStudyItem,
  searchPeople,
  type StudyPackId,
} from '@/services/study-data';
import {
  type BibleTopicEntry,
  type DownloadedTopicsMeta,
  NAVES_EXPECTED_BYTES,
  searchTopics,
  type TopicReference,
} from '@/services/topical';
import { BibleMapsTab } from '@/components/BibleMapsTab';
import { BibleTimelineTab } from '@/components/BibleTimelineTab';
import { BibleArcDiagram } from '@/components/BibleArcDiagram';
import { BibleCommentariesTab } from '@/components/BibleCommentariesTab';
import {
  type CommentaryId,
  type DownloadedCommentaryMeta,
} from '@/services/commentaries';
import { AppSelect } from '@/components/ui/AppSelect';
import { CircleBackButton } from '@/components/ui/BackButton';
import { cn } from '@/lib/utils';

const AdamsChartTab = lazy(() =>
  import('@/components/AdamsChartTab').then((m) => ({ default: m.AdamsChartTab }))
);

export type ExploreTool = 'home' | 'commentaries' | 'words_topics' | 'atlas' | 'timeline' | 'charts';
export type SearchScope = 'words' | 'topics' | 'people';

interface StudyExploreViewProps {
  activeTool: ExploreTool;
  atlasTargetPlace?: string | null;
  timelineTargetEra?: BiblicalEraId | 'all';
  initialSearchTerm?: string;
  bookId: number;
  chapter: number;
  verse?: number;
  version: string;
  recentItems: RecentStudyItem[];
  downloadedDictMeta: Partial<Record<DictionaryId, DownloadedDictMeta>>;
  studyMeta: Partial<Record<StudyPackId, DownloadedStudyMeta>>;
  topicsMeta: DownloadedTopicsMeta | null;
  commentaryMeta: Partial<Record<CommentaryId, DownloadedCommentaryMeta>>;
  activeCommentaryId: CommentaryId;
  busyDictId: DictionaryId | null;
  downloadPct: number;
  busyStudyId: StudyPackId | null;
  studyDlPct: number;
  busyTopics: boolean;
  topicsPct: number;
  busyCommentaryId: CommentaryId | null;
  commentaryPct: number;
  onSelectTool: (tool: ExploreTool) => void;
  onSelectRecent: (item: RecentStudyItem) => void;
  onRecordRecent: (item: Omit<RecentStudyItem, 'ts'>) => void;
  onDownloadDict: (id: DictionaryId) => void;
  onDownloadStudyPack: (id: StudyPackId) => void;
  onDownloadTopics: () => void;
  onChangeCommentary: (id: CommentaryId) => void;
  onDownloadCommentary: (id: CommentaryId) => void;
  onOpenVerse?: (target: { bookId: number; chapter: number; verse: number }) => void;
  onSaveToNote: (payload: { topic: string; source: string; text: string }) => void;
}

const STARTER_SEARCH_CHIPS = [
  { label: 'Love', scope: 'topics' as SearchScope },
  { label: 'G26', scope: 'words' as SearchScope },
  { label: 'H2617', scope: 'words' as SearchScope },
  { label: 'Grace', scope: 'topics' as SearchScope },
  { label: 'Forgiveness', scope: 'topics' as SearchScope },
  { label: 'Nicodemus', scope: 'people' as SearchScope },
  { label: 'Covenant', scope: 'topics' as SearchScope },
];

export function StudyExploreView({
  activeTool,
  atlasTargetPlace = null,
  timelineTargetEra = 'all',
  initialSearchTerm = '',
  bookId,
  chapter,
  verse = 1,
  version,
  recentItems,
  downloadedDictMeta,
  studyMeta,
  topicsMeta,
  commentaryMeta,
  activeCommentaryId,
  busyDictId,
  downloadPct,
  busyStudyId,
  studyDlPct,
  busyTopics,
  topicsPct,
  busyCommentaryId,
  commentaryPct,
  onSelectTool,
  onSelectRecent,
  onRecordRecent,
  onDownloadDict,
  onDownloadStudyPack,
  onDownloadTopics,
  onChangeCommentary,
  onDownloadCommentary,
  onOpenVerse,
  onSaveToNote,
}: StudyExploreViewProps) {
  const [chartTab, setChartTab] = useState<'arc' | 'adams'>('arc');
  const [searchScope, setSearchScope] = useState<SearchScope>('topics');
  const [query, setQuery] = useState(initialSearchTerm);
  const [activeTerm, setActiveTerm] = useState(initialSearchTerm);

  // Word lexicon state
  const lexicons = useMemo(() => DICTIONARIES.filter((d) => d.isLexicon), []);
  const eastonInfo = useMemo(() => DICTIONARIES.find((d) => d.id === 'EASTON')!, []);
  const [activeDict, setActiveDict] = useState<DictionaryId>('BDBT');
  const [wordEntries, setWordEntries] = useState<DictionaryEntry[]>([]);
  const [wordFromOffline, setWordFromOffline] = useState(false);
  const [wordLoading, setWordLoading] = useState(false);
  const [wordError, setWordError] = useState('');

  // Topics state
  const [topics, setTopics] = useState<BibleTopicEntry[]>([]);
  const [topicsLoading, setTopicsLoading] = useState(false);
  const [expandedTopics, setExpandedTopics] = useState<Record<string, boolean>>({});
  const [expandedTopicRefs, setExpandedTopicRefs] = useState<Record<string, boolean>>({});
  const [expandedRefQuote, setExpandedRefQuote] = useState<Record<string, string>>({});
  const [activeTopicRefKey, setActiveTopicRefKey] = useState<string | null>(null);
  const [refLoading, setRefLoading] = useState(false);
  const chapterCacheRef = useRef<Map<string, Record<number, string>>>(new Map());

  // People & Bible Dictionary (Easton's) state
  const [peopleList, setPeopleList] = useState<BiblicalPerson[]>([]);
  const [peopleFullPack, setPeopleFullPack] = useState(false);
  const [eastonEntries, setEastonEntries] = useState<DictionaryEntry[]>([]);
  const [peopleLoading, setPeopleLoading] = useState(false);

  const runSearch = useCallback(
    async (term: string, scope: SearchScope, dictOverride?: DictionaryId) => {
      const clean = term.trim();
      setActiveTerm(clean);

      if (scope === 'words') {
        if (!clean) {
          setWordEntries([]);
          setWordError('');
          return;
        }
        const dictId = dictOverride || activeDict;
        setWordLoading(true);
        setWordError('');
        try {
          const res = await lookupDictionary(dictId, clean);
          setWordEntries(res.entries);
          setWordFromOffline(res.fromOffline);
          if (res.entries.length === 0) {
            setWordError(`No lexicon entries found for "${clean}". Try Strong’s G26 or Hebrew H157.`);
          } else {
            onRecordRecent({
              id: `word:${clean.toLowerCase()}`,
              kind: 'word',
              label: res.entries[0]?.topic || clean,
              sublabel: lexicons.find((d) => d.id === dictId)?.shortLabel,
              query: clean,
            });
          }
        } catch (err: any) {
          setWordEntries([]);
          setWordError(err?.message || 'Could not look up word.');
        } finally {
          setWordLoading(false);
        }
      } else if (scope === 'topics') {
        setTopicsLoading(true);
        try {
          const res = await searchTopics(clean);
          setTopics(res.topics);
          if (clean && res.topics[0]) {
            onRecordRecent({
              id: `topic:${res.topics[0].id}`,
              kind: 'topic',
              label: res.topics[0].title,
              sublabel: 'Topic',
              query: res.topics[0].title,
            });
          }
        } finally {
          setTopicsLoading(false);
        }
      } else {
        setPeopleLoading(true);
        try {
          const pRes = await searchPeople(clean);
          setPeopleList(pRes.people);
          setPeopleFullPack(pRes.isFullPack);
          if (clean && downloadedDictMeta.EASTON) {
            const eRes = await lookupDictionary('EASTON', clean);
            setEastonEntries(eRes.entries.slice(0, 20));
          } else {
            setEastonEntries([]);
          }
          if (clean && pRes.people[0]) {
            onRecordRecent({
              id: `person:${pRes.people[0].id}`,
              kind: 'person',
              label: pRes.people[0].name,
              sublabel: 'Bible Person',
              query: pRes.people[0].name,
            });
          }
        } finally {
          setPeopleLoading(false);
        }
      }
    },
    [activeDict, downloadedDictMeta.EASTON, lexicons, onRecordRecent]
  );

  // Sync when triggered from outside (e.g. "More" link on Meaning card)
  useEffect(() => {
    if (initialSearchTerm) {
      setQuery(initialSearchTerm);
      const isStrongs = /^[HG]\d+$/i.test(initialSearchTerm.trim());
      const targetScope: SearchScope = isStrongs ? 'words' : searchScope;
      setSearchScope(targetScope);
      void runSearch(initialSearchTerm, targetScope);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSearchTerm]);

  // Pre-load starter Topics & People smoothly when visiting Words & Topics
  useEffect(() => {
    if (activeTool !== 'words_topics') return;
    if (searchScope === 'topics') {
      void runSearch(activeTerm, 'topics');
    } else if (searchScope === 'people') {
      void runSearch(activeTerm, 'people');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTool, searchScope, topicsMeta, studyMeta.people]);

  const loadTopicRefQuote = async (topicId: string, ref: TopicReference) => {
    const key = `${topicId}:${ref.displayRef}`;
    if (activeTopicRefKey === key) {
      setActiveTopicRefKey(null);
      return;
    }
    setActiveTopicRefKey(key);
    if (expandedRefQuote[ref.displayRef]) return;
    const chKey = `${version}_${ref.bookId}_${ref.chapter}`;
    setRefLoading(true);
    try {
      let map = chapterCacheRef.current.get(chKey);
      if (!map) {
        const verses = await fetchChapter(version, ref.bookId, ref.chapter);
        map = {};
        for (const v of verses) {
          map[v.verse] = v.text.replace(/\s+/g, ' ').trim();
        }
        chapterCacheRef.current.set(chKey, map);
      }
      const end = ref.endVerse && ref.endVerse >= ref.verse ? Math.min(ref.endVerse, ref.verse + 3) : ref.verse;
      const parts: string[] = [];
      for (let vn = ref.verse; vn <= end; vn++) {
        if (map[vn]) parts.push(end > ref.verse ? `${vn} ${map[vn]}` : map[vn]);
      }
      setExpandedRefQuote((prev) => ({
        ...prev,
        [ref.displayRef]: parts.join(' ').trim() || 'Verse preview unavailable offline.',
      }));
    } catch {
      setExpandedRefQuote((prev) => ({
        ...prev,
        [ref.displayRef]: 'Could not load quote. Check connection or download version offline.',
      }));
    } finally {
      setRefLoading(false);
    }
  };

  // Sub-view Breadcrumb Header when inside a tool
  const renderToolHeader = (title: string) => (
    <div className="flex items-center justify-between gap-2 pb-1">
      <div className="flex items-center gap-2">
        <CircleBackButton
          onClick={() => onSelectTool('home')}
          ariaLabel="Back to Explore"
          size="sm"
        />
        <span className="text-xs font-bold text-muted-foreground">Explore</span>
      </div>
      <p className="text-xs font-extrabold tracking-tight text-muted-foreground">{title}</p>
    </div>
  );

  // 1. EXPLORE HOME HUB
  if (activeTool === 'home') {
    return (
      <div className="space-y-4">
        {/* Unified Search Entry */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const q = query.trim();
            if (!q) return;
            const autoScope: SearchScope = /^[HG]\d+$/i.test(q) ? 'words' : searchScope;
            setSearchScope(autoScope);
            onSelectTool('words_topics');
            void runSearch(q, autoScope);
          }}
          className="flex items-center gap-2"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search topic (love), word, G26, or person…"
              className="w-full pl-9 pr-8 py-2.5 rounded-2xl bg-card border border-border/60 text-sm outline-none focus:ring-2 focus:ring-primary/50"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="w-11 h-11 rounded-2xl btn-honey flex items-center justify-center shrink-0 active:scale-95 transition-transform"
            aria-label="Search study resources"
          >
            <Search className="w-4 h-4" />
          </button>
        </form>

        {/* Suggested starter queries */}
        <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-0.5">
          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground shrink-0 pr-1">
            Try:
          </span>
          {STARTER_SEARCH_CHIPS.map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => {
                setQuery(chip.label);
                setSearchScope(chip.scope);
                onSelectTool('words_topics');
                void runSearch(chip.label, chip.scope);
              }}
              className="shrink-0 px-2.5 py-1 rounded-full bg-card border border-border/50 hover:bg-surface-low text-[11px] font-semibold transition-colors"
            >
              {chip.label}
            </button>
          ))}
        </div>

        {/* Recent Study Continuity Row */}
        {recentItems.length > 0 && (
          <section className="space-y-2">
            <div className="flex items-center gap-1.5 px-0.5">
              <History className="w-3.5 h-3.5 text-muted-foreground" />
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Recent Study
              </p>
            </div>
            <div className="flex items-center gap-2 overflow-x-auto hide-scrollbar pb-0.5">
              {recentItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.kind === 'word' && item.query) {
                      setQuery(item.query);
                      setSearchScope('words');
                      onSelectTool('words_topics');
                      void runSearch(item.query, 'words');
                    } else if (item.kind === 'topic' && item.query) {
                      setQuery(item.query);
                      setSearchScope('topics');
                      onSelectTool('words_topics');
                      void runSearch(item.query, 'topics');
                    } else if (item.kind === 'person' && item.query) {
                      setQuery(item.query);
                      setSearchScope('people');
                      onSelectTool('words_topics');
                      void runSearch(item.query, 'people');
                    } else if (item.kind === 'commentary') {
                      onSelectRecent(item);
                      onSelectTool('commentaries');
                    } else {
                      onSelectRecent(item);
                    }
                  }}
                  className="shrink-0 rounded-xl bg-card border border-border/60 hover:bg-surface-low px-3 py-2 text-left transition-colors min-w-[112px]"
                >
                  <p className="text-xs font-extrabold truncate">{item.label}</p>
                  <p className="text-[10px] text-muted-foreground truncate">
                    {item.sublabel || (item.kind === 'passage' ? 'Passage' : item.kind)}
                  </p>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Explore Destinations Grid */}
        <section className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-0.5">
            Browse &amp; Reference
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onSelectTool('commentaries')}
              className="col-span-2 rounded-2xl bg-card border border-border/60 hover:bg-surface-low p-4 text-left flex items-start gap-3 transition-colors"
            >
              <div className="w-10 h-10 rounded-xl bg-primary/20 text-amber-800 dark:text-primary flex items-center justify-center shrink-0">
                <ScrollText className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold tracking-tight">Bible Commentaries</p>
                <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                  Tyndale Open Study Notes, Matthew Henry, JFB, John Gill, Adam Clarke, Calvin &amp; more
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectTool('words_topics')}
              className="rounded-2xl bg-card border border-border/60 hover:bg-surface-low p-4 text-left space-y-2 transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                <Languages className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="text-sm font-extrabold tracking-tight">Words &amp; Topics</p>
                <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                  Hebrew &amp; Greek lexicons, Nave’s topics, people &amp; dictionary
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectTool('atlas')}
              className="rounded-2xl bg-card border border-border/60 hover:bg-surface-low p-4 text-left space-y-2 transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                <MapPin className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="text-sm font-extrabold tracking-tight">Bible Atlas</p>
                <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                  Interactive maps, cities, regions &amp; Paul’s journeys
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectTool('timeline')}
              className="rounded-2xl bg-card border border-border/60 hover:bg-surface-low p-4 text-left space-y-2 transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-sky-500/15 text-sky-700 dark:text-sky-300 flex items-center justify-center">
                <Clock className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="text-sm font-extrabold tracking-tight">Bible Timeline</p>
                <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                  Creation to the Early Church by historical era
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onSelectTool('charts')}
              className="rounded-2xl bg-card border border-border/60 hover:bg-surface-low p-4 text-left space-y-2 transition-colors"
            >
              <div className="w-9 h-9 rounded-xl bg-violet-500/15 text-violet-700 dark:text-violet-300 flex items-center justify-center">
                <Compass className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="text-sm font-extrabold tracking-tight">Visual Charts</p>
                <p className="text-[11px] text-muted-foreground leading-snug mt-0.5">
                  Connection Map &amp; Bible History Chart (Adams, 1871)
                </p>
              </div>
            </button>
          </div>
        </section>
      </div>
    );
  }

  // 2. COMMENTARIES BROWSER
  if (activeTool === 'commentaries') {
    return (
      <div className="space-y-3">
        {renderToolHeader('Bible Commentaries')}
        <BibleCommentariesTab
          initialBookId={bookId}
          initialChapter={chapter}
          initialVerse={verse}
          initialCommentaryId={activeCommentaryId}
          commentaryMeta={commentaryMeta}
          busyCommentaryId={busyCommentaryId}
          commentaryPct={commentaryPct}
          onDownloadCommentary={onDownloadCommentary}
          onCommentaryChange={onChangeCommentary}
          onRecordRecent={onRecordRecent}
          onOpenVerse={onOpenVerse}
          onSaveToNote={onSaveToNote}
        />
      </div>
    );
  }

  // 2. BIBLE ATLAS TOOL
  if (activeTool === 'atlas') {
    return (
      <div className="space-y-3">
        {renderToolHeader('Bible Atlas')}
        <BibleMapsTab
          initialPlaceName={atlasTargetPlace}
          isFullDownloaded={Boolean(studyMeta.places)}
          isDownloading={busyStudyId === 'places'}
          downloadPct={studyDlPct}
          onDownloadFull={() => onDownloadStudyPack('places')}
          onInsertPlace={(place) =>
            onSaveToNote({
              topic: place.name,
              source: 'Bible Atlas',
              text: [place.comment, place.summary].filter(Boolean).join(' — '),
            })
          }
        />
      </div>
    );
  }

  // 3. BIBLE TIMELINE TOOL
  if (activeTool === 'timeline') {
    return (
      <div className="space-y-3">
        {renderToolHeader('Bible Timeline')}
        <BibleTimelineTab
          initialEra={timelineTargetEra}
          isFullDownloaded={Boolean(studyMeta.timeline)}
          isDownloading={busyStudyId === 'timeline'}
          downloadPct={studyDlPct}
          onDownloadFull={() => onDownloadStudyPack('timeline')}
          onOpenVerse={onOpenVerse}
          onInsertEvent={(ev) =>
            onSaveToNote({
              topic: `${ev.title} (${ev.yearLabel})`,
              source: 'Bible Timeline',
              text: ev.bookId && ev.chapter && ev.verse
                ? `${ev.title} — ${ev.yearLabel} (${getBookById(ev.bookId).name} ${ev.chapter}:${ev.verse})`
                : `${ev.title} — ${ev.yearLabel}`,
            })
          }
        />
      </div>
    );
  }

  // 4. VISUAL CHARTS (Connection Map & Bible History Chart)
  if (activeTool === 'charts') {
    return (
      <div className="space-y-3">
        {renderToolHeader('Visual Charts')}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setChartTab('arc')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors',
              chartTab === 'arc'
                ? 'bg-secondary text-secondary-foreground'
                : 'bg-surface-low text-foreground hover:bg-surface-mid'
            )}
          >
            <Activity className="w-3.5 h-3.5" />
            <span>Connection Map</span>
          </button>
          <button
            type="button"
            onClick={() => setChartTab('adams')}
            className={cn(
              'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors',
              chartTab === 'adams'
                ? 'bg-secondary text-secondary-foreground'
                : 'bg-surface-low text-foreground hover:bg-surface-mid'
            )}
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span>Bible History Chart</span>
          </button>
        </div>

        {chartTab === 'arc' ? (
          <BibleArcDiagram
            bookId={bookId}
            chapter={chapter}
            version={version}
            isFullDownloaded={Boolean(studyMeta.crossrefs)}
            isDownloading={busyStudyId === 'crossrefs'}
            downloadPct={studyDlPct}
            onDownloadFull={() => onDownloadStudyPack('crossrefs')}
            onOpenVerse={onOpenVerse}
            onInsertConnection={(conn, pq) =>
              onSaveToNote({
                topic: `${conn.fromDisplay} → ${conn.toDisplay}`,
                source: version,
                text: pq ? `“${pq.from}” — “${pq.to}”` : `${conn.fromDisplay} connects to ${conn.toDisplay}`,
              })
            }
          />
        ) : (
          <Suspense
            fallback={
              <div className="rounded-2xl bg-card border border-border/60 p-10 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading Bible History Chart…</span>
              </div>
            }
          >
            <AdamsChartTab />
          </Suspense>
        )}
      </div>
    );
  }

  // 5. WORDS, TOPICS & PEOPLE SEARCH VIEW
  return (
    <div className="space-y-3">
      {renderToolHeader('Words, Topics & People')}

      {/* Search Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch(query, searchScope);
        }}
        className="flex items-center gap-2"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              searchScope === 'words'
                ? 'English word or Strong’s code (G26, H2617)…'
                : searchScope === 'topics'
                  ? 'Search topic (love, grace, prayer, wisdom)…'
                  : 'Search Bible person or Easton’s entry…'
            }
            className="w-full pl-9 pr-8 py-2.5 rounded-2xl bg-card border border-border/60 text-sm outline-none focus:ring-2 focus:ring-primary/50"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                void runSearch('', searchScope);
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
          className="w-11 h-11 rounded-2xl btn-honey flex items-center justify-center shrink-0 active:scale-95 transition-transform"
          aria-label="Search"
        >
          <Search className="w-4 h-4" />
        </button>
      </form>

      {/* Scope Switcher + Lexicon selector when in Words */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5">
          {(
            [
              { id: 'topics', label: 'Topics', Icon: BookMarked },
              { id: 'words', label: 'Words', Icon: Languages },
              { id: 'people', label: 'People & Dict', Icon: Users },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSearchScope(id);
                void runSearch(query, id);
              }}
              className={cn(
                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold transition-colors',
                searchScope === id
                  ? 'bg-secondary text-secondary-foreground'
                  : 'bg-surface-low text-foreground hover:bg-surface-mid'
              )}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {searchScope === 'words' && (
          <AppSelect
            value={activeDict}
            onChange={(val) => {
              const next = val as DictionaryId;
              setActiveDict(next);
              if (activeTerm || query.trim()) {
                void runSearch(activeTerm || query, 'words', next);
              }
            }}
            ariaLabel="Select word lexicon"
            menuTitle="Lexicon"
            align="right"
            menuMinWidth={268}
            triggerClassName="px-2.5 py-1 bg-card border-border/60 text-[11px]"
            options={lexicons.map((d) => ({
              value: d.id,
              label: d.shortLabel,
              triggerLabel: `${d.shortLabel}${downloadedDictMeta[d.id] ? ' ✓' : ''}`,
              hint: d.name,
              badge: downloadedDictMeta[d.id] ? 'Offline' : undefined,
            }))}
          />
        )}
      </div>

      {/* WORDS RESULTS */}
      {searchScope === 'words' && (
        wordLoading ? (
          <div className="rounded-2xl bg-card border border-border/60 p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span>Searching {lexicons.find((d) => d.id === activeDict)?.name}…</span>
          </div>
        ) : wordError ? (
          <div className="rounded-2xl bg-card border border-border/60 p-6 text-center text-xs text-muted-foreground">
            {wordError}
          </div>
        ) : wordEntries.length > 0 ? (
          <div className="space-y-3">
            {wordEntries.map((entry, idx) => (
              <article
                key={`${entry.source}-${entry.topic}-${idx}`}
                className="rounded-2xl bg-card border border-border/60 p-4 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-extrabold tracking-tight">{entry.topic}</h3>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      {lexicons.find((d) => d.id === entry.source)?.name} ·{' '}
                      {wordFromOffline ? 'Offline' : 'Live'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveToNote({
                        topic: entry.topic,
                        source: lexicons.find((d) => d.id === entry.source)?.shortLabel || entry.source,
                        text: entry.plainText,
                      })
                    }
                    className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[11px] font-bold shrink-0 transition-colors"
                  >
                    + Note
                  </button>
                </div>
                <div
                  className="text-sm leading-relaxed text-foreground/90 space-y-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_hr]:my-2 [&_hr]:border-border/50"
                  dangerouslySetInnerHTML={{ __html: entry.definitionHtml }}
                />
              </article>
            ))}
          </div>
        ) : (
          <div className="rounded-2xl bg-card border border-border/60 p-6 text-center space-y-3">
            <Sparkles className="w-5 h-5 mx-auto text-secondary/70" />
            <div className="space-y-1">
              <p className="text-sm font-bold">Search Original Word Roots</p>
              <p className="text-xs text-muted-foreground">
                Look up any English keyword or Strong’s number in Hebrew &amp; Greek lexicons.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-1.5">
              {['G26', 'G5485', 'H2617', 'H7965', 'shepherd'].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => {
                    setQuery(sample);
                    void runSearch(sample, 'words');
                  }}
                  className="px-3 py-1 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>
        )
      )}

      {/* TOPICS RESULTS (Nave's Topical Bible) */}
      {searchScope === 'topics' && (
        <div className="space-y-3">
          {!topicsMeta && (
            <div className="rounded-2xl bg-card border border-border/60 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold">Essential Starter Topics</p>
                <p className="text-[11px] text-muted-foreground">
                  Download Nave’s Topical Bible (5,300+ topics · ~{formatDictSize(NAVES_EXPECTED_BYTES)})
                </p>
              </div>
              <button
                type="button"
                disabled={busyTopics}
                onClick={onDownloadTopics}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary text-secondary-foreground text-[11px] font-bold shrink-0 disabled:opacity-60"
              >
                {busyTopics ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>{topicsPct}%</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3 h-3" />
                    <span>Get All</span>
                  </>
                )}
              </button>
            </div>
          )}

          {topicsLoading ? (
            <div className="rounded-2xl bg-card border border-border/60 p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Searching topics…</span>
            </div>
          ) : topics.length === 0 ? (
            <div className="rounded-2xl bg-card border border-border/60 p-6 text-center space-y-2">
              <p className="text-xs text-muted-foreground">
                No topics found matching “{activeTerm}”.
              </p>
              {!topicsMeta && (
                <p className="text-[11px] text-muted-foreground">
                  Download the full 5,300-topic Nave’s index above to search every biblical theme.
                </p>
              )}
            </div>
          ) : (
            topics.map((topic) => (
              <article
                key={topic.id}
                className="rounded-2xl bg-card border border-border/60 p-4 space-y-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold tracking-tight">{topic.title}</h3>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      Nave’s Topical Bible · {topic.subPoints.length} points
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onSaveToNote({
                        topic: `Topic: ${topic.title}`,
                        source: "Nave's Topical Bible",
                        text: [
                          ...topic.subPoints.map((sp) => {
                            const refText = sp.refs.map((r) => r.displayRef).join(', ');
                            if (sp.summary && refText) return `${sp.summary} (${refText})`;
                            return sp.summary || refText;
                          }),
                          ...(topic.seeAlso.length > 0
                            ? [`See also: ${topic.seeAlso.join(', ')}`]
                            : []),
                        ]
                          .filter(Boolean)
                          .join(' • '),
                      })
                    }
                    className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold shrink-0 transition-colors"
                  >
                    + Note
                  </button>
                </div>

                <div className="space-y-2">
                  {(expandedTopics[topic.id] || topic.subPoints.length <= 8
                    ? topic.subPoints
                    : topic.subPoints.slice(0, 8)
                  ).map((sp, spIdx) => {
                    const spRefsKey = `${topic.id}:sp:${spIdx}`;
                    const showAllRefs = !!expandedTopicRefs[spRefsKey] || sp.refs.length <= 10;
                    const visibleRefs = showAllRefs ? sp.refs : sp.refs.slice(0, 10);
                    return (
                      <div key={spIdx} className="space-y-1">
                        {sp.summary && (
                          <p className="text-xs font-semibold text-foreground/90">{sp.summary}</p>
                        )}
                        {sp.refs.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {visibleRefs.map((ref) => {
                              const refKey = `${topic.id}:${ref.displayRef}`;
                              const isOpen = activeTopicRefKey === refKey;
                              return (
                                <button
                                  key={ref.displayRef}
                                  type="button"
                                  onClick={() => void loadTopicRefQuote(topic.id, ref)}
                                  className={cn(
                                    'px-2 py-0.5 rounded-full text-[11px] font-bold transition-colors',
                                    isOpen
                                      ? 'bg-secondary text-secondary-foreground'
                                      : 'bg-surface-low hover:bg-surface-mid text-foreground'
                                  )}
                                >
                                  {ref.displayRef}
                                </button>
                              );
                            })}
                            {sp.refs.length > 10 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedTopicRefs((prev) => ({
                                    ...prev,
                                    [spRefsKey]: !prev[spRefsKey],
                                  }))
                                }
                                className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-surface-mid/70 hover:bg-surface-high text-muted-foreground transition-colors"
                              >
                                {showAllRefs ? 'Show fewer' : `+${sp.refs.length - 10} more`}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {topic.subPoints.length > 8 && (
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTopics((prev) => ({
                          ...prev,
                          [topic.id]: !prev[topic.id],
                        }))
                      }
                      className="text-[11px] font-bold text-secondary hover:underline pt-0.5"
                    >
                      {expandedTopics[topic.id]
                        ? 'Show fewer points'
                        : `Show all ${topic.subPoints.length} points`}
                    </button>
                  )}

                  {topic.seeAlso && topic.seeAlso.length > 0 && (
                    <div className="pt-1 flex flex-wrap items-center gap-1.5">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-muted-foreground">
                        See also:
                      </span>
                      {Array.from(
                        new Set(
                          topic.seeAlso
                            .flatMap((entry) => entry.split(/\s*[;,]\s*/))
                            .map((s) => s.trim())
                            .filter(Boolean)
                        )
                      ).map((related) => (
                        <button
                          key={related}
                          type="button"
                          onClick={() => {
                            setQuery(related);
                            void runSearch(related, 'topics');
                          }}
                          className="px-2 py-0.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-semibold text-foreground transition-colors"
                        >
                          {related}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Expanded quote preview when user taps any verse pill inside this topic */}
                {topic.subPoints.some((sp) =>
                  sp.refs.some((r) => activeTopicRefKey === `${topic.id}:${r.displayRef}`)
                ) && (() => {
                  const chosen = topic.subPoints
                    .flatMap((sp) => sp.refs)
                    .find((r) => activeTopicRefKey === `${topic.id}:${r.displayRef}`);
                  if (!chosen) return null;
                  const quote = expandedRefQuote[chosen.displayRef];
                  return (
                    <div className="rounded-xl bg-surface-low/75 p-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold">
                          {chosen.displayRef} · {version}
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              onSaveToNote({
                                topic: `${chosen.displayRef} (${topic.title})`,
                                source: version,
                                text: quote || chosen.displayRef,
                              })
                            }
                            className="px-2 py-0.5 rounded-full bg-background border border-border/50 hover:bg-primary/25 text-[10px] font-bold"
                          >
                            + Note
                          </button>
                          {onOpenVerse && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenVerse({
                                  bookId: chosen.bookId,
                                  chapter: chosen.chapter,
                                  verse: chosen.verse,
                                })
                              }
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-background border border-border/50 text-[10px] font-bold"
                            >
                              <BookOpen className="w-3 h-3" />
                              <span>Read</span>
                            </button>
                          )}
                        </div>
                      </div>
                      {refLoading && !quote ? (
                        <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Loading verse…</span>
                        </div>
                      ) : (
                        <p className="text-xs leading-relaxed text-foreground/90">“{quote}”</p>
                      )}
                    </div>
                  );
                })()}
              </article>
            ))
          )}
        </div>
      )}

      {/* PEOPLE & BIBLE DICTIONARY RESULTS */}
      {searchScope === 'people' && (
        <div className="space-y-3">
          {!peopleFullPack && (
            <div className="rounded-2xl bg-card border border-border/60 px-3.5 py-2.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold">Key Bible People ({peopleList.length})</p>
                <p className="text-[11px] text-muted-foreground">
                  Get all 3,068 Bible characters &amp; biographies (4.8 MB)
                </p>
              </div>
              <button
                type="button"
                disabled={busyStudyId === 'people'}
                onClick={() => onDownloadStudyPack('people')}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-secondary text-secondary-foreground text-[11px] font-bold shrink-0 disabled:opacity-60"
              >
                {busyStudyId === 'people' ? (
                  <>
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>{studyDlPct}%</span>
                  </>
                ) : (
                  <>
                    <Download className="w-3 h-3" />
                    <span>Get All</span>
                  </>
                )}
              </button>
            </div>
          )}

          {peopleLoading ? (
            <div className="rounded-2xl bg-card border border-border/60 p-8 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Searching people &amp; dictionary…</span>
            </div>
          ) : (
            <div className="space-y-2.5">
              {peopleList.map((person) => (
                <article
                  key={person.id}
                  className="rounded-2xl bg-card border border-border/60 p-4 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold">{person.name}</h3>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        Bible People
                        {(person.birthYear || person.deathYear) &&
                          ` · ${[person.birthYear, person.deathYear].filter(Boolean).join(' – ')}`}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onSaveToNote({
                          topic: person.name,
                          source: 'Bible People',
                          text: person.summary || `Appears in ${person.verseCount} verses.`,
                        })
                      }
                      className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold shrink-0 transition-colors"
                    >
                      + Note
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {person.summary || `Mentioned across ${person.verseCount} Bible verses.`}
                  </p>
                </article>
              ))}

              {/* Easton's Bible Dictionary Results or Prompt */}
              {downloadedDictMeta.EASTON ? (
                eastonEntries.map((entry, idx) => (
                  <article
                    key={`easton-${entry.topic}-${idx}`}
                    className="rounded-2xl bg-card border border-border/60 p-4 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-extrabold">{entry.topic}</h3>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                          {eastonInfo.name} · Offline
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveToNote({
                            topic: entry.topic,
                            source: eastonInfo.shortLabel,
                            text: entry.plainText,
                          })
                        }
                        className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold shrink-0 transition-colors"
                      >
                        + Note
                      </button>
                    </div>
                    <div
                      className="text-xs sm:text-[13px] leading-relaxed text-foreground/90"
                      dangerouslySetInnerHTML={{ __html: entry.definitionHtml }}
                    />
                  </article>
                ))
              ) : (
                <div className="rounded-2xl bg-card border border-border/60 p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-bold">{eastonInfo.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      Add full historical entries on customs, tribes &amp; events (
                      {formatDictSize(eastonInfo.expectedBytes)})
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={busyDictId !== null}
                    onClick={() => onDownloadDict('EASTON')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0"
                  >
                    {busyDictId === 'EASTON' ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        <span>{downloadPct}%</span>
                      </>
                    ) : (
                      <>
                        <Download className="w-3 h-3" />
                        <span>Get</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
