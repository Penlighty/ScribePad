import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Headphones,
  Loader2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Square,
  Trash2,
  Volume2,
  WifiOff,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { AppSelect, type AppSelectOption } from '@/components/ui/AppSelect';
import {
  type AudioDownloadProgress,
  type AudioSourceMode,
  BibleAudioController,
  cancelOfflineAudioDownload,
  checkOfflineAudioChapter,
  deleteOfflineAudioScope,
  type DeviceTtsVoice,
  discoverNarratorsForChapter,
  downloadBookOffline,
  downloadChapterOffline,
  formatAudioTime,
  formatBytesCompact,
  getBuiltinHumanNarrators,
  getOfflineBookChapters,
  HUMAN_AUDIO_TRANSLATION_SUMMARIES,
  type HumanNarratorOption,
  isNativeAndroidAudio,
  listDeviceTtsVoices,
  loadAudioPrefs,
  saveAudioPrefs,
} from '@/services/audio-bible';

export interface BibleAudioBarProps {
  open: boolean;
  onClose: () => void;
  version: string;
  onSwitchVersion?: (versionId: string) => void;
  bookId: number;
  bookName: string;
  bookAbbr: string;
  chapter: number;
  totalChapters: number;
  verses: Array<{ verse: number; text: string }>;
  onPrevChapter: () => void;
  onNextChapter: () => void;
  onActiveVerseChange: (verse: number | null) => void;
  jumpToVerseRequest?: { verse: number; seq: number } | null;
  bottomOffsetPx?: number;
}

const SPEED_OPTIONS: AppSelectOption[] = [
  { value: '0.75', label: '0.75x — Slow', triggerLabel: '0.75x' },
  { value: '0.9', label: '0.9x — Calm', triggerLabel: '0.9x' },
  { value: '1', label: '1.0x — Normal', triggerLabel: '1.0x' },
  { value: '1.15', label: '1.15x — Crisp', triggerLabel: '1.15x' },
  { value: '1.25', label: '1.25x — Fast', triggerLabel: '1.25x' },
  { value: '1.5', label: '1.5x — Study', triggerLabel: '1.5x' },
];

export function BibleAudioBar({
  open,
  onClose,
  version,
  onSwitchVersion,
  bookId,
  bookName,
  bookAbbr,
  chapter,
  totalChapters,
  verses,
  onPrevChapter,
  onNextChapter,
  onActiveVerseChange,
  jumpToVerseRequest,
  bottomOffsetPx = 58,
}: BibleAudioBarProps) {
  const [prefs, setPrefs] = useState(() => loadAudioPrefs());
  const [expanded, setExpanded] = useState(false);

  // Player live status
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [activeVerse, setActiveVerse] = useState<number | null>(null);
  const [isOfflineFile, setIsOfflineFile] = useState(false);
  const [sourceMode, setSourceMode] = useState<AudioSourceMode>('human');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Narrators & Device voices
  const [humanNarrators, setHumanNarrators] = useState<HumanNarratorOption[]>(() =>
    getBuiltinHumanNarrators(version)
  );
  const [resolvedUrls, setResolvedUrls] = useState<
    Record<string, { mp3Url: string; timingUrl: string }>
  >({});
  const [ttsVoices, setTtsVoices] = useState<DeviceTtsVoice[]>([]);

  // Offline download status (Android APK)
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
  onNextChapterRef.current = onNextChapter;
  autoAdvanceRef.current = prefs.autoAdvance;

  const updatePrefs = useCallback((patch: Partial<typeof prefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveAudioPrefs(next);
      return next;
    });
  }, []);

  // Determine effective narrator / mode for current translation
  const selectedHumanNarrator = useMemo(() => {
    if (humanNarrators.length === 0) return null;
    const savedId = prefs.narratorByTranslation[version.toUpperCase()];
    return humanNarrators.find((n) => n.id === savedId) || humanNarrators[0];
  }, [humanNarrators, prefs.narratorByTranslation, version]);

  const effectiveMode: AudioSourceMode =
    humanNarrators.length > 0 && !prefs.preferDeviceTts ? 'human' : 'tts';

  // Init singleton playback controller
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
        setSourceMode(st.sourceMode);
        setErrorMsg(st.error);
        wasPlayingRef.current = st.playing || st.loading;
      },
      onChapterCompleted: () => {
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

  // Ensure playback halts cleanly when drawer is closed externally
  useEffect(() => {
    if (!open && controllerRef.current) {
      wasPlayingRef.current = false;
      void controllerRef.current.stop();
    }
  }, [open]);

  // Forward active verse to BiblePane for synchronized highlighting & smooth scroll
  useEffect(() => {
    onActiveVerseChange(playing || activeVerse !== null ? activeVerse : null);
  }, [activeVerse, playing, onActiveVerseChange]);

  // Discover available narrators for the open translation + chapter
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

  // Lazy-load device TTS voices when drawer opens or when in TTS mode
  useEffect(() => {
    if (!open) return;
    if (ttsVoices.length > 0) return;
    void listDeviceTtsVoices().then((list) => {
      if (list.length > 0) setTtsVoices(list);
    });
  }, [open, effectiveMode, ttsVoices.length]);

  // Refresh offline cache status for current chapter & book
  const refreshOfflineStatus = useCallback(async () => {
    if (!selectedHumanNarrator) {
      setChapterOfflineBytes(0);
      setBookOfflineChapters([]);
      setBookOfflineBytes(0);
      return;
    }
    const [chStat, bkStat] = await Promise.all([
      checkOfflineAudioChapter(
        selectedHumanNarrator.translationId,
        selectedHumanNarrator.id,
        bookAbbr,
        chapter
      ),
      getOfflineBookChapters(selectedHumanNarrator.translationId, selectedHumanNarrator.id, bookAbbr),
    ]);
    setChapterOfflineBytes(chStat.exists ? chStat.size : 0);
    setBookOfflineChapters(bkStat.chapters);
    setBookOfflineBytes(bkStat.totalBytes);
  }, [selectedHumanNarrator, bookAbbr, chapter]);

  useEffect(() => {
    if (!open) return;
    void refreshOfflineStatus();
  }, [open, refreshOfflineStatus]);

  const startPlayback = useCallback(
    async (opts?: { startVerse?: number; overrideMode?: AudioSourceMode; overrideNarrator?: HumanNarratorOption }) => {
      const ctrl = controllerRef.current;
      if (!ctrl) return;
      setErrorMsg(null);

      const mode = opts?.overrideMode ?? effectiveMode;
      const narr = opts?.overrideNarrator ?? selectedHumanNarrator;

      if (mode === 'human' && narr) {
        await ctrl.playHumanChapter({
          narrator: narr,
          bookId,
          bookAbbr,
          chapter,
          speed: prefs.speed,
          startVerse: opts?.startVerse,
          resolvedUrl: resolvedUrls[narr.id],
        });
      } else {
        await ctrl.playTtsChapter({
          verses,
          startVerse: opts?.startVerse,
          rate: prefs.speed,
          voiceName: prefs.ttsVoiceName,
        });
      }
    },
    [effectiveMode, selectedHumanNarrator, bookId, bookAbbr, chapter, prefs.speed, prefs.ttsVoiceName, resolvedUrls, verses]
  );

  // Auto-continue playback cleanly when chapter/book/version advances while active
  useEffect(() => {
    if (!open) return;
    const sig = `${version}:${bookAbbr}:${chapter}:${verses.length > 0 ? verses[0].verse : '0'}:${verses.length}`;
    if (!lastChapterSignatureRef.current) {
      lastChapterSignatureRef.current = sig;
      return;
    }
    if (lastChapterSignatureRef.current !== sig) {
      lastChapterSignatureRef.current = sig;
      if (wasPlayingRef.current && verses.length > 0) {
        void startPlayback();
      } else if (!wasPlayingRef.current) {
        setCurrentTime(0);
        setDuration(0);
        setActiveVerse(null);
      }
    }
  }, [open, version, bookAbbr, chapter, verses, startPlayback]);

  // Handle "Listen from v.N" jump requests triggered from verse selection toolbar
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

  // Stop audio when user closes the Audio Bar
  const handleClose = useCallback(() => {
    wasPlayingRef.current = false;
    void controllerRef.current?.stop();
    onActiveVerseChange(null);
    onClose();
  }, [onActiveVerseChange, onClose]);

  const handleTogglePlayPause = useCallback(async () => {
    const ctrl = controllerRef.current;
    if (!ctrl) return;
    if (playing) {
      await ctrl.pause();
    } else if (!loading && currentTime > 0 && duration > 0 && sourceMode === effectiveMode) {
      await ctrl.resume();
    } else {
      await startPlayback();
    }
  }, [playing, loading, currentTime, duration, sourceMode, effectiveMode, startPlayback]);

  const handleNarratorOrVoiceChange = useCallback(
    async (val: string) => {
      if (val === '__tts__') {
        updatePrefs({ preferDeviceTts: true });
        if (playing || loading) {
          await startPlayback({ overrideMode: 'tts' });
        }
        return;
      }

      if (effectiveMode === 'tts' && humanNarrators.length === 0) {
        // Switching Android TTS Voice
        updatePrefs({ ttsVoiceName: val });
        if (playing || loading) {
          await controllerRef.current?.playTtsChapter({
            verses,
            startVerse: activeVerse ?? verses[0]?.verse ?? 1,
            rate: prefs.speed,
            voiceName: val,
          });
        }
        return;
      }

      // Human narrator selected OR TTS voice selected while preferDeviceTts is true on BSB/KJV
      const foundHuman = humanNarrators.find((n) => n.id === val);
      if (foundHuman) {
        updatePrefs({
          preferDeviceTts: false,
          narratorByTranslation: {
            ...prefs.narratorByTranslation,
            [version.toUpperCase()]: foundHuman.id,
          },
        });
        if (playing || loading) {
          await startPlayback({ overrideMode: 'human', overrideNarrator: foundHuman });
        }
      } else {
        updatePrefs({ ttsVoiceName: val, preferDeviceTts: true });
        if (playing || loading) {
          await controllerRef.current?.playTtsChapter({
            verses,
            startVerse: activeVerse ?? verses[0]?.verse ?? 1,
            rate: prefs.speed,
            voiceName: val,
          });
        }
      }
    },
    [
      activeVerse,
      effectiveMode,
      humanNarrators,
      loading,
      playing,
      prefs.narratorByTranslation,
      prefs.speed,
      startPlayback,
      updatePrefs,
      verses,
      version,
    ]
  );

  const handleSpeedChange = useCallback(
    async (val: string) => {
      const spd = Number(val) || 1.0;
      updatePrefs({ speed: spd });
      await controllerRef.current?.setSpeed(spd);
    },
    [updatePrefs]
  );

  // Build options for the unified Reader / Voice AppSelect
  const voiceSelectOptions = useMemo<AppSelectOption[]>(() => {
    const opts: AppSelectOption[] = [];
    if (humanNarrators.length > 0) {
      for (const n of humanNarrators) {
        opts.push({
          value: n.id,
          label: n.name,
          triggerLabel: n.name,
          group: `${version.toUpperCase()} Studio Audio`,
          hint: n.subtitle,
          badge: n.hasVerseTimings ? 'Synced' : 'Studio',
        });
      }
      opts.push({
        value: '__tts__',
        label: 'Device Voice (Read Aloud)',
        triggerLabel: 'Device Voice',
        group: 'Offline Fallback',
        hint: 'Built-in Android / Browser speech (0 extra data)',
      });
    }

    if (effectiveMode === 'tts' || humanNarrators.length === 0) {
      if (ttsVoices.length === 0) {
        opts.push({
          value: '',
          label: 'Default Device Voice',
          triggerLabel: 'Device Voice',
          group: 'Device Voices',
          hint: 'System default English voice',
        });
      } else {
        for (const v of ttsVoices) {
          const shortName = v.name.replace(/-local|-network|en-us-|en-gb-/gi, '').slice(0, 28);
          opts.push({
            value: v.name,
            label: `${shortName} (${v.locale})`,
            triggerLabel: shortName,
            group: 'Device Voices',
            hint: v.network ? 'Online / Enhanced system voice' : 'Offline device voice',
            badge: v.locale,
          });
        }
      }
    }
    return opts;
  }, [effectiveMode, humanNarrators, ttsVoices, version]);

  const currentSelectValue = useMemo(() => {
    if (effectiveMode === 'human' && selectedHumanNarrator) {
      return selectedHumanNarrator.id;
    }
    if (prefs.ttsVoiceName && voiceSelectOptions.some((o) => o.value === prefs.ttsVoiceName)) {
      return prefs.ttsVoiceName;
    }
    return humanNarrators.length > 0 ? '__tts__' : voiceSelectOptions[0]?.value || '';
  }, [effectiveMode, humanNarrators.length, prefs.ttsVoiceName, selectedHumanNarrator, voiceSelectOptions]);

  // Offline Download Handlers
  const handleDownloadChapter = useCallback(async () => {
    if (!selectedHumanNarrator) return;
    if (!nativeSupported) {
      setDownloadNote(
        'Offline MP3 downloads save directly to device storage in the ScribePad Android app. Online streaming works here.'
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
      await downloadChapterOffline(selectedHumanNarrator, bookId, bookAbbr, chapter, (p) =>
        setDownloadProgress(p)
      );
      setDownloadProgress(null);
      await refreshOfflineStatus();
    } catch (e: any) {
      setDownloadProgress(null);
      setDownloadNote(e?.message || 'Chapter audio download failed.');
    }
  }, [bookAbbr, bookId, chapter, nativeSupported, refreshOfflineStatus, selectedHumanNarrator]);

  const handleDownloadBook = useCallback(async () => {
    if (!selectedHumanNarrator) return;
    if (!nativeSupported) {
      setDownloadNote(
        'Offline MP3 downloads save directly to device storage in the ScribePad Android app. Online streaming works here.'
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
      await downloadBookOffline(selectedHumanNarrator, bookId, bookAbbr, totalChapters, (p) =>
        setDownloadProgress(p)
      );
      setDownloadProgress(null);
      await refreshOfflineStatus();
    } catch (e: any) {
      setDownloadProgress(null);
      setDownloadNote(e?.message || 'Book audio download failed.');
    }
  }, [bookAbbr, bookId, nativeSupported, refreshOfflineStatus, selectedHumanNarrator, totalChapters]);

  const handleDeleteBookOffline = useCallback(async () => {
    if (!selectedHumanNarrator) return;
    await deleteOfflineAudioScope({
      translation: selectedHumanNarrator.translationId,
      narrator: selectedHumanNarrator.id,
      book: bookAbbr,
    });
    await refreshOfflineStatus();
  }, [bookAbbr, refreshOfflineStatus, selectedHumanNarrator]);

  if (!open) return null;

  const progressPct =
    duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  return (
    <div
      style={{ bottom: `${bottomOffsetPx + 6}px` }}
      className="absolute left-3 right-3 z-30 rounded-2xl bg-card/95 backdrop-blur-md border border-border/60 shadow-lg transition-all duration-200"
      data-testid="bible-audio-bar"
    >
      {/* Thin tactile progress hairline at very top */}
      <div className="h-[3px] w-full bg-muted/60 rounded-t-2xl overflow-hidden">
        <div
          className="h-full bg-primary transition-[width] duration-150 ease-out"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {/* Main Compact Bar */}
      <div className="px-3 py-2 flex items-center gap-2">
        {/* Play / Pause Button */}
        <button
          type="button"
          onClick={handleTogglePlayPause}
          aria-label={playing ? 'Pause audio' : 'Play audio'}
          data-testid="audio-play-pause"
          className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 active:scale-95 transition-transform shadow-sm"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : playing ? (
            <Pause className="w-4 h-4 fill-current" />
          ) : (
            <Play className="w-4 h-4 fill-current ml-0.5" />
          )}
        </button>

        {/* Chapter & Source Summary + Interactive Seeker */}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[12.5px] font-semibold text-foreground truncate">
              {bookName} {chapter}
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-semibold shrink-0',
                effectiveMode === 'human'
                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                  : 'bg-sky-500/15 text-sky-700 dark:text-sky-300'
              )}
            >
              {effectiveMode === 'human' ? (
                <>
                  <Headphones className="w-2.5 h-2.5" />
                  {selectedHumanNarrator?.name.split(' ')[0] || 'Audio'}
                </>
              ) : (
                <>
                  <Volume2 className="w-2.5 h-2.5" />
                  Voice
                </>
              )}
            </span>
            {isOfflineFile && effectiveMode === 'human' && (
              <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 shrink-0">
                <Check className="w-2.5 h-2.5" />
                Offline
              </span>
            )}
            {activeVerse !== null && (
              <span className="text-[10.5px] font-medium text-primary shrink-0">
                v.{activeVerse}
              </span>
            )}
          </div>

          {/* Interactive Scrubber + Time / Verse Counter */}
          <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
            <input
              type="range"
              aria-label="Seek chapter audio"
              min={effectiveMode === 'tts' ? 1 : 0}
              max={Math.max(effectiveMode === 'tts' ? verses.length : duration, 1)}
              step={effectiveMode === 'tts' ? 1 : 0.5}
              value={
                effectiveMode === 'tts'
                  ? Math.max(1, Math.min(verses.length || 1, currentTime || 1))
                  : Math.min(duration || 0, currentTime)
              }
              onChange={(e) => {
                void controllerRef.current?.seekTo(Number(e.target.value));
              }}
              className="flex-1 min-w-0 w-full h-1.5 accent-primary cursor-pointer"
            />
            <span className="text-[10px] tabular-nums text-muted-foreground shrink-0 whitespace-nowrap">
              {effectiveMode === 'tts'
                ? `${Math.max(1, Math.round(currentTime || 1))}/${verses.length || 1}`
                : `${formatAudioTime(currentTime)}/${formatAudioTime(duration)}`}
            </span>
          </div>
        </div>

        {/* Compact Transport + Drawer Toggle */}
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onPrevChapter}
            title="Previous chapter"
            aria-label="Previous chapter"
            className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60"
          >
            <SkipBack className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onNextChapter}
            title="Next chapter"
            aria-label="Next chapter"
            className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60"
          >
            <SkipForward className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            title={expanded ? 'Hide audio options' : 'Audio options & offline downloads'}
            aria-label="Toggle audio options"
            data-testid="audio-expand-toggle"
            className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60"
          >
            {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleClose}
            title="Close audio player"
            aria-label="Close audio player"
            data-testid="audio-close"
            className="w-7 h-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted/60"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Error Alert Banner */}
      {errorMsg && (
        <div className="mx-3 mb-2 px-2.5 py-1.5 rounded-lg bg-destructive/10 text-destructive text-[11.5px] flex items-center gap-1.5">
          <WifiOff className="w-3.5 h-3.5 shrink-0" />
          <span className="flex-1">{errorMsg}</span>
        </div>
      )}

      {/* Expanded Audio Controls & Offline Manager */}
      {expanded && (
        <div className="px-3 pb-3 pt-1 border-t border-border/40 space-y-2.5 text-[12px]">
          {/* Narrator / Voice + Speed Pickers (In-app AppSelect — NO native select) */}
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0">
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                {effectiveMode === 'human' ? 'Narrator' : 'Reader Voice'}
              </div>
              <AppSelect
                value={currentSelectValue}
                options={voiceSelectOptions}
                onChange={handleNarratorOrVoiceChange}
                ariaLabel="Select Bible audio narrator or voice"
                menuTitle={effectiveMode === 'human' ? 'Choose Narrator' : 'Choose Voice'}
                menuMinWidth={240}
                triggerClassName="w-full justify-between px-2.5 py-1.5 rounded-lg border border-border/60 bg-background/80 text-[12px]"
              />
            </div>

            <div className="w-[82px] shrink-0">
              <div className="text-[10.5px] font-semibold uppercase tracking-wide text-muted-foreground mb-1">
                Speed
              </div>
              <AppSelect
                value={String(prefs.speed)}
                options={SPEED_OPTIONS}
                onChange={handleSpeedChange}
                ariaLabel="Playback speed"
                menuTitle="Playback Speed"
                menuMinWidth={165}
                triggerClassName="w-full justify-between px-2.5 py-1.5 rounded-lg border border-border/60 bg-background/80 text-[12px]"
              />
            </div>
          </div>

          {/* Offline Download Controls when Human Audio Translation is Active */}
          {selectedHumanNarrator && (
            <div className="rounded-xl bg-muted/40 border border-border/40 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-[12px] text-foreground flex items-center gap-1.5">
                    <span>Offline MP3 Cache</span>
                    <span className="text-[10.5px] font-normal text-muted-foreground">
                      ({bookOfflineChapters.length}/{totalChapters} ch in {bookName}
                      {bookOfflineBytes > 0 ? ` · ${formatBytesCompact(bookOfflineBytes)}` : ''})
                    </span>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Free unlimited open-license MP3s{' '}
                    {selectedHumanNarrator.hasVerseTimings ? 'with verse-sync timestamps' : ''}
                  </p>
                </div>
                {bookOfflineChapters.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDeleteBookOffline}
                    title={`Delete saved audio for ${bookName}`}
                    className="p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {downloadProgress ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-foreground font-medium">
                      Saving {downloadProgress.book} {downloadProgress.chapter}…{' '}
                      ({downloadProgress.completedFiles}/{downloadProgress.totalFiles}) ·{' '}
                      {formatBytesCompact(downloadProgress.downloadedBytes)}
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
                </div>
              )}

              {downloadNote && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300">{downloadNote}</p>
              )}
            </div>
          )}

          {/* Switch to Human Studio Narration helper when viewing Device Voice translations */}
          {humanNarrators.length === 0 && onSwitchVersion && (
            <div className="rounded-xl bg-muted/40 border border-border/40 p-2.5 flex flex-col gap-1.5">
              <div className="text-[11px] text-muted-foreground">
                Listening to <span className="font-semibold text-foreground">{version}</span> via
                device voice. Want studio human narration & offline MP3s?
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                {HUMAN_AUDIO_TRANSLATION_SUMMARIES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      updatePrefs({ preferDeviceTts: false });
                      onSwitchVersion(t.id);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-background hover:bg-muted border border-border/60 text-[11.5px] font-semibold text-foreground transition-colors"
                  >
                    <Headphones className="w-3 h-3 text-primary" />
                    {t.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Auto-Advance + Stop Controls */}
          <div className="flex items-center justify-between pt-0.5">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none text-[11.5px] text-foreground">
              <input
                type="checkbox"
                checked={prefs.autoAdvance}
                onChange={(e) => updatePrefs({ autoAdvance: e.target.checked })}
                className="rounded accent-primary w-3.5 h-3.5"
              />
              Auto-advance next chapter
            </label>

            <button
              type="button"
              onClick={() => void controllerRef.current?.stop()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted/60"
            >
              <Square className="w-3 h-3 fill-current" />
              Stop
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
