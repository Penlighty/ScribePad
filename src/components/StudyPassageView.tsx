import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  Clock,
  GitFork,
  Languages,
  Loader2,
  MapPin,
  ScrollText,
  Users,
} from 'lucide-react';
import { fetchChapter, getBookById } from '@/services/bible';
import { getBookIntro } from '@/data/book-intros';
import {
  DICTIONARIES,
  type DictionaryEntry,
  type DictionaryId,
  type DownloadedDictMeta,
  fetchVerseStrongsTokens,
  lookupDictionary,
  type StrongsWordToken,
} from '@/services/dictionary';
import {
  COMMENTARIES,
  type CommentaryChapterData,
  type CommentaryId,
  type DownloadedCommentaryMeta,
  getCommentaryChapter,
  getCommentaryInfo,
  getRecommendedCommentariesForBook,
  resolveVerseCommentary,
} from '@/services/commentaries';
import {
  type BiblicalEraId,
  type BiblicalEvent,
  type BiblicalPerson,
  type BiblicalPlace,
  type ChapterContextSummary,
  type DownloadedStudyMeta,
  getChapterContext,
  type StudyPackId,
} from '@/services/study-data';
import {
  MAP_LAND_PATHS,
  MAP_RIVER_PATHS,
  MAP_SVG_H,
  MAP_SVG_W,
  PLACE_TYPE_COLOR,
  projectLatLon,
  toMapPolyline,
} from '@/data/map-geometry';
import { StudyPassageBar } from '@/components/StudyPassageBar';
import { CrossReferencesTab } from '@/components/CrossReferencesTab';
import { CommentaryBlocks } from '@/components/BibleCommentariesTab';
import { AppSelect } from '@/components/ui/AppSelect';
import { SermonNote, type StudyPassageLayout } from '@/types';
import { cn } from '@/lib/utils';

export type StudySectionId =
  | 'meaning'
  | 'commentary'
  | 'connections'
  | 'places'
  | 'people'
  | 'when';

const STUDY_SECTIONS: { id: StudySectionId; label: string }[] = [
  { id: 'meaning', label: 'Meaning' },
  { id: 'commentary', label: 'Commentary' },
  { id: 'connections', label: 'Related Verses' },
  { id: 'places', label: 'Places' },
  { id: 'people', label: 'People' },
  { id: 'when', label: 'When' },
];

interface StudyPassageViewProps {
  bookId: number;
  chapter: number;
  verse: number;
  version: string;
  initialText?: string;
  allowPicker?: boolean;
  studyLayout?: StudyPassageLayout;
  allNotes?: SermonNote[];
  downloadedDictMeta: Partial<Record<DictionaryId, DownloadedDictMeta>>;
  studyMeta: Partial<Record<StudyPackId, DownloadedStudyMeta>>;
  commentaryMeta: Partial<Record<CommentaryId, DownloadedCommentaryMeta>>;
  activeCommentaryId: CommentaryId;
  busyStudyId: StudyPackId | null;
  studyDlPct: number;
  onChangePassage: (bookId: number, chapter: number, verse: number) => void;
  onOpenPicker: () => void;
  onOpenVerse?: (target: { bookId: number; chapter: number; verse: number }) => void;
  onOpenNote?: (noteId: string, anchorId?: string) => void;
  onSaveToNote: (payload: { topic: string; source: string; text: string }) => void;
  onDownloadStudyPack: (id: StudyPackId) => void;
  onChangeCommentary: (id: CommentaryId) => void;
  onOpenCommentariesExplorer?: (id: CommentaryId) => void;
  onOpenAtlasAtPlace: (placeName: string) => void;
  onOpenTimelineAtEra: (eraId: BiblicalEraId) => void;
  onExploreTopicOrWord?: (term: string) => void;
}

interface DisclosureCardProps {
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  open: boolean;
  onToggle: () => void;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

function DisclosureCard({
  title,
  subtitle,
  icon,
  open,
  onToggle,
  headerAction,
  children,
}: DisclosureCardProps) {
  const headingId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);

  // Sync hidden="until-found" when closed and auto-expand when Find-in-page matches inside
  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    if (open) {
      el.removeAttribute('hidden');
    } else {
      el.setAttribute('hidden', 'until-found');
    }
    const handleBeforeMatch = () => {
      if (!open) onToggle();
    };
    el.addEventListener('beforematch', handleBeforeMatch);
    return () => el.removeEventListener('beforematch', handleBeforeMatch);
  }, [open, onToggle]);

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-2xl bg-card border border-border/60 overflow-hidden"
    >
      <div className="px-4 py-3 flex items-center justify-between gap-2">
        <h2 id={headingId} className="min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={open}
            onClick={onToggle}
            className="w-full flex items-center gap-2 text-left group focus-visible:outline-none"
          >
            <ChevronDown
              className={cn(
                'w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-200',
                open && 'rotate-180'
              )}
            />
            <span className="text-secondary dark:text-primary shrink-0">{icon}</span>
            <div className="min-w-0 flex-1 flex items-baseline gap-2 flex-wrap">
              <span className="text-sm font-extrabold tracking-tight group-hover:text-secondary dark:group-hover:text-primary transition-colors">
                {title}
              </span>
              {subtitle && (
                <span className="text-[11px] font-medium text-muted-foreground leading-snug">
                  {subtitle}
                </span>
              )}
            </div>
          </button>
        </h2>
        {headerAction && <div className="shrink-0">{headerAction}</div>}
      </div>

      <div ref={panelRef} className={cn(open ? 'px-4 pb-4 pt-0.5 space-y-3 border-t border-border/40' : '')}>
        {open ? <div className="pt-3 space-y-3">{children}</div> : null}
      </div>
    </section>
  );
}

interface StudyTabPanelProps {
  id: string;
  tabId: string;
  active: boolean;
  slideDirection: 'next' | 'prev' | null;
  onBeforeMatch: () => void;
  title: string;
  subtitle?: string;
  icon: React.ReactNode;
  headerAction?: React.ReactNode;
  children: React.ReactNode;
}

function StudyTabPanel({
  id,
  tabId,
  active,
  slideDirection,
  onBeforeMatch,
  title,
  subtitle,
  icon,
  headerAction,
  children,
}: StudyTabPanelProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = panelRef.current;
    if (!el) return;
    if (active) {
      el.removeAttribute('hidden');
    } else {
      el.setAttribute('hidden', 'until-found');
    }
    const handleBeforeMatch = () => {
      if (!active) onBeforeMatch();
    };
    el.addEventListener('beforematch', handleBeforeMatch);
    return () => el.removeEventListener('beforematch', handleBeforeMatch);
  }, [active, onBeforeMatch]);

  return (
    <div
      ref={panelRef}
      id={id}
      role="tabpanel"
      aria-labelledby={tabId}
      hidden={active ? undefined : true}
    >
      <section
        className={cn(
          'rounded-2xl bg-card border border-border/60 overflow-hidden',
          active && slideDirection === 'next' && 'study-tab-enter-next',
          active && slideDirection === 'prev' && 'study-tab-enter-prev'
        )}
      >
        <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-border/40">
          <div className="min-w-0 flex-1 flex items-center gap-2">
            <span className="text-secondary dark:text-primary shrink-0">{icon}</span>
            <div className="min-w-0 flex-1 flex items-baseline gap-2 flex-wrap">
              <h2 className="text-sm font-extrabold tracking-tight">{title}</h2>
              {subtitle && (
                <span className="text-[11px] font-medium text-muted-foreground leading-snug">
                  {subtitle}
                </span>
              )}
            </div>
          </div>
          {headerAction && <div className="shrink-0">{headerAction}</div>}
        </div>
        <div className="px-4 pb-4 pt-3 space-y-3">{children}</div>
      </section>
    </div>
  );
}

export function StudyPassageView({
  bookId,
  chapter,
  verse,
  version,
  initialText = '',
  allowPicker = true,
  studyLayout = 'stack',
  allNotes = [],
  downloadedDictMeta,
  studyMeta,
  commentaryMeta,
  activeCommentaryId,
  busyStudyId,
  studyDlPct,
  onChangePassage,
  onOpenPicker,
  onOpenVerse,
  onOpenNote,
  onSaveToNote,
  onDownloadStudyPack,
  onChangeCommentary,
  onOpenCommentariesExplorer,
  onOpenAtlasAtPlace,
  onOpenTimelineAtEra,
  onExploreTopicOrWord,
}: StudyPassageViewProps) {
  const book = getBookById(bookId);
  const intro = getBookIntro(bookId);
  const lexicons = useMemo(() => DICTIONARIES.filter((d) => d.isLexicon), []);
  const tabBaseId = useId();
  const tabBtnRefs = useRef<Partial<Record<StudySectionId, HTMLButtonElement | null>>>({});
  const tabsZoneRef = useRef<HTMLDivElement | null>(null);
  const tabSwipeStartRef = useRef<{ x: number; y: number } | null>(null);

  // Book Guide expanded by default when opened, still collapsible by tapping summary
  const [bookGuideOpen, setBookGuideOpen] = useState(true);

  // Icon-tabs mode state (when studyLayout === 'tabs')
  const [activeSectionTab, setActiveSectionTab] = useState<StudySectionId>('meaning');
  const [tabSlideDir, setTabSlideDir] = useState<'next' | 'prev' | null>(null);

  const selectSectionTab = (nextId: StudySectionId, focusTab = false) => {
    const curIdx = STUDY_SECTIONS.findIndex((s) => s.id === activeSectionTab);
    const nextIdx = STUDY_SECTIONS.findIndex((s) => s.id === nextId);
    if (nextIdx !== curIdx) {
      setTabSlideDir(nextIdx > curIdx ? 'next' : 'prev');
      setActiveSectionTab(nextId);

      // If user scrolled past the tabs bar while reading a long section, bring top of new section cleanly below sticky bar
      if (studyLayout === 'tabs') {
        requestAnimationFrame(() => {
          const zone = tabsZoneRef.current;
          if (!zone) return;
          const zoneTop = zone.getBoundingClientRect().top;
          const stickyTop =
            parseFloat(getComputedStyle(zone).getPropertyValue('--study-sticky-top')) || 52;
          const scroller = zone.closest('.overflow-y-auto') as HTMLElement | null;
          if (scroller) {
            const targetViewportTop = scroller.getBoundingClientRect().top + stickyTop;
            if (zoneTop < targetViewportTop - 2) {
              scroller.scrollBy({ top: zoneTop - targetViewportTop, behavior: 'smooth' });
            }
          }
        });
      }
    }
    if (focusTab) {
      requestAnimationFrame(() => {
        tabBtnRefs.current[nextId]?.focus();
      });
    }
  };

  useEffect(() => {
    if (studyLayout !== 'tabs') return;
    tabBtnRefs.current[activeSectionTab]?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'smooth',
    });
  }, [activeSectionTab, studyLayout]);

  // Card collapse states for Stack mode
  const [openCards, setOpenCards] = useState({
    meaning: true,
    commentary: true,
    connections: true,
    places: false,
    people: false,
    when: false,
  });

  // Live verse & chapter data
  const [chapterVerses, setChapterVerses] = useState<{ verse: number; text: string }[]>([]);
  const [verseText, setVerseText] = useState(initialText);
  const [verseLoading, setVerseLoading] = useState(false);

  // Original language Strong's chips & definition
  const [activeDict, setActiveDict] = useState<DictionaryId>('BDBT');
  const [tokens, setTokens] = useState<StrongsWordToken[]>([]);
  const [tokensLoading, setTokensLoading] = useState(false);
  const [tokensError, setTokensError] = useState('');
  const [tokensRetryTick, setTokensRetryTick] = useState(0);
  const [selectedStrongs, setSelectedStrongs] = useState('');
  const [entries, setEntries] = useState<DictionaryEntry[]>([]);
  const [fromOffline, setFromOffline] = useState(false);
  const [dictLoading, setDictLoading] = useState(false);
  const [dictError, setDictError] = useState('');

  // Passage Commentary state
  const [commData, setCommData] = useState<CommentaryChapterData | null>(null);
  const [commFromOffline, setCommFromOffline] = useState(false);
  const [commUnavailable, setCommUnavailable] = useState('');
  const [commLoading, setCommLoading] = useState(false);
  const [commError, setCommError] = useState('');
  const [commRetryTick, setCommRetryTick] = useState(0);
  const [commExpandedFull, setCommExpandedFull] = useState(false);

  // Auto-linked Chapter Context (Places, People, When)
  const [contextData, setContextData] = useState<ChapterContextSummary | null>(null);
  const [selectedPlace, setSelectedPlace] = useState<BiblicalPlace | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<BiblicalPerson | null>(null);

  // Auto-switch OT Hebrew lexicon hint or keep user's choice gracefully
  const activeDictInfo = lexicons.find((d) => d.id === activeDict) || lexicons[0];
  const activeCommentaryInfo = getCommentaryInfo(activeCommentaryId);
  const isCommentaryVisible =
    studyLayout === 'tabs' ? activeSectionTab === 'commentary' : openCards.commentary;

  // Load chapter commentary when Commentary section is visible
  useEffect(() => {
    if (!isCommentaryVisible) return;
    let cancelled = false;
    setCommLoading(true);
    setCommError('');
    setCommUnavailable('');
    setCommExpandedFull(false);

    getCommentaryChapter(activeCommentaryId, bookId, chapter)
      .then((res) => {
        if (cancelled) return;
        setCommData(res.chapterData);
        setCommFromOffline(res.fromOffline);
        setCommUnavailable(res.unavailableReason || '');
      })
      .catch((err: any) => {
        if (cancelled) return;
        setCommData(null);
        setCommError(
          err?.message || 'Could not load commentary. Check connection or download offline in Library.'
        );
      })
      .finally(() => {
        if (!cancelled) setCommLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    isCommentaryVisible,
    activeCommentaryId,
    bookId,
    chapter,
    commRetryTick,
    commentaryMeta[activeCommentaryId],
  ]);

  useEffect(() => {
    setCommExpandedFull(false);
  }, [verse]);

  const resolvedVerseCommentary = useMemo(
    () => (commData ? resolveVerseCommentary(commData, verse) : null),
    [commData, verse]
  );

  const fallbackCommentaries = useMemo(
    () =>
      getRecommendedCommentariesForBook(bookId)
        .filter((c) => c.id !== activeCommentaryId)
        .slice(0, 3),
    [bookId, activeCommentaryId]
  );

  // Fetch chapter verses so Passage Bar quote & text-scanning context are accurate
  useEffect(() => {
    let cancelled = false;
    setVerseLoading(true);
    fetchChapter(version, bookId, chapter)
      .then((list) => {
        if (cancelled) return;
        const cleanList = list.map((v) => ({
          verse: v.verse,
          text: v.text.replace(/\s+/g, ' ').trim(),
        }));
        setChapterVerses(cleanList);
        const match = cleanList.find((v) => v.verse === verse);
        setVerseText(match?.text || '');
      })
      .catch(() => {
        if (!cancelled) {
          setChapterVerses([]);
          setVerseText(initialText || '');
        }
      })
      .finally(() => {
        if (!cancelled) setVerseLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookId, chapter, version, initialText]);

  // Update displayed quote instantly when stepping verse within already-loaded chapter
  useEffect(() => {
    const match = chapterVerses.find((v) => v.verse === verse);
    if (match) setVerseText(match.text);
  }, [verse, chapterVerses]);

  // Compute Places, People, and Timeline Events for this chapter automatically
  useEffect(() => {
    let cancelled = false;
    const chapterText = chapterVerses.map((v) => v.text).join(' ');
    getChapterContext({ bookId, chapter, verse, chapterText }).then((ctx) => {
      if (cancelled) return;
      setContextData(ctx);
      setSelectedPlace(ctx.places[0] || null);
      setSelectedPerson(ctx.people[0] || null);
    });
    return () => {
      cancelled = true;
    };
  }, [bookId, chapter, verse, chapterVerses, studyMeta.places, studyMeta.people, studyMeta.timeline, studyMeta.chapters]);

  const runLexiconLookup = async (dictId: DictionaryId, term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setDictLoading(true);
    setDictError('');
    try {
      const res = await lookupDictionary(dictId, clean);
      setEntries(res.entries);
      setFromOffline(res.fromOffline);
      if (res.entries.length === 0) {
        setDictError(`No definition found for "${clean}".`);
      }
    } catch (err: any) {
      setEntries([]);
      setDictError(err?.message || 'Could not look up word meaning.');
    } finally {
      setDictLoading(false);
    }
  };

  // Fetch Strong's word chips for the selected verse
  useEffect(() => {
    let cancelled = false;
    setTokensLoading(true);
    setTokensError('');
    setEntries([]);
    setDictError('');
    fetchVerseStrongsTokens(bookId, chapter, verse)
      .then((list) => {
        if (cancelled) return;
        setTokens(list);
        const firstStrong = list.find((t) => t.strongs)?.strongs || '';
        setSelectedStrongs(firstStrong);
        if (firstStrong) {
          void runLexiconLookup(activeDict, firstStrong);
        }
      })
      .catch((err: any) => {
        if (cancelled) return;
        setTokens([]);
        setSelectedStrongs('');
        setTokensError(err?.message || 'Could not load original word roots.');
      })
      .finally(() => {
        if (!cancelled) setTokensLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, chapter, verse, tokensRetryTick]);

  // Prev / Next Verse stepping across chapters & books cleanly
  const handlePrevVerse = async () => {
    if (verse > 1) {
      onChangePassage(bookId, chapter, verse - 1);
      return;
    }
    if (chapter > 1) {
      try {
        const prevList = await fetchChapter(version, bookId, chapter - 1);
        onChangePassage(bookId, chapter - 1, Math.max(1, prevList.length));
      } catch {
        onChangePassage(bookId, chapter - 1, 1);
      }
      return;
    }
    if (bookId > 1) {
      const prevBook = getBookById(bookId - 1);
      try {
        const prevList = await fetchChapter(version, prevBook.id, prevBook.chapters);
        onChangePassage(prevBook.id, prevBook.chapters, Math.max(1, prevList.length));
      } catch {
        onChangePassage(prevBook.id, prevBook.chapters, 1);
      }
    }
  };

  const handleNextVerse = () => {
    const maxV = Math.max(verse, chapterVerses.length || 30);
    if (verse < maxV) {
      onChangePassage(bookId, chapter, verse + 1);
      return;
    }
    if (chapter < book.chapters) {
      onChangePassage(bookId, chapter + 1, 1);
      return;
    }
    if (bookId < 66) {
      onChangePassage(bookId + 1, 1, 1);
    }
  };

  // Dynamic mini-map framing around detected chapter places (or Israel by default)
  const miniMapView = useMemo(() => {
    const list = contextData?.places || [];
    if (list.length === 0) {
      // Focus comfortably on Israel / Levant
      const [px, py] = projectLatLon(31.8, 35.2);
      const scale = 3.2;
      return {
        scale,
        tx: MAP_SVG_W / 2 - px,
        ty: MAP_SVG_H / 2 - py,
      };
    }
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of list) {
      const [x, y] = projectLatLon(p.lat, p.lon);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const span = Math.max(maxX - minX, maxY - minY, 40);
    const scale = Math.max(1.2, Math.min(4.0, (MAP_SVG_W * 0.45) / span));
    return {
      scale,
      tx: MAP_SVG_W / 2 - cx,
      ty: MAP_SVG_H / 2 - cy,
    };
  }, [contextData?.places]);

  const placesSubtitle = contextData
    ? contextData.places.length > 0
      ? contextData.places
          .slice(0, 3)
          .map((p) => p.name)
          .join(' · ') + (contextData.places.length > 3 ? ` +${contextData.places.length - 3}` : '')
      : 'None named in this chapter'
    : 'Checking…';

  const peopleSubtitle = contextData
    ? contextData.people.length > 0
      ? contextData.people
          .slice(0, 3)
          .map((p) => p.name)
          .join(' · ') + (contextData.people.length > 3 ? ` +${contextData.people.length - 3}` : '')
      : 'No named people in this chapter'
    : 'Checking…';

  const whenSubtitle = contextData
    ? `${contextData.era.label} · ${contextData.era.rangeLabel}`
    : intro.date;

  const primaryEntry = entries[0];

  const handleSectionTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = STUDY_SECTIONS.findIndex((s) => s.id === activeSectionTab);
    if (idx === -1) return;
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (idx < STUDY_SECTIONS.length - 1) {
        selectSectionTab(STUDY_SECTIONS[idx + 1].id, true);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (idx > 0) {
        selectSectionTab(STUDY_SECTIONS[idx - 1].id, true);
      }
    } else if (e.key === 'Home') {
      e.preventDefault();
      selectSectionTab(STUDY_SECTIONS[0].id, true);
    } else if (e.key === 'End') {
      e.preventDefault();
      selectSectionTab(STUDY_SECTIONS[STUDY_SECTIONS.length - 1].id, true);
    }
  };

  const handleTabZoneTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (studyLayout !== 'tabs') return;
    if (e.touches.length !== 1) {
      tabSwipeStartRef.current = null;
      return;
    }
    const target = e.target as HTMLElement | null;
    const hScroll = target?.closest('.overflow-x-auto, .overflow-x-scroll') as HTMLElement | null;
    if (
      !target ||
      target.closest(
        'input, textarea, select, dialog, [role="dialog"], [role="slider"], .openseadragon-container, [data-no-tab-swipe="true"]'
      ) ||
      (hScroll && hScroll.scrollWidth > hScroll.clientWidth + 4)
    ) {
      tabSwipeStartRef.current = null;
      return;
    }
    const touch = e.touches[0];
    tabSwipeStartRef.current = { x: touch.clientX, y: touch.clientY };
  };

  const handleTabZoneTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (studyLayout !== 'tabs') return;
    const start = tabSwipeStartRef.current;
    tabSwipeStartRef.current = null;
    if (!start) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.35) return;

    const currentIdx = STUDY_SECTIONS.findIndex((s) => s.id === activeSectionTab);
    if (dx < 0) {
      e.stopPropagation();
      if (currentIdx !== -1 && currentIdx < STUDY_SECTIONS.length - 1) {
        selectSectionTab(STUDY_SECTIONS[currentIdx + 1].id);
      }
    } else if (currentIdx > 0) {
      e.stopPropagation();
      selectSectionTab(STUDY_SECTIONS[currentIdx - 1].id);
    }
  };

  const sectionsConfig: {
    id: StudySectionId;
    label: string;
    subtitleClosed?: string;
    subtitleOpen?: string;
    icon: React.ReactNode;
    headerAction?: React.ReactNode;
    content: React.ReactNode;
  }[] = [
    {
      id: 'meaning',
      label: 'Meaning',
      subtitleClosed: primaryEntry ? `${primaryEntry.topic}` : 'Original Hebrew & Greek words',
      subtitleOpen: primaryEntry ? `${primaryEntry.topic}` : selectedStrongs || undefined,
      icon: <Languages className="w-4 h-4 shrink-0" />,
      headerAction: primaryEntry ? (
        <button
          type="button"
          onClick={() =>
            onSaveToNote({
              topic: primaryEntry.topic,
              source: activeDictInfo.shortLabel,
              text: primaryEntry.plainText,
            })
          }
          className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold transition-colors"
        >
          + Note
        </button>
      ) : undefined,
      content: (
        <>
          {/* Original word chips + Lexicon dropdown */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              Tap a word to study its root
            </span>
            <AppSelect
              value={activeDict}
              onChange={(val) => {
                const nextId = val as DictionaryId;
                setActiveDict(nextId);
                if (selectedStrongs) {
                  void runLexiconLookup(nextId, selectedStrongs);
                }
              }}
              ariaLabel="Choose word lexicon"
              menuTitle="Lexicon"
              align="right"
              menuMinWidth={268}
              triggerClassName="px-2.5 py-1 text-[11px]"
              options={lexicons.map((d) => ({
                value: d.id,
                label: d.shortLabel,
                triggerLabel: `${d.shortLabel}${downloadedDictMeta[d.id] ? ' ✓' : ''}`,
                hint: d.name,
                badge: downloadedDictMeta[d.id] ? 'Offline' : undefined,
              }))}
            />
          </div>

          {tokensLoading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Loading original words…</span>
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
                      void runLexiconLookup(activeDict, tok.strongs!);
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
              <p className="text-xs text-muted-foreground">{tokensError}</p>
              <button
                type="button"
                onClick={() => setTokensRetryTick((t) => t + 1)}
                className="px-3 py-1 rounded-full bg-secondary text-secondary-foreground text-[11px] font-bold shrink-0"
              >
                Retry
              </button>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground italic">
              Original-language word tags aren’t available for this verse yet.
            </p>
          )}

          {/* Active lexicon entry */}
          {dictLoading ? (
            <div className="rounded-xl bg-surface-low/60 p-5 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              <span>Looking up in {activeDictInfo.name}…</span>
            </div>
          ) : dictError ? (
            <div className="rounded-xl bg-surface-low/60 p-4 text-xs text-muted-foreground text-center">
              {dictError}
            </div>
          ) : entries.length > 0 ? (
            <div className="space-y-2.5">
              {entries.map((entry, idx) => (
                <article
                  key={`${entry.source}-${entry.topic}-${idx}`}
                  className="rounded-xl bg-surface-low/55 border border-border/40 p-3.5 space-y-1.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-extrabold tracking-tight">{entry.topic}</h3>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                        {activeDictInfo.name} · {fromOffline ? 'Offline' : 'Live'}
                      </p>
                    </div>
                    {onExploreTopicOrWord && (
                      <button
                        type="button"
                        onClick={() => onExploreTopicOrWord(entry.topic)}
                        className="inline-flex items-center gap-0.5 text-[10px] font-bold text-secondary hover:underline shrink-0"
                      >
                        <span>More</span>
                        <ArrowUpRight className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div
                    className="text-xs sm:text-[13px] leading-relaxed text-foreground/90 space-y-1.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_hr]:my-2 [&_hr]:border-border/50"
                    dangerouslySetInnerHTML={{ __html: entry.definitionHtml }}
                  />
                </article>
              ))}
            </div>
          ) : null}
        </>
      ),
    },
    {
      id: 'commentary',
      label: 'Commentary',
      subtitleClosed: activeCommentaryInfo.shortLabel,
      subtitleOpen: resolvedVerseCommentary?.isSectionMatch
        ? `Section vv. ${resolvedVerseCommentary.startVerse}${resolvedVerseCommentary.endVerse ? `–${resolvedVerseCommentary.endVerse}` : '+'}`
        : activeCommentaryInfo.shortLabel,
      icon: <ScrollText className="w-4 h-4 shrink-0" />,
      headerAction: resolvedVerseCommentary ? (
        <button
          type="button"
          onClick={() =>
            onSaveToNote({
              topic: `${book.name} ${chapter}:${verse} (${activeCommentaryInfo.shortLabel})`,
              source: activeCommentaryInfo.name,
              text: resolvedVerseCommentary.text,
            })
          }
          className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold transition-colors"
        >
          + Note
        </button>
      ) : undefined,
      content: (
        <>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="min-w-0 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
              <span>{activeCommentaryInfo.tradition}</span>
              <span> · {commFromOffline ? 'Offline' : 'Live'}</span>
            </div>
            <AppSelect
              value={activeCommentaryId}
              onChange={(val) => onChangeCommentary(val as CommentaryId)}
              ariaLabel="Choose commentary"
              menuTitle="Bible Commentaries"
              align="right"
              menuMinWidth={292}
              triggerClassName="px-2.5 py-1 text-[11px]"
              options={COMMENTARIES.map((c) => ({
                value: c.id,
                label: c.name,
                triggerLabel: `${c.shortLabel}${commentaryMeta[c.id] ? ' ✓' : ''}`,
                hint: `${c.coverageLabel} · ${c.description}`,
                badge: commentaryMeta[c.id] ? 'Offline' : c.tradition,
              }))}
            />
          </div>

          {commLoading ? (
            <div className="rounded-xl bg-surface-low/60 p-5 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              <span>Loading {activeCommentaryInfo.shortLabel}…</span>
            </div>
          ) : commError ? (
            <div className="rounded-xl bg-surface-low/60 p-4 text-center space-y-2">
              <p className="text-xs text-muted-foreground">{commError}</p>
              <button
                type="button"
                onClick={() => setCommRetryTick((t) => t + 1)}
                className="px-3 py-1 rounded-full bg-secondary text-secondary-foreground text-[11px] font-bold"
              >
                Retry
              </button>
            </div>
          ) : commUnavailable || !commData ? (
            <div className="rounded-xl bg-surface-low/60 p-3.5 space-y-2.5">
              <p className="text-xs text-muted-foreground leading-relaxed">
                {commUnavailable || `${activeCommentaryInfo.shortLabel} has no notes recorded for ${book.name} ${chapter}.`}
              </p>
              {fallbackCommentaries.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Try:
                  </span>
                  {fallbackCommentaries.map((alt) => (
                    <button
                      key={alt.id}
                      type="button"
                      onClick={() => onChangeCommentary(alt.id)}
                      className="px-2.5 py-1 rounded-full bg-card border border-border/60 hover:bg-surface-mid text-[11px] font-bold transition-colors"
                    >
                      {alt.shortLabel}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : resolvedVerseCommentary ? (
            <div className="space-y-2.5">
              {resolvedVerseCommentary.isSectionMatch && (
                <p className="text-[11px] font-semibold text-muted-foreground">
                  Commenting on {book.name} {chapter}:{resolvedVerseCommentary.startVerse}
                  {resolvedVerseCommentary.endVerse ? `–${resolvedVerseCommentary.endVerse}` : '+'} (covers v.{verse})
                </p>
              )}
              <div className="rounded-xl bg-surface-low/55 border border-border/40 p-3.5 space-y-2">
                {(() => {
                  const full = resolvedVerseCommentary.text;
                  const isLong = full.length > 950;
                  const displayed =
                    isLong && !commExpandedFull ? `${full.slice(0, 900).trimEnd()}…` : full;
                  return (
                    <>
                      <CommentaryBlocks text={displayed} />
                      {isLong && (
                        <button
                          type="button"
                          onClick={() => setCommExpandedFull((v) => !v)}
                          className="text-[11px] font-bold text-secondary dark:text-primary hover:underline"
                        >
                          {commExpandedFull ? 'Show less' : 'Read full note'}
                        </button>
                      )}
                    </>
                  );
                })()}
              </div>
              <div className="flex items-center justify-between gap-2 text-[10px] text-muted-foreground px-0.5">
                <span>{activeCommentaryInfo.licenseLabel}</span>
                {onOpenCommentariesExplorer && (
                  <button
                    type="button"
                    onClick={() => onOpenCommentariesExplorer(activeCommentaryId)}
                    className="inline-flex items-center gap-0.5 font-bold text-secondary dark:text-primary hover:underline"
                  >
                    <span>Full Chapter Notes</span>
                    <ArrowUpRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-surface-low/55 border border-border/40 p-3.5 space-y-2">
              {commData.intro ? (
                <>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    Chapter Overview
                  </p>
                  <CommentaryBlocks
                    text={
                      commData.intro.length > 650 && !commExpandedFull
                        ? `${commData.intro.slice(0, 620).trimEnd()}…`
                        : commData.intro
                    }
                  />
                </>
              ) : (
                <p className="text-xs text-muted-foreground">
                  No direct note recorded on v.{verse} in {activeCommentaryInfo.shortLabel}.
                </p>
              )}
              {onOpenCommentariesExplorer && (
                <button
                  type="button"
                  onClick={() => onOpenCommentariesExplorer(activeCommentaryId)}
                  className="inline-flex items-center gap-0.5 text-[11px] font-bold text-secondary dark:text-primary hover:underline"
                >
                  <span>Open full {book.name} {chapter} commentary</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </>
      ),
    },
    {
      id: 'connections',
      label: 'Related Verses',
      subtitleClosed: 'Cross-references & Connection Map',
      subtitleOpen: 'Top 5 quoted',
      icon: <GitFork className="w-4 h-4 shrink-0" />,
      content: (
        <CrossReferencesTab
          bookId={bookId}
          chapter={chapter}
          verse={verse}
          version={version}
          compact
          isDownloaded={Boolean(studyMeta.crossrefs)}
          isDownloading={busyStudyId === 'crossrefs'}
          downloadPct={studyDlPct}
          onDownload={() => onDownloadStudyPack('crossrefs')}
          onOpenVerse={onOpenVerse}
          onInsertCrossRef={(refText, quoteText) =>
            onSaveToNote({
              topic: `${book.name} ${chapter}:${verse} → ${refText}`,
              source: version,
              text: quoteText ? `“${quoteText}”` : `Related verse: ${refText}`,
            })
          }
        />
      ),
    },
    {
      id: 'places',
      label: 'Places',
      subtitleClosed: placesSubtitle,
      subtitleOpen: placesSubtitle,
      icon: <MapPin className="w-4 h-4 shrink-0" />,
      headerAction: selectedPlace ? (
        <button
          type="button"
          onClick={() =>
            onSaveToNote({
              topic: `${selectedPlace.name} (${book.name} ${chapter})`,
              source: 'Bible Atlas',
              text: [selectedPlace.comment, selectedPlace.summary].filter(Boolean).join(' — '),
            })
          }
          className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold transition-colors"
        >
          + Note
        </button>
      ) : undefined,
      content:
        !contextData || contextData.places.length === 0 ? (
          <div className="space-y-2 text-xs text-muted-foreground">
            <p>
              No specific cities or regions are named directly in {book.name} {chapter}.
            </p>
            <button
              type="button"
              onClick={() => onOpenAtlasAtPlace('Jerusalem')}
              className="inline-flex items-center gap-1 font-bold text-secondary hover:underline"
            >
              <span>Open full Bible Atlas</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Compact Chapter Mini-Map */}
            <div className="relative rounded-xl border border-border/50 overflow-hidden bg-[#d8e6ef] dark:bg-[#232f38]">
              <svg
                viewBox={`0 0 ${MAP_SVG_W} ${MAP_SVG_H}`}
                className="w-full h-36 block"
                preserveAspectRatio="xMidYMid slice"
              >
                <g
                  transform={`translate(${MAP_SVG_W / 2}, ${MAP_SVG_H / 2}) scale(${miniMapView.scale}) translate(${miniMapView.tx - MAP_SVG_W / 2}, ${miniMapView.ty - MAP_SVG_H / 2})`}
                >
                  {MAP_LAND_PATHS.map((land) => (
                    <path
                      key={land.id}
                      d={land.d}
                      className="fill-[#efe7d8] dark:fill-[#38342f] stroke-[#bfb4a1] dark:stroke-[#524c45]"
                      strokeWidth={1 / Math.sqrt(miniMapView.scale)}
                    />
                  ))}
                  {MAP_RIVER_PATHS.map((r) => (
                    <polyline
                      key={r.id}
                      points={toMapPolyline(r.points)}
                      fill="none"
                      className="stroke-[#7db2d1] dark:stroke-[#4c7288]"
                      strokeWidth={1.6 / Math.sqrt(miniMapView.scale)}
                    />
                  ))}
                  {(() => {
                    const ordered = selectedPlace
                      ? [selectedPlace, ...contextData.places.filter((p) => p.id !== selectedPlace.id)]
                      : contextData.places;
                    const labeledIds = new Set<string>();
                    const placedCoords: [number, number][] = [];
                    const minDx = 58 / miniMapView.scale;
                    const minDy = 18 / miniMapView.scale;
                    for (const p of ordered) {
                      const [px, py] = projectLatLon(p.lat, p.lon);
                      const overlaps = placedCoords.some(
                        ([ox, oy]) => Math.abs(ox - px) < minDx && Math.abs(oy - py) < minDy
                      );
                      if (!overlaps || p.id === selectedPlace?.id) {
                        labeledIds.add(p.id);
                        placedCoords.push([px, py]);
                      }
                    }

                    return contextData.places.map((p) => {
                      const [x, y] = projectLatLon(p.lat, p.lon);
                      const isSel = selectedPlace?.id === p.id;
                      const showLabel = labeledIds.has(p.id);
                      const fill = PLACE_TYPE_COLOR[p.type] || '#b55656';
                      const r = (isSel ? 6 : 4) / Math.sqrt(miniMapView.scale);
                      return (
                        <g
                          key={p.id}
                          className="cursor-pointer"
                          onClick={() => setSelectedPlace(p)}
                        >
                          <circle
                            cx={x}
                            cy={y}
                            r={r}
                            fill={fill}
                            stroke="#ffffff"
                            strokeWidth={1.2 / Math.sqrt(miniMapView.scale)}
                          />
                          {showLabel && (
                            <text
                              x={x + r + 3 / Math.sqrt(miniMapView.scale)}
                              y={y + 3 / Math.sqrt(miniMapView.scale)}
                              className="fill-[#2f2923] dark:fill-[#f0eae1]"
                              style={{
                                fontSize: (isSel ? 10.5 : 8.5) / Math.sqrt(miniMapView.scale),
                                fontWeight: isSel ? 800 : 600,
                                paintOrder: 'stroke',
                                stroke: 'rgba(255,255,255,0.75)',
                                strokeWidth: 2 / Math.sqrt(miniMapView.scale),
                              }}
                            >
                              {p.name}
                            </text>
                          )}
                        </g>
                      );
                    });
                  })()}
                </g>
              </svg>
            </div>

            {/* Detected place chips */}
            <div className="flex flex-wrap gap-1.5">
              {contextData.places.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPlace(p)}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors',
                    selectedPlace?.id === p.id
                      ? 'bg-secondary text-secondary-foreground'
                      : 'bg-surface-low text-foreground hover:bg-surface-mid'
                  )}
                >
                  {p.name}
                </button>
              ))}
            </div>

            {/* Active place detail + Open in Atlas */}
            {selectedPlace && (
              <div className="rounded-xl bg-surface-low/65 p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold">{selectedPlace.name}</p>
                  <button
                    type="button"
                    onClick={() => onOpenAtlasAtPlace(selectedPlace.name)}
                    className="inline-flex items-center gap-0.5 text-[11px] font-bold text-secondary hover:underline"
                  >
                    <span>Open in Atlas</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </div>
                {selectedPlace.comment && (
                  <p className="text-xs text-foreground/90">{selectedPlace.comment}</p>
                )}
                {selectedPlace.summary && (
                  <p className="text-[11px] text-muted-foreground leading-relaxed">
                    {selectedPlace.summary}
                  </p>
                )}
              </div>
            )}
          </div>
        ),
    },
    {
      id: 'people',
      label: 'People',
      subtitleClosed: peopleSubtitle,
      subtitleOpen: peopleSubtitle,
      icon: <Users className="w-4 h-4 shrink-0" />,
      headerAction: selectedPerson ? (
        <button
          type="button"
          onClick={() =>
            onSaveToNote({
              topic: `${selectedPerson.name} (${book.name} ${chapter})`,
              source: 'Bible People',
              text: selectedPerson.summary || `${selectedPerson.name} appears in ${book.name} ${chapter}.`,
            })
          }
          className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold transition-colors"
        >
          + Note
        </button>
      ) : undefined,
      content:
        !contextData || contextData.people.length === 0 ? (
          <p className="text-xs text-muted-foreground">
            No named individuals detected in {book.name} {chapter}. Try downloading the full Study Pack in Library for complete verse-level people tagging.
          </p>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {contextData.people.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => setSelectedPerson(person)}
                  className={cn(
                    'px-2.5 py-1 rounded-full text-[11px] font-bold transition-colors',
                    selectedPerson?.id === person.id
                      ? 'bg-secondary text-secondary-foreground'
                      : 'bg-surface-low text-foreground hover:bg-surface-mid'
                  )}
                >
                  {person.name}
                </button>
              ))}
            </div>

            {selectedPerson && (
              <div className="rounded-xl bg-surface-low/65 p-3 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-extrabold">{selectedPerson.name}</p>
                  {(selectedPerson.birthYear || selectedPerson.deathYear) && (
                    <span className="text-[10px] font-semibold text-muted-foreground">
                      {[selectedPerson.birthYear, selectedPerson.deathYear].filter(Boolean).join(' – ')}
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  {selectedPerson.summary ||
                    `Appears in ${selectedPerson.verseCount || 'multiple'} Scripture verses.`}
                </p>
              </div>
            )}
          </div>
        ),
    },
    {
      id: 'when',
      label: 'When',
      subtitleClosed: whenSubtitle,
      subtitleOpen: whenSubtitle,
      icon: <Clock className="w-4 h-4 shrink-0" />,
      content: contextData ? (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-white text-[11px] font-bold"
              style={{ backgroundColor: contextData.era.color }}
            >
              <span>{contextData.era.label}</span>
              <span className="opacity-85">· {contextData.era.rangeLabel}</span>
            </span>
            <button
              type="button"
              onClick={() => onOpenTimelineAtEra(contextData.era.id)}
              className="inline-flex items-center gap-0.5 text-[11px] font-bold text-secondary hover:underline"
            >
              <span>Open Timeline</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {contextData.events.length > 0 && (
            <div className="space-y-1.5">
              {contextData.events.map((ev: BiblicalEvent) => (
                <div
                  key={ev.id}
                  className="rounded-xl bg-surface-low/65 px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-[10px] font-extrabold text-muted-foreground">
                      {ev.yearLabel}
                      {ev.duration ? ` · ${ev.duration}` : ''}
                    </p>
                    <p className="text-xs font-bold leading-snug">{ev.title}</p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        onSaveToNote({
                          topic: `${ev.title} (${ev.yearLabel})`,
                          source: contextData.era.label,
                          text: `${ev.title} took place around ${ev.yearLabel} during ${contextData.era.label}.`,
                        })
                      }
                      className="px-2 py-1 rounded-full bg-background border border-border/50 hover:bg-primary/25 text-[10px] font-bold transition-colors"
                    >
                      + Note
                    </button>
                    {ev.bookId && ev.chapter && ev.verse && onOpenVerse && (
                      <button
                        type="button"
                        onClick={() =>
                          onOpenVerse({
                            bookId: ev.bookId!,
                            chapter: ev.chapter!,
                            verse: ev.verse!,
                          })
                        }
                        className="px-2 py-1 rounded-full bg-background border border-border/50 text-[10px] font-bold hover:bg-surface-mid"
                      >
                        Read
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null,
    },
  ];

  return (
    <div className="space-y-3 flex-1 flex flex-col">
      {/* Shared Passage Bar */}
      <StudyPassageBar
        bookId={bookId}
        chapter={chapter}
        verse={verse}
        verseCount={chapterVerses.length || 30}
        verseText={verseText}
        verseLoading={verseLoading}
        version={version}
        allowPicker={allowPicker}
        allNotes={allNotes}
        onOpenPicker={onOpenPicker}
        onPrevVerse={() => void handlePrevVerse()}
        onNextVerse={handleNextVerse}
        onOpenInBible={
          onOpenVerse ? () => onOpenVerse({ bookId, chapter, verse }) : undefined
        }
        onOpenNote={onOpenNote}
      />

      {/* Lightweight Book Guide Disclosure (<details>) — expanded by default when opened */}
      <details
        open={bookGuideOpen}
        onToggle={(e) => setBookGuideOpen(e.currentTarget.open)}
        className="study-details rounded-2xl bg-card border border-border/60 overflow-hidden"
      >
        <summary className="study-summary px-4 py-2.5 flex items-center justify-between gap-2 text-xs">
          <div className="flex items-baseline gap-2 flex-wrap min-w-0">
            <BookOpen className="w-3.5 h-3.5 text-secondary dark:text-primary shrink-0 self-center" />
            <span className="font-extrabold shrink-0">Book Guide · {book.name}</span>
            <span className="text-[11px] text-muted-foreground leading-snug">
              {intro.author} · {intro.date}
            </span>
          </div>
          <ChevronDown className="study-disclosure-chevron w-4 h-4 text-muted-foreground shrink-0" />
        </summary>
        <div className="px-4 pb-3.5 pt-2 border-t border-border/40 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <p className="text-xs leading-relaxed text-foreground/90">{intro.theme}</p>
            <button
              type="button"
              onClick={() =>
                onSaveToNote({
                  topic: `${book.name} Overview`,
                  source: `${intro.category} · ${intro.date}`,
                  text: `${intro.theme} Key verse: ${intro.keyVerse}. Outline: ${intro.outline.join('; ')}.`,
                })
              }
              className="px-2.5 py-1 rounded-full bg-surface-low hover:bg-primary/25 text-[10px] font-bold shrink-0 transition-colors"
            >
              + Note
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 text-[10px]">
            <span className="px-2 py-0.5 rounded-full bg-surface-low font-bold text-foreground">
              Key Verse: {intro.keyVerse}
            </span>
            {intro.outline.map((part) => (
              <span
                key={part}
                className="px-2 py-0.5 rounded-full bg-surface-low/70 text-muted-foreground font-medium"
              >
                {part}
              </span>
            ))}
          </div>
        </div>
      </details>

      {studyLayout === 'tabs' ? (
        <div
          ref={tabsZoneRef}
          data-study-tabs-zone="true"
          className="flex-1 flex flex-col pb-16"
          onTouchStart={handleTabZoneTouchStart}
          onTouchEnd={handleTabZoneTouchEnd}
          onTouchCancel={() => {
            tabSwipeStartRef.current = null;
          }}
        >
          {/* Sticky Dynamic Icon-Based Section Tabs (inactive tabs collapse to icon only) */}
          <div
            data-study-sticky-bar="true"
            className="sticky z-10 -mx-4 px-4 py-1.5 bg-background/95 backdrop-blur-md border-b border-border/40"
            style={{ top: 'var(--study-sticky-top, 52px)' }}
          >
            <div
              role="tablist"
              data-study-tablist="true"
              aria-label="Passage study sections"
              onKeyDown={handleSectionTabKeyDown}
              className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5"
            >
              {sectionsConfig.map((sec) => {
                const isActive = activeSectionTab === sec.id;
                const tabId = `${tabBaseId}-tab-${sec.id}`;
                return (
                  <button
                    key={sec.id}
                    ref={(el) => {
                      tabBtnRefs.current[sec.id] = el;
                    }}
                    type="button"
                    role="tab"
                    id={tabId}
                    aria-selected={isActive}
                    aria-label={sec.label}
                    title={sec.label}
                    tabIndex={isActive ? 0 : -1}
                    onClick={() => selectSectionTab(sec.id)}
                    className={cn(
                      'min-h-9 py-1 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-all duration-200 overflow-hidden whitespace-nowrap shrink-0',
                      isActive
                        ? 'px-3.5 bg-secondary text-secondary-foreground'
                        : 'w-9 bg-surface-low text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {sec.icon}
                    {isActive && <span>{sec.label}</span>}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Active Study Section Panel (no outer gaps between hidden panels) */}
          <div className="mt-2.5">
            {sectionsConfig.map((sec) => {
              const isActive = activeSectionTab === sec.id;
              const tabId = `${tabBaseId}-tab-${sec.id}`;
              const panelId = `${tabBaseId}-panel-${sec.id}`;
              return (
                <StudyTabPanel
                  key={sec.id}
                  id={panelId}
                  tabId={tabId}
                  active={isActive}
                  slideDirection={tabSlideDir}
                  onBeforeMatch={() => selectSectionTab(sec.id)}
                  title={sec.label}
                  subtitle={sec.subtitleOpen}
                  icon={sec.icon}
                  headerAction={sec.headerAction}
                >
                  {sec.content}
                </StudyTabPanel>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {sectionsConfig.map((sec) => {
            const isOpen = openCards[sec.id];
            return (
              <DisclosureCard
                key={sec.id}
                title={sec.label}
                subtitle={isOpen ? sec.subtitleOpen : sec.subtitleClosed}
                icon={sec.icon}
                open={isOpen}
                onToggle={() => setOpenCards((s) => ({ ...s, [sec.id]: !s[sec.id] }))}
                headerAction={sec.headerAction}
              >
                {sec.content}
              </DisclosureCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
