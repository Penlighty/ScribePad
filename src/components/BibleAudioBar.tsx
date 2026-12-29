import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Download,
  FastForward,
  Loader2,
  Pause,
  Play,
  Rewind,
  Trash2,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AppSelect, type AppSelectOption } from '@/components/ui/AppSelect';
import { getTranslationLabel } from '@/services/bible';
import {
  type AudioDownloadProgress,
  BibleAudioController,
  cancelOfflineAudioDownload,
  checkOfflineAudioChapter,
  deleteOfflineAudioScope,
  discoverNarratorsForChapter,
  downloadBookOffline,
  downloadChapterOffline,
  formatBytesCompact,
  getBuiltinHumanNarrators,
  getOfflineBookChapters,
  type HumanNarratorOption,
  isNativeAndroidAudio,
  loadAudioPrefs,
  saveAudioPrefs,
} from '@/services/audio-bible';

export interface BibleAudioBarProps {
  open: boolean;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  onClose: () => void;
  version: string;
  bookId: number;
  bookName: string;
  bookAbbr: string;
  chapter: number;
  totalChapters: number;
  verses: Array<{ verse: number; text: string }>;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onOpenBookPicker: () => void;
  onActiveVerseChange: (verse: number | null) => void;
  onPlayingChange?: (playing: boolean) => void;
  jumpToVerseRequest?: { verse: number; seq: number } | null;
  isImmersive?: boolean;
  hideVisual?: boolean;
}

const SPEED_OPTIONS: AppSelectOption[] = [
  { value: '0.75', label: '0.75x — Slow', triggerLabel: '0.75x' },
  { value: '0.9', label: '0.9x — Calm', triggerLabel: '0.9x' },
  { value: '1', label: '1x — Normal', triggerLabel: '1x' },
  { value: '1.15', label: '1.15x — Crisp', triggerLabel: '1.15x' },
  { value: '1.25', label: '1.25x — Fast', triggerLabel: '1.25x' },
  { value: '1.5', label: '1.5x — Study', triggerLabel: '1.5x' },
];

const SLEEP_OPTIONS: AppSelectOption[] = [
  { value: 'off', label: 'Timer Off', hint: 'Continue playing chapters' },
  { value: 'chapter', label: 'End of chapter', hint: 'Stop after this chapter finishes' },
  { value: '15', label: '15 minutes', hint: 'Pause automatically in 15 min' },
  { value: '30', label: '30 minutes', hint: 'Pause automatically in 30 min' },
  { value: '45', label: '45 minutes', hint: 'Pause automatically in 45 min' },
  { value: '60', label: '60 minutes', hint: 'Pause automatically in 1 hour' },
];

function formatClockTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getEditionHeading(versionId: string): { title: string; credit: string } {
  const upper = versionId.trim().toUpperCase();
  if (upper === 'BSB') {
    return { title: 'Berean Standard Bible (BSB)', credit: 'Open Use · Berean Bible' };
  }
  if (upper === 'KJV') {
    return { title: 'King James Version (KJV)', credit: 'Wordproject · Classic Edition' };
  }
  return { title: `${getTranslationLabel(upper)} Audio Bible`, credit: 'Open License Audio' };
}

export function BibleAudioBar({
  open,
  expanded,
  onExpandedChange,
  onClose,
  version,
  bookId,
  bookName,
  bookAbbr,
  chapter,
  totalChapters,
  verses,
  onPrevChapter,
  onNextChapter,
  onOpenBookPicker,
  onActiveVerseChange,
  onPlayingChange,
  jumpToVerseRequest,
  isImmersive = false,
  hideVisual = false,
}: BibleAudioBarProps) {
  const [prefs, setPrefs] = useState(() => loadAudioPrefs());
  const [showOfflineTray, setShowOfflineTray] = useState(false);

  // Playback state
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [activeVerse, setActiveVerse] = useState<number | null>(null);
  const [isOfflineFile, setIsOfflineFile] = useState(false);
  const [syncMode, setSyncMode] = useState<'exact' | 'estimated' | 'none'>('none');
  const [syncOffsetSec, setSyncOffsetSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Sleep timer state
  const [sleepMode, setSleepMode] = useState<'off' | 'chapter' | '15' | '30' | '45' | '60'>('off');
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number | null>(null);

  // Narrators
  const [humanNarrators, setHumanNarrators] = useState<HumanNarratorOption[]>(() =>
    getBuiltinHumanNarrators(version)
  );
  const [resolvedUrls, setResolvedUrls] = useState<
    Record<string, { mp3Url: string; timingUrl: string }>
  >({});

  // Offline download state
  const [chapterOfflineBytes, setChapterOfflineBytes] = useState<number>(0);
  const [bookOfflineChapters, setBookOfflineChapters] = useState<number[]>([]);
  const [bookOfflineBytes, setBookOfflineBytes] = useState<number>(0);
  const [downloadProgress, setDownloadProgress] = useState<AudioDownloadProgress | null>(null);
  const [downloadNote, setDownloadNote] = useState<string | null>(null);

  const nativeSupported = useMemo(() => isNativeAndroidAudio(), []);
  const controllerRef = useRef<BibleAudioController | null>(null);
  const wasPlayingRef = useRef(false);
  const lastChapterSignatureRef = useRef('');
  const onNextChapterRef = useRef(onNextChapter);
  const autoAdvanceRef = useRef(prefs.autoAdvance);
  const sleepModeRef = useRef(sleepMode);
  onNextChapterRef.current = onNextChapter;
  autoAdvanceRef.current = prefs.autoAdvance;
  sleepModeRef.current = sleepMode;

  const updatePrefs = useCallback((patch: Partial<typeof prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveAudioPrefs(next);
      return next;
    });
  }, []);

  const selectedNarrator = useMemo(() => {
    if (humanNarrators.length === 0) return null;
    const savedId = prefs.narratorByTranslation[version.toUpperCase()];
    return humanNarrators.find((n) => n.id === savedId) || humanNarrators[0];
  }, [humanNarrators, prefs.narratorByTranslation, version]);

  // Init controller
  useEffect(() => {
    const ctrl = new BibleAudioController({
      manageWakeLock: false,
      onStateChange: (st) => {
        setPlaying(st.playing);
        setLoading(st.loading);
        setCurrentTime(st.currentTime);
        setDuration(st.duration);
        setActiveVerse(st.activeVerse);
        setIsOfflineFile(st.isOfflineFile);
        setSyncMode(st.syncMode);
        setSyncOffsetSec(st.syncOffsetSec);
        setErrorMsg(st.error);
        wasPlayingRef.current = st.playing || st.loading;
      },
      onChapterCompleted: () => {
        if (sleepModeRef.current === 'chapter') {
          wasPlayingRef.current = false;
          setSleepMode('off');
          setSleepRemainingSec(null);
          return;
        }
        if (autoAdvanceRef.current) {
          wasPlayingRef.current = true;
          onNextChapterRef.current();
        } else {
          wasPlayingRef.current = false;
        }
      },
    });
    controllerRef.current = ctrl;
    return () => {
      void ctrl.stop();
      controllerRef.current = null;
    };
  }, []);

  // Forward playback/activeVerse state to BiblePane
  useEffect(() => {
    onPlayingChange?.(playing);
    onActiveVerseChange(playing && activeVerse !== null ? activeVerse : null);
  }, [activeVerse, playing, onActiveVerseChange, onPlayingChange]);

  // Reset when closed externally
  useEffect(() => {
    if (!open && controllerRef.current) {
      wasPlayingRef.current = false;
      setSleepMode('off');
      setSleepRemainingSec(null);
      void controllerRef.current.stop();
    }
  }, [open]);

  // Minute-based sleep timer countdown
  useEffect(() => {
    if (!open || sleepRemainingSec === null) return;
    if (sleepRemainingSec <= 0) {
      setSleepMode('off');
      setSleepRemainingSec(null);
      wasPlayingRef.current = false;
      void controllerRef.current?.pause();
      return;
    }
    const timer = setInterval(() => {
      setSleepRemainingSec((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => clearInterval(timer);
  }, [open, sleepRemainingSec]);

  // Discover all narrators for this chapter
  useEffect(() => {
    let cancelled = false;
    setHumanNarrators(getBuiltinHumanNarrators(version));
    void discoverNarratorsForChapter(version, bookAbbr, chapter).then((res) => {
      if (cancelled) return;
      setHumanNarrators(res.narrators);
      setResolvedUrls(res.directUrls);
    });
    return () => {
      cancelled = true;
    };
  }, [version, bookAbbr, chapter]);

  const refreshOfflineStatus = useCallback(async () => {
    if (!selectedNarrator) {
      setChapterOfflineBytes(0);
      setBookOfflineChapters([]);
      setBookOfflineBytes(0);
      return;
    }
    const [chStat, bkStat] = await Promise.all([
      checkOfflineAudioChapter(
        selectedNarrator.translationId,
        selectedNarrator.id,
        bookAbbr,
        chapter
      ),
      getOfflineBookChapters(selectedNarrator.translationId, selectedNarrator.id, bookAbbr),
    ]);
    setChapterOfflineBytes(chStat.exists ? chStat.size : 0);
    setBookOfflineChapters(bkStat.chapters);
    setBookOfflineBytes(bkStat.totalBytes);
  }, [selectedNarrator, bookAbbr, chapter]);

  useEffect(() => {
    if (!open) return;
    void refreshOfflineStatus();
  }, [open, refreshOfflineStatus]);

  // Keep controller's verse list fresh for calibrated KJV/Gilbert tracking when verses load
  useEffect(() => {
    if (open && controllerRef.current && verses.length > 0) {
      controllerRef.current.updateChapterVerses(verses);
    }
  }, [open, verses]);

  const startPlayback = useCallback(
    async (opts?: { startVerse?: number; overrideNarrator?: HumanNarratorOption }) => {
      const ctrl = controllerRef.current;
      const narr = opts?.overrideNarrator ?? selectedNarrator;
      if (!ctrl || !narr) return;
      setErrorMsg(null);
      await ctrl.playHumanChapter({
        narrator: narr,
        bookId,
        bookAbbr,
        chapter,
        verses,
        speed: prefs.speed,
        startVerse: opts?.startVerse,
        resolvedUrl: resolvedUrls[narr.id],
      });
    },
    [selectedNarrator, bookId, bookAbbr, chapter, verses, prefs.speed, resolvedUrls]
  );

  // Auto-advance seamlessly when chapter changes while actively listening
  useEffect(() => {
    if (!open) return;
    const sig = `${version}:${bookAbbr}:${chapter}`;
    if (!lastChapterSignatureRef.current) {
      lastChapterSignatureRef.current = sig;
      return;
    }
    if (lastChapterSignatureRef.current !== sig) {
      lastChapterSignatureRef.current = sig;
      if (wasPlayingRef.current) {
        void startPlayback();
      } else {
        setCurrentTime(0);
        setDuration(0);
        setActiveVerse(null);
      }
    }
  }, [open, version, bookAbbr, chapter, startPlayback]);

  // Listen from selected verse trigger
  const lastJumpSeqRef = useRef(0);
  useEffect(() => {
    if (!open || !jumpToVerseRequest) return;
    if (jumpToVerseRequest.seq === lastJumpSeqRef.current) return;
    lastJumpSeqRef.current = jumpToVerseRequest.seq;

    const targetV = jumpToVerseRequest.verse;
    if (playing && controllerRef.current) {
      void controllerRef.current.jumpToVerse(targetV).then((jumped) => {
        if (!jumped) void startPlayback({ startVerse: targetV });
      });
    } else {
      void startPlayback({ startVerse: targetV });
    }
  }, [open, jumpToVerseRequest, playing, startPlayback]);

  const handleClose = useCallback(() => {
    wasPlayingRef.current = false;
    setSleepMode('off');
    setSleepRemainingSec(null);
    void controllerRef.current?.stop();
    onActiveVerseChange(null);
    onPlayingChange?.(false);
    onClose();
  }, [onActiveVerseChange, onClose, onPlayingChange]);

  const handleTogglePlayPause = useCallback(async () => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (playing) {
      await ctrl.pause();
    } else if (!loading && currentTime > 0 && duration > 0) {
      await ctrl.resume();
    } else {
      await startPlayback();
    }
  }, [playing, loading, currentTime, duration, startPlayback]);

  const handleNarratorChange = useCallback(
    async (narratorId: string) => {
      const found = humanNarrators.find((n) => n.id === narratorId);
      if (!found) return;
      updatePrefs({
        preferDeviceTts: false,
        narratorByTranslation: {
          ...prefs.narratorByTranslation,
          [version.toUpperCase()]: found.id,
        },
      });
      if (playing || loading) {
        await startPlayback({ overrideNarrator: found });
      }
    },
    [humanNarrators, loading, playing, prefs.narratorByTranslation, startPlayback, updatePrefs, version]
  );

  const handleSpeedChange = useCallback(
    async (val: string) => {
      const spd = Number(val) || 1.0;
      updatePrefs({ speed: spd });
      await controllerRef.current?.setSpeed(spd);
    },
    [updatePrefs]
  );

  const handleSleepChange = useCallback((val: string) => {
    const mode = val as typeof sleepMode;
    setSleepMode(mode);
    if (mode === 'off' || mode === 'chapter') {
      setSleepRemainingSec(null);
    } else {
      const mins = Number(mode) || 15;
      setSleepRemainingSec(mins * 60);
    }
  }, []);

  const narratorOptions = useMemo<AppSelectOption[]>(() => {
    return humanNarrators.map((n) => ({
      value: n.id,
      label: n.name,
      triggerLabel: n.name,
      group: `${version.toUpperCase()} Narrators`,
      hint: n.subtitle,
      badge: n.hasVerseTimings ? 'Synced' : 'Smart Sync',
    }));
  }, [humanNarrators, version]);

  const handleDownloadChapter = useCallback(async () => {
    if (!selectedNarrator) return;
    if (!nativeSupported) {
      setDownloadNote(
        'Offline MP3 download saves directly to your phone in the ScribePad Android app.'
      );
      return;
    }
    setDownloadNote(null);
    setDownloadProgress({
      jobId: 'chapter',
      completedFiles: 0,
      totalFiles: 1,
      book: bookAbbr,
      chapter,
      downloadedBytes: 0,
      progress: 0,
    });
    try {
      await downloadChapterOffline(selectedNarrator, bookId, bookAbbr, chapter, (p) =>
        setDownloadProgress(p)
      );
      setDownloadProgress(null);
      await refreshOfflineStatus();
    } catch (e: any) {
      setDownloadProgress(null);
      setDownloadNote(e?.message || 'Chapter download failed.');
    }
  }, [bookAbbr, bookId, chapter, nativeSupported, refreshOfflineStatus, selectedNarrator]);

  const handleDownloadBook = useCallback(async () => {
    if (!selectedNarrator) return;
    if (!nativeSupported) {
      setDownloadNote(
        'Offline MP3 download saves directly to your phone in the ScribePad Android app.'
      );
      return;
    }
    setDownloadNote(null);
    setDownloadProgress({
      jobId: 'book',
      completedFiles: 0,
      totalFiles: totalChapters,
      book: bookAbbr,
      chapter: 1,
      downloadedBytes: 0,
      progress: 0,
    });
    try {
      await downloadBookOffline(selectedNarrator, bookId, bookAbbr, totalChapters, (p) =>
        setDownloadProgress(p)
      );
      setDownloadProgress(null);
      await refreshOfflineStatus();
    } catch (e: any) {
      setDownloadProgress(null);
      setDownloadNote(e?.message || 'Book audio download failed.');
    }
  }, [bookAbbr, bookId, nativeSupported, refreshOfflineStatus, selectedNarrator, totalChapters]);

  const handleDeleteBookOffline = useCallback(async () => {
    if (!selectedNarrator) return;
    await deleteOfflineAudioScope({
      translation: selectedNarrator.translationId,
      narrator: selectedNarrator.id,
      book: bookAbbr,
    });
    await refreshOfflineStatus();
  }, [bookAbbr, refreshOfflineStatus, selectedNarrator]);

  if (!open || !selectedNarrator || hideVisual) return null;

  const edition = getEditionHeading(version);
  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  // STATE B: Minimized Floating Read-Along Dock (inspired by screenshot 2)
  if (!expanded) {
    return (
      <div
        className={cn(
          'absolute bottom-2.5 left-3 right-3 z-30 flex items-center gap-2.5 transition-[transform,opacity] duration-200 ease-out',
          isImmersive && !playing && !loading
            ? 'opacity-0 translate-y-4 pointer-events-none'
            : 'opacity-100 translate-y-0'
        )}
        data-testid="bible-audio-mini"
      >
        {/* Left Floating Circular Play / Pause */}
        <button
          type="button"
          onClick={handleTogglePlayPause}
          aria-label={playing ? 'Pause audio' : 'Play audio'}
          data-testid="audio-play-pause"
          className="w-11 h-11 rounded-full bg-card/95 backdrop-blur-md border border-border/60 shadow-md flex items-center justify-center shrink-0 text-foreground active:scale-95 transition-transform"
        >
          {loading ? (
            <Loader2 className="w-4.5 h-4.5 animate-spin" />
          ) : playing ? (
            <Pause className="w-4.5 h-4.5 fill-current" />
          ) : (
            <Play className="w-4.5 h-4.5 fill-current ml-0.5" />
          )}
        </button>

        {/* Right Floating Chapter Navigation + Expand Sheet Pill */}
        <div className="flex-1 h-11 rounded-full bg-card/95 backdrop-blur-md border border-border/60 shadow-md px-1.5 flex items-center justify-between gap-1 min-w-0">
          <button
            type="button"
            onClick={onPrevChapter}
            disabled={bookId === 1 && chapter === 1}
            className="w-9 h-9 rounded-full hover:bg-surface-mid disabled:opacity-30 flex items-center justify-center transition-colors shrink-0"
            aria-label="Previous chapter"
            title="Previous chapter"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <div className="flex-1 min-w-0 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={onOpenBookPicker}
              className="text-xs font-bold text-foreground hover:opacity-80 truncate"
            >
              {bookName} {chapter}
            </button>

            <button
              type="button"
              onClick={() => onExpandedChange(true)}
              data-testid="audio-expand-toggle"
              aria-label="Expand audio player"
              title="Open audio player sheet"
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-low hover:bg-surface-mid text-[10.5px] font-semibold text-muted-foreground hover:text-foreground shrink-0 transition-colors"
            >
              <Volume2 className="w-3 h-3 text-primary" />
              {activeVerse !== null && playing ? (
                <span>v.{activeVerse}</span>
              ) : (
                <span>{version.toUpperCase()}</span>
              )}
              <ChevronUp className="w-3 h-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={onNextChapter}
            disabled={bookId === 66 && chapter === totalChapters}
            className="w-9 h-9 rounded-full hover:bg-surface-mid disabled:opacity-30 flex items-center justify-center transition-colors shrink-0"
            aria-label="Next chapter"
            title="Next chapter"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  }

  // STATE A: Calm Expanded Bottom Sheet (inspired by screenshot 1)
  return (
    <div
      className="absolute bottom-0 left-0 right-0 z-30 rounded-t-[28px] bg-card/98 backdrop-blur-xl border-t border-border/50 shadow-[0_-10px_36px_rgba(0,0,0,0.12)] px-5 pt-2.5 pb-4"
      data-testid="bible-audio-bar"
    >
      {/* Top Row: Centered Collapse Chevron + Right Close Button */}
      <div className="relative flex items-center justify-center h-7 mb-1.5">
        <button
          type="button"
          onClick={() => onExpandedChange(false)}
          aria-label="Minimize audio player"
          title="Minimize to read along"
          data-testid="audio-expand-toggle"
          className="px-6 py-1 rounded-full text-foreground/75 hover:text-foreground hover:bg-muted/60 transition-colors"
        >
          <ChevronDown className="w-5 h-5" />
        </button>

        <button
          type="button"
          onClick={handleClose}
          aria-label="Close audio player"
          title="Close audio player"
          data-testid="audio-close"
          className="absolute right-0 w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Centered Edition Title & Narration Attribution */}
      <div className="text-center space-y-0.5 mb-3.5">
        <h3 className="text-[16px] font-bold tracking-tight text-foreground leading-snug">
          {edition.title}
        </h3>
        <p className="text-[12px] text-muted-foreground flex items-center justify-center gap-1.5 flex-wrap">
          <span>{edition.credit}</span>
          <span>·</span>
          <span className="font-medium text-foreground/80">
            {bookName} {chapter}
          </span>
          {isOfflineFile && (
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
              <Check className="w-2.5 h-2.5" />
              Offline
            </span>
          )}
          {activeVerse !== null && playing && (
            <span className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-primary/15 text-primary text-[10px] font-bold">
              v.{activeVerse}
            </span>
          )}
        </p>
      </div>

      {/* Centered Switch Narrator Pill (AppSelect) */}
      <div className="flex justify-center mb-5">
        <AppSelect
          value={selectedNarrator.id}
          options={narratorOptions}
          onChange={handleNarratorChange}
          ariaLabel="Switch narrator"
          menuTitle="Switch Narrator"
          menuMinWidth={240}
          align="auto"
          triggerClassName="px-4 py-1.5 rounded-full border border-border/70 bg-background/85 hover:bg-surface-low text-[12px] font-semibold text-foreground gap-2 shadow-xs"
          customTrigger={
            <span className="inline-flex items-center gap-1.5">
              <AudioLines className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span>
                {humanNarrators.length > 1 ? 'Switch Narrator' : 'Narrator'}
              </span>
              <span className="text-muted-foreground font-normal">
                · {selectedNarrator.name.split(' ')[0]}
              </span>
            </span>
          }
        />
      </div>

      {/* Big Centered Rewind · Play/Pause · FastForward Transport */}
      <div className="flex items-center justify-center gap-9 mb-5">
        <button
          type="button"
          onClick={onPrevChapter}
          disabled={bookId === 1 && chapter === 1}
          aria-label="Previous chapter"
          title="Previous chapter"
          className="p-2.5 rounded-full text-foreground/85 hover:text-foreground hover:bg-muted/60 disabled:opacity-30 active:scale-95 transition-all"
        >
          <Rewind className="w-7 h-7 fill-current" />
        </button>

        <button
          type="button"
          onClick={handleTogglePlayPause}
          aria-label={playing ? 'Pause audio' : 'Play audio'}
          data-testid="audio-play-pause"
          className="w-14 h-14 rounded-full bg-foreground text-background hover:opacity-90 flex items-center justify-center shadow-md active:scale-95 transition-all"
        >
          {loading ? (
            <Loader2 className="w-6 h-6 animate-spin" />
          ) : playing ? (
            <Pause className="w-7 h-7 fill-current" />
          ) : (
            <Play className="w-7 h-7 fill-current ml-0.5" />
          )}
        </button>

        <button
          type="button"
          onClick={onNextChapter}
          disabled={bookId === 66 && chapter === totalChapters}
          aria-label="Next chapter"
          title="Next chapter"
          className="p-2.5 rounded-full text-foreground/85 hover:text-foreground hover:bg-muted/60 disabled:opacity-30 active:scale-95 transition-all"
        >
          <FastForward className="w-7 h-7 fill-current" />
        </button>
      </div>

      {/* Clean Full-Width Scrubber + Left/Right Times Underneath (0 collision risk) */}
      <div className="space-y-1.5 mb-3">
        <div className="relative h-5 flex items-center">
          <div className="w-full h-1 rounded-full bg-muted overflow-hidden">
            <div
              className="h-full bg-foreground/85 transition-[width] duration-150"
              style={{ width: `${progressPct}%` }}
            />
          </div>
          <div
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-foreground shadow-sm"
            style={{ left: `${progressPct}%` }}
          />
          <input
            type="range"
            aria-label="Seek chapter audio"
            min={0}
            max={Math.max(duration, 1)}
            step={0.5}
            value={Math.min(duration || 0, currentTime)}
            onChange={(e) => {
              void controllerRef.current?.seekTo(Number(e.target.value));
            }}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer m-0"
          />
        </div>

        <div className="flex items-center justify-between text-[11px] font-medium tabular-nums text-muted-foreground">
          <span>{formatClockTime(currentTime)}</span>
          <span>{formatClockTime(duration)}</span>
        </div>
      </div>

      {/* Error Alert Banner */}
      {errorMsg && (
        <div className="mb-2.5 px-3 py-1.5 rounded-xl bg-destructive/10 text-destructive text-[11.5px] flex items-center gap-2">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span className="flex-1">{errorMsg}</span>
        </div>
      )}

      {/* Optional Expandable Offline Cache Drawer */}
      {showOfflineTray && (
        <div className="mb-3 rounded-2xl bg-muted/45 border border-border/50 p-3 space-y-2 text-[12px]">
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="font-semibold text-foreground flex items-center gap-1.5">
                <AudioLines className="w-3.5 h-3.5 text-primary" />
                <span>Offline MP3 Storage</span>
                <span className="text-[11px] font-normal text-muted-foreground">
                  ({bookOfflineChapters.length}/{totalChapters} in {bookName}
                  {bookOfflineBytes > 0 ? ` · ${formatBytesCompact(bookOfflineBytes)}` : ''})
                </span>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Save chapters or the full book for zero-data listening
              </p>
            </div>
            {bookOfflineChapters.length > 0 && (
              <button
                type="button"
                onClick={handleDeleteBookOffline}
                title={`Delete saved ${bookName} audio`}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {downloadProgress ? (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-foreground">
                  Saving {downloadProgress.book} {downloadProgress.chapter} ({downloadProgress.completedFiles}/
                  {downloadProgress.totalFiles}) · {formatBytesCompact(downloadProgress.downloadedBytes)}
                </span>
                <button
                  type="button"
                  onClick={() => void cancelOfflineAudioDownload(downloadProgress.jobId)}
                  className="text-destructive font-semibold hover:underline"
                >
                  Cancel
                </button>
              </div>
              <div className="h-1.5 w-full rounded-full bg-background overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-150"
                  style={{ width: `${downloadProgress.progress}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleDownloadChapter}
                className={cn(
                  'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium border transition-colors',
                  chapterOfflineBytes > 0
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-background hover:bg-muted border-border/60 text-foreground'
                )}
              >
                {chapterOfflineBytes > 0 ? (
                  <>
                    <Check className="w-3 h-3" />
                    Ch. {chapter} Saved ({formatBytesCompact(chapterOfflineBytes)})
                  </>
                ) : (
                  <>
                    <Download className="w-3 h-3" />
                    Save Ch. {chapter}
                  </>
                )}
              </button>

              {bookOfflineChapters.length < totalChapters && (
                <button
                  type="button"
                  onClick={handleDownloadBook}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11.5px] font-medium bg-background hover:bg-muted border border-border/60 text-foreground transition-colors"
                >
                  <Download className="w-3 h-3" />
                  Save All {bookName} ({totalChapters} ch)
                </button>
              )}

              <label className="inline-flex items-center gap-1.5 ml-auto cursor-pointer select-none text-[11px] text-muted-foreground">
                <input
                  type="checkbox"
                  checked={prefs.autoAdvance}
                  onChange={(e) => updatePrefs({ autoAdvance: e.target.checked })}
                  className="rounded accent-primary w-3.5 h-3.5"
                />
                Auto-advance
              </label>
            </div>
          )}

          {downloadNote && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300">{downloadNote}</p>
          )}

          {syncMode === 'estimated' && (
            <div className="pt-2 border-t border-border/40 flex items-center justify-between gap-2 text-[11px]">
              <span className="text-muted-foreground">
                Smart verse sync{' '}
                <strong className="text-foreground">
                  ({syncOffsetSec === 0 ? 'auto' : `${syncOffsetSec > 0 ? '+' : ''}${syncOffsetSec}s`})
                </strong>
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => controllerRef.current?.setSyncOffset(syncOffsetSec - 2)}
                  className="px-2 py-0.5 rounded-md bg-background hover:bg-muted border border-border/60 font-medium text-foreground"
                >
                  -2s
                </button>
                {syncOffsetSec !== 0 && (
                  <button
                    type="button"
                    onClick={() => controllerRef.current?.setSyncOffset(0)}
                    className="px-2 py-0.5 rounded-md bg-background hover:bg-muted border border-border/60 text-muted-foreground"
                  >
                    Reset
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => controllerRef.current?.setSyncOffset(syncOffsetSec + 2)}
                  className="px-2 py-0.5 rounded-md bg-background hover:bg-muted border border-border/60 font-medium text-foreground"
                >
                  +2s
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Calm Bottom Utility Row: Left Speed | Center Offline Pill | Right Sleep Timer Clock */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <AppSelect
          value={String(prefs.speed)}
          options={SPEED_OPTIONS}
          onChange={handleSpeedChange}
          ariaLabel="Playback speed"
          menuTitle="Playback Speed"
          menuMinWidth={165}
          align="left"
          triggerClassName="px-2.5 py-1 rounded-full bg-transparent hover:bg-muted/60 border-transparent text-[13px] font-semibold text-foreground"
          customTrigger={<span>{prefs.speed}x</span>}
        />

        <button
          type="button"
          onClick={() => setShowOfflineTray((v) => !v)}
          data-testid="audio-offline-toggle"
          className={cn(
            'inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-medium transition-colors',
            showOfflineTray || chapterOfflineBytes > 0
              ? 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300'
              : 'text-muted-foreground hover:text-foreground hover:bg-muted/60'
          )}
        >
          {chapterOfflineBytes > 0 ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>Ch. {chapter} Saved</span>
            </>
          ) : (
            <>
              <Download className="w-3.5 h-3.5" />
              <span>Offline MP3</span>
            </>
          )}
        </button>

        <AppSelect
          value={sleepMode}
          options={SLEEP_OPTIONS}
          onChange={handleSleepChange}
          ariaLabel="Sleep timer"
          menuTitle="Sleep Timer"
          menuMinWidth={210}
          align="right"
          triggerClassName={cn(
            'px-2 py-1.5 rounded-full bg-transparent hover:bg-muted/60 border-transparent',
            sleepMode !== 'off' ? 'text-primary' : 'text-foreground/80'
          )}
          title={
            sleepRemainingSec !== null
              ? `Sleep in ${Math.ceil(sleepRemainingSec / 60)}m`
              : sleepMode === 'chapter'
                ? 'Stops at end of chapter'
                : 'Sleep timer'
          }
          customTrigger={
            <span className="inline-flex items-center gap-1">
              {sleepRemainingSec !== null && (
                <span className="text-[11px] font-semibold tabular-nums">
                  {Math.ceil(sleepRemainingSec / 60)}m
                </span>
              )}
              {sleepMode === 'chapter' && (
                <span className="text-[10.5px] font-semibold">Ch</span>
              )}
              <Clock className="w-4.5 h-4.5" />
            </span>
          }
        />
      </div>
    </div>
  );
}
