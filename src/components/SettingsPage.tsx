import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Contrast,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FolderOpen,
  Globe,
  HardDrive,
  KeyRound,
  Layers,
  LayoutGrid,
  Loader2,
  Mic,
  Moon,
  PanelTop,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { AppFont, AppSettings, SermonNote, ThemeMode } from '@/types';
import { BIBLE_TRANSLATIONS } from '@/services/bible';
import { exportNotesAsJSON } from '@/services/storage';
import {
  getDeviceStorageInfo,
  importNotesFromFile,
  requestDeviceStorageAccess,
} from '@/services/local-device-storage';
import {
  requestNotificationPermission,
  scheduleDailyThoughtReminder,
  sendTestNotification,
} from '@/services/notifications';
import {
  getNativeDeviceStatus,
  promptAddHomeScreenWidget,
  requestDrawOverPermission,
  stopDrawOverBubble,
} from '@/services/device-prompts';
import {
  cancelVoiceModelDownload,
  deleteVoiceModel,
  downloadVoiceModel,
  formatModelSize,
  getVoiceModelStatus,
  MOONSHINE_EXPECTED_BYTES,
  type VoiceModelStatus,
} from '@/services/speech-to-text';
import {
  AI_PACKS,
  cancelAiPackDownload,
  deleteAiPack,
  downloadAiPack,
  formatAiBytes,
  getAiPackStatus,
  type AiPackId,
  type AiPackStatus,
} from '@/services/ai-runtime';
import {
  getGeminiApiKey,
  hasGeminiApiKey,
  setGeminiApiKey,
  verifyGeminiApiKey,
} from '@/services/gemini-voice';
import { SCRIBERA_URL } from '@/services/daily-thoughts';
import { BibleIcon, ScribeAppIcon } from '@/components/icons/ScribeIcons';
import { AppSelect, type AppSelectOption } from '@/components/ui/AppSelect';
import { CircleBackButton } from '@/components/ui/BackButton';
import { M3Slider } from '@/components/ui/M3Slider';
import { cn } from '@/lib/utils';

interface SettingsPageProps {
  settings: AppSettings;
  notes: SermonNote[];
  focusProfile?: boolean;
  onBack: () => void;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onImportNotes: (notes: SermonNote[]) => void;
  onReplayOnboarding?: () => void;
  onOpenReaderSettings?: () => void;
  onOpenNoteSettings?: () => void;
}

const SPEECH_LOCALE_OPTIONS: AppSelectOption[] = [
  { value: '', label: 'Auto (Device / Mixed)', triggerLabel: 'Auto', hint: 'Uses device default / auto-detect' },
  { value: 'en-NG', label: 'English (Nigeria)', triggerLabel: 'English (Nigeria)', badge: 'Recommended' },
  { value: 'en-GH', label: 'English (Ghana)', triggerLabel: 'English (Ghana)' },
  { value: 'en-GB', label: 'English (UK)', triggerLabel: 'English (UK)' },
  { value: 'en-US', label: 'English (US)', triggerLabel: 'English (US)' },
  { value: 'en-KE', label: 'English (Kenya)', triggerLabel: 'English (Kenya)' },
  { value: 'en-ZA', label: 'English (South Africa)', triggerLabel: 'English (SA)' },
  { value: 'en-IN', label: 'English (India)', triggerLabel: 'English (India)' },
];

export function SettingsPage({
  settings,
  notes,
  focusProfile = false,
  onBack,
  onUpdate,
  onImportNotes,
  onReplayOnboarding,
  onOpenReaderSettings,
  onOpenNoteSettings,
}: SettingsPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [nameDraft, setNameDraft] = useState(settings.userName || '');
  const [nameSaved, setNameSaved] = useState(false);
  const [storageMsg, setStorageMsg] = useState<string>('');
  const [notifMsg, setNotifMsg] = useState<string>('');
  const [extrasMsg, setExtrasMsg] = useState<string>('');
  const [widgetActive, setWidgetActive] = useState<boolean>(() => {
    try {
      return localStorage.getItem('scribepad_widget_activated') === '1';
    } catch {
      return false;
    }
  });
  const [storageInfo, setStorageInfo] = useState(() => getDeviceStorageInfo());
  const [voiceModel, setVoiceModel] = useState<VoiceModelStatus>({
    downloaded: false,
    downloading: false,
    totalBytes: 0,
    expectedBytes: MOONSHINE_EXPECTED_BYTES,
    locationLabel: 'Documents/ScribePad/voice-model',
    modelName: 'Moonshine Tiny (int8)',
  });
  const [voiceProgress, setVoiceProgress] = useState<number>(0);
  const [voiceMsg, setVoiceMsg] = useState<string>('');
  const [voiceBusy, setVoiceBusy] = useState<boolean>(false);

  const [geminiKeyInput, setGeminiKeyInput] = useState<string>(() => getGeminiApiKey());
  const [showGeminiKey, setShowGeminiKey] = useState<boolean>(false);
  const [geminiHasKey, setGeminiHasKey] = useState<boolean>(() => hasGeminiApiKey());
  const [geminiVerifyMsg, setGeminiVerifyMsg] = useState<string>('');
  const [geminiVerifyOk, setGeminiVerifyOk] = useState<boolean | null>(() =>
    hasGeminiApiKey() ? true : null
  );
  const [geminiVerifying, setGeminiVerifying] = useState<boolean>(false);

  const [searchPack, setSearchPack] = useState<AiPackStatus | null>(null);
  const [searchPackProgress, setSearchPackProgress] = useState<number>(0);
  const [searchPackBusy, setSearchPackBusy] = useState<boolean>(false);
  const [searchPackMsg, setSearchPackMsg] = useState<string>('');

  const [voiceEditPack, setVoiceEditPack] = useState<AiPackStatus | null>(null);
  const [voiceEditProgress, setVoiceEditProgress] = useState<number>(0);
  const [voiceEditBusy, setVoiceEditBusy] = useState<boolean>(false);
  const [voiceEditMsg, setVoiceEditMsg] = useState<string>('');
  const [whisperPack, setWhisperPack] = useState<AiPackStatus | null>(null);
  const [whisperProgress, setWhisperProgress] = useState<number>(0);
  const [whisperBusy, setWhisperBusy] = useState<boolean>(false);
  const [whisperMsg, setWhisperMsg] = useState<string>('');

  const handleSaveGeminiKey = () => {
    const clean = geminiKeyInput.trim();
    setGeminiApiKey(clean);
    const ready = hasGeminiApiKey();
    setGeminiHasKey(ready);
    if (!clean) {
      setGeminiVerifyOk(null);
      setGeminiVerifyMsg('Gemini API key cleared from this device.');
      if (settings.voiceEngine === 'gemini') {
        onUpdate({ voiceEngine: 'native' });
      }
      return;
    }
    if (!ready) {
      setGeminiVerifyOk(false);
      setGeminiVerifyMsg('That key looks too short — paste your full Google AI Studio key.');
      return;
    }
    setGeminiVerifyOk(true);
    setGeminiVerifyMsg('Saved on this device & activated Gemini Live Voice.');
    onUpdate({ voiceEngine: 'gemini' });
  };

  const handleVerifyGeminiKey = async () => {
    const clean = geminiKeyInput.trim();
    if (!clean) {
      setGeminiVerifyOk(false);
      setGeminiVerifyMsg('Paste your free Google AI Studio API key first.');
      return;
    }
    setGeminiApiKey(clean);
    setGeminiHasKey(hasGeminiApiKey());
    setGeminiVerifying(true);
    setGeminiVerifyOk(null);
    setGeminiVerifyMsg('Testing live connection to Google Gemini…');
    try {
      const res = await verifyGeminiApiKey(clean);
      setGeminiVerifyOk(res.ok);
      setGeminiVerifyMsg(res.message);
      if (res.ok) {
        onUpdate({ voiceEngine: 'gemini' });
      }
    } finally {
      setGeminiVerifying(false);
    }
  };

  useEffect(() => {
    setNameDraft(settings.userName || '');
  }, [settings.userName]);

  useEffect(() => {
    getVoiceModelStatus().then(setVoiceModel).catch(() => {});
    getAiPackStatus('search-semantic').then(setSearchPack).catch(() => {});
    getAiPackStatus('voice-edit').then(setVoiceEditPack).catch(() => {});
    getAiPackStatus('voice-whisper').then(setWhisperPack).catch(() => {});
  }, []);

  const refreshAllAiPacks = () => {
    getAiPackStatus('search-semantic').then(setSearchPack).catch(() => {});
    getAiPackStatus('voice-edit').then(setVoiceEditPack).catch(() => {});
    getAiPackStatus('voice-whisper').then(setWhisperPack).catch(() => {});
  };

  const getPackUi = (packId: 'search-semantic' | 'voice-edit' | 'voice-whisper') => {
    if (packId === 'search-semantic') {
      return {
        setBusy: setSearchPackBusy,
        setProg: setSearchPackProgress,
        setMsg: setSearchPackMsg,
        setStatus: setSearchPack,
      };
    }
    if (packId === 'voice-whisper') {
      return {
        setBusy: setWhisperBusy,
        setProg: setWhisperProgress,
        setMsg: setWhisperMsg,
        setStatus: setWhisperPack,
      };
    }
    return {
      setBusy: setVoiceEditBusy,
      setProg: setVoiceEditProgress,
      setMsg: setVoiceEditMsg,
      setStatus: setVoiceEditPack,
    };
  };

  const handleDownloadAiPack = async (packId: 'search-semantic' | 'voice-edit' | 'voice-whisper') => {
    const { setBusy, setProg, setMsg, setStatus } = getPackUi(packId);

    setBusy(true);
    setProg(0);
    setMsg('Preparing offline AI runtime and model files...');
    try {
      const updated = await downloadAiPack(packId, (p) => {
        setProg(p.progress);
        setMsg(
          `Downloading ${p.file} (${formatAiBytes(p.downloadedBytes)} / ${formatAiBytes(p.totalBytes)})`,
        );
      });
      setStatus(updated);
      setProg(100);
      if (packId === 'voice-whisper') {
        onUpdate({ voiceEngine: 'offline', offlineSpeechModel: 'whisper-base' });
        setMsg(`${AI_PACKS[packId].name} is ready and active offline.`);
      } else {
        setMsg(`${AI_PACKS[packId].name} is ready offline.`);
      }
      refreshAllAiPacks();
    } catch (err: any) {
      const msgText = err?.message || 'Download cancelled or failed.';
      setMsg(msgText.toLowerCase().includes('cancel') ? 'Download cancelled.' : msgText);
      refreshAllAiPacks();
    } finally {
      setBusy(false);
    }
  };

  const handleCancelAiPack = async (packId: AiPackId) => {
    await cancelAiPackDownload(packId);
    if (packId === 'search-semantic') {
      setSearchPackBusy(false);
      setSearchPackMsg('Download cancelled.');
    } else if (packId === 'voice-whisper') {
      setWhisperBusy(false);
      setWhisperMsg('Download cancelled.');
    } else {
      setVoiceEditBusy(false);
      setVoiceEditMsg('Download cancelled.');
    }
  };

  const handleDeleteAiPack = async (packId: 'search-semantic' | 'voice-edit' | 'voice-whisper') => {
    const { setBusy, setProg, setMsg, setStatus } = getPackUi(packId);
    setBusy(true);
    try {
      await deleteAiPack(packId);
      const updated = await getAiPackStatus(packId);
      setStatus(updated);
      setProg(0);
      if (packId === 'voice-whisper') {
        if (voiceModel?.downloaded) {
          onUpdate({ offlineSpeechModel: 'moonshine-tiny' });
        } else if (settings.voiceEngine === 'offline') {
          onUpdate({ voiceEngine: 'native' });
        }
      }
      setMsg('Removed from ScribePad folder.');
    } catch (err: any) {
      setMsg(err?.message || 'Failed to remove AI pack.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadVoiceModel = async () => {
    setVoiceBusy(true);
    setVoiceProgress(0);
    setVoiceMsg('Downloading Moonshine Tiny (~32 MB)…');
    try {
      const next = await downloadVoiceModel((p) => {
        setVoiceProgress(p.progress);
      });
      setVoiceModel(next);
      onUpdate({ voiceEngine: 'offline' });
      setVoiceMsg(`Ready offline in ${next.locationLabel}.`);
    } catch (err: any) {
      setVoiceMsg(err?.message || 'Download stopped.');
    } finally {
      setVoiceBusy(false);
    }
  };

  const handleCancelVoiceDownload = async () => {
    await cancelVoiceModelDownload();
    setVoiceBusy(false);
    setVoiceProgress(0);
    setVoiceMsg('Download cancelled.');
  };

  const handleDeleteVoiceModel = async () => {
    await deleteVoiceModel();
    const next = await getVoiceModelStatus();
    setVoiceModel(next);
    setVoiceProgress(0);
    if (settings.voiceEngine === 'offline') {
      if (whisperPack?.downloaded) {
        onUpdate({ offlineSpeechModel: 'whisper-base' });
        setVoiceMsg('Moonshine Tiny removed. Whisper Base remains active offline.');
        return;
      }
      onUpdate({ voiceEngine: 'native' });
    }
    setVoiceMsg('Offline voice model removed. Switched back to Native.');
  };

  useEffect(() => {
    const syncNative = async () => {
      const status = await getNativeDeviceStatus();
      if (!status) return;
      setWidgetActive(status.widgetActive);
      try {
        localStorage.setItem('scribepad_widget_activated', status.widgetActive ? '1' : '0');
      } catch {
        // ignore
      }
      if (settings.floatingBubbleEnabled && !status.overlayGranted) {
        onUpdate({ floatingBubbleEnabled: false });
      }
    };
    syncNative();
    window.addEventListener('focus', syncNative);
    document.addEventListener('visibilitychange', syncNative);
    return () => {
      window.removeEventListener('focus', syncNative);
      document.removeEventListener('visibilitychange', syncNative);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasUnsavedName = nameDraft.trim() !== (settings.userName || '').trim();

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdate({ userName: nameDraft.trim() });
    setNameSaved(true);
    window.setTimeout(() => setNameSaved(false), 2000);
  };

  const handleRequestStorage = async () => {
    const res = await requestDeviceStorageAccess(notes);
    setStorageMsg(res.message);
    setStorageInfo(getDeviceStorageInfo());
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const imported = await importNotesFromFile(file);
      onImportNotes(imported);
      setStorageMsg(`Imported ${imported.length} note${imported.length === 1 ? '' : 's'}.`);
    } catch (err: any) {
      setStorageMsg(err?.message || 'Could not read backup file.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="min-h-full bg-background flex flex-col">
      {/* Clean Dedicated Page Header */}
      <header className="sticky top-0 z-20 bg-background/90 backdrop-blur-md border-b border-border/50">
        <div className="max-w-xl mx-auto px-4 h-14 flex items-center justify-between">
          <CircleBackButton onClick={onBack} ariaLabel="Back" />
          <h1 className="text-sm font-extrabold tracking-tight">
            {focusProfile ? 'Profile' : 'Settings'}
          </h1>
          <div className="w-9" />
        </div>
      </header>

      {/* Clean, Flat Grouped Sections (no card-in-card clutter) */}
      <main className="w-full max-w-xl mx-auto px-5 py-6 pb-20 space-y-8 flex-1">
        {/* Profile Section with explicit Save Changes authorization */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Profile
          </h2>
          <form
            onSubmit={handleSaveName}
            className="rounded-2xl bg-card border border-border/50 p-4 space-y-3.5"
          >
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-full btn-honey flex items-center justify-center text-base font-extrabold shrink-0">
                {(nameDraft.trim()?.[0] || 'F').toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <label
                  htmlFor="scribepad-display-name"
                  className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block"
                >
                  Display Name
                </label>
                <input
                  id="scribepad-display-name"
                  type="text"
                  value={nameDraft}
                  onChange={(e) => {
                    setNameDraft(e.target.value);
                    if (nameSaved) setNameSaved(false);
                  }}
                  placeholder="Enter your name"
                  autoFocus={focusProfile}
                  className="w-full bg-transparent text-base font-bold outline-none placeholder:text-muted-foreground/45"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border/40">
              {nameSaved && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <Check className="w-3.5 h-3.5" />
                  Saved
                </span>
              )}
              <button
                type="submit"
                disabled={!hasUnsavedName && !nameSaved}
                className={cn(
                  'px-4 py-2 rounded-full text-xs font-bold transition-all active:scale-95',
                  hasUnsavedName
                    ? 'btn-honey shadow-sm'
                    : 'bg-surface-low text-muted-foreground opacity-60 cursor-default'
                )}
              >
                Save Changes
              </button>
            </div>
          </form>
        </section>

        {/* Global App Appearance */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Appearance · Global App
          </h2>
          <div className="rounded-2xl bg-card border border-border/50 divide-y divide-border/50">
            <div className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <span className="text-sm font-semibold">Theme</span>
              <div className="grid grid-cols-2 sm:flex sm:items-center gap-1 bg-surface-low p-1 rounded-2xl">
                {([
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'sepia', label: 'Sepia', icon: BibleIcon },
                  { id: 'grayscale', label: 'Grayscale', icon: Contrast },
                  { id: 'dark', label: 'Dark', icon: Moon },
                ] as { id: ThemeMode; label: string; icon: React.ElementType }[]).map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      onClick={() => onUpdate({ theme: m.id })}
                      className={cn(
                        'flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition-colors',
                        settings.theme === m.id
                          ? 'bg-card shadow-sm text-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span>{m.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <span className="text-sm font-semibold">Default Version</span>
              <AppSelect
                value={settings.defaultVersion}
                onChange={(val) => onUpdate({ defaultVersion: val })}
                ariaLabel="Default Bible Version"
                searchable
                searchPlaceholder="Search translation…"
                align="right"
                menuMinWidth={250}
                options={BIBLE_TRANSLATIONS.map((t) => ({
                  value: t.id,
                  label: t.label,
                  hint: t.title,
                }))}
              />
            </div>

            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-semibold block">Text Size</span>
                  <span className="text-[11px] text-muted-foreground">
                    Controls Study, Notes list, Home &amp; general interfaces
                  </span>
                </div>
                <span className="text-xs font-extrabold tabular-nums px-2 py-0.5 rounded-full bg-surface-low text-foreground shrink-0">
                  {settings.appFontSize ?? 16}px
                </span>
              </div>
              <M3Slider
                min={13}
                max={24}
                step={1}
                value={settings.appFontSize ?? 16}
                onChange={(val) => onUpdate({ appFontSize: val })}
                ariaLabel="Global app text size"
              />
            </div>

            <div className="p-4 space-y-2.5">
              <div>
                <span className="text-sm font-semibold block">Font Type</span>
                <span className="text-[11px] text-muted-foreground">
                  Applies globally across the app (Bible &amp; opened Notes keep their own)
                </span>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {([
                  { id: 'sans', label: 'Sans', cls: 'font-sans' },
                  { id: 'serif', label: 'Serif', cls: 'font-serif' },
                  { id: 'mono', label: 'Mono', cls: 'font-mono' },
                  { id: 'script', label: 'Script', cls: 'font-script' },
                ] as { id: AppFont; label: string; cls: string }[]).map((f) => {
                  const active = (settings.appFont || 'sans') === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => onUpdate({ appFont: f.id })}
                      className={cn(
                        'py-2.5 rounded-xl border-2 text-xs font-bold transition-all active:scale-[0.97]',
                        f.cls,
                        active
                          ? 'bg-primary/20 border-primary text-foreground'
                          : 'bg-surface-low border-transparent text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <span className="block text-base leading-tight">Aa</span>
                      <span>{f.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Dedicated Scripture & Opened Note Typography */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Bible &amp; Note Typography
          </h2>
          <div className="rounded-2xl bg-card border border-border/50 divide-y divide-border/50">
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">Scripture Reader</p>
                <p className="text-xs text-muted-foreground">
                  {settings.fontSize}px · {
                    (settings.readerFontWeight ?? 400) >= 700
                      ? 'Bold'
                      : (settings.readerFontWeight ?? 400) >= 600
                        ? 'Semibold'
                        : (settings.readerFontWeight ?? 400) >= 500
                          ? 'Medium'
                          : 'Regular'
                  } · {settings.readerFont === 'sans' ? 'Sans' : settings.readerFont === 'mono' ? 'Mono' : settings.readerFont === 'script' ? 'Script' : 'Serif'} (Bible only)
                </p>
              </div>
              {onOpenReaderSettings && (
                <button
                  type="button"
                  onClick={onOpenReaderSettings}
                  className="px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 transition-colors"
                >
                  Customize →
                </button>
              )}
            </div>

            <div className="p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">Opened Notes</p>
                <p className="text-xs text-muted-foreground">
                  {settings.noteFontSize ?? 16}px · {(settings.noteLineHeight ?? 1.7).toFixed(1)}× · {
                    settings.noteFont === 'serif'
                      ? 'Serif'
                      : settings.noteFont === 'mono'
                        ? 'Mono'
                        : settings.noteFont === 'script'
                          ? 'Script'
                          : 'Sans'
                  } (inside open notes only)
                </p>
              </div>
              {onOpenNoteSettings && (
                <button
                  type="button"
                  onClick={onOpenNoteSettings}
                  className="px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 transition-colors"
                >
                  Customize →
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Preferences */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Preferences
          </h2>
          <div className="rounded-2xl bg-card border border-border/50 divide-y divide-border/50">
            <div className="p-4 space-y-2.5">
              <div>
                <p className="text-sm font-semibold">Study Passage Tabs</p>
                <p className="text-xs text-muted-foreground">
                  Choose how Meaning, Commentary &amp; Context appear
                </p>
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-low">
                <button
                  type="button"
                  onClick={() => onUpdate({ studyPassageLayout: 'stack' })}
                  aria-pressed={(settings.studyPassageLayout ?? 'stack') === 'stack'}
                  className={cn(
                    'flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition-colors',
                    (settings.studyPassageLayout ?? 'stack') === 'stack'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <Layers className="w-3.5 h-3.5 shrink-0" />
                  <span>Stacks</span>
                </button>
                <button
                  type="button"
                  onClick={() => onUpdate({ studyPassageLayout: 'tabs' })}
                  aria-pressed={settings.studyPassageLayout === 'tabs'}
                  className={cn(
                    'flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg text-xs font-bold transition-colors',
                    settings.studyPassageLayout === 'tabs'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  <PanelTop className="w-3.5 h-3.5 shrink-0" />
                  <span>Icon Tabs</span>
                </button>
              </div>
              <p className="text-[11px] text-muted-foreground leading-snug">
                {settings.studyPassageLayout === 'tabs'
                  ? 'Active tab shows its name; swipe left or right to switch sections, or swipe right on Meaning or above the tabs to return to Bible.'
                  : 'All study sections stack vertically as expandable cards.'}
              </p>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Auto-Detect References</p>
                <p className="text-xs text-muted-foreground">Link typed verses like John 3:16</p>
              </div>
              <button
                onClick={() => onUpdate({ autoDetectRefs: !settings.autoDetectRefs })}
                className={cn(
                  'w-11 h-6 rounded-full transition-colors relative shrink-0',
                  settings.autoDetectRefs ? 'bg-secondary dark:bg-primary' : 'bg-border'
                )}
                aria-label="Toggle auto-detect scripture references"
              >
                <span
                  className={cn(
                    'block w-4 h-4 rounded-full bg-white shadow absolute top-1 transition-transform',
                    settings.autoDetectRefs ? 'translate-x-6' : 'translate-x-1'
                  )}
                />
              </button>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold">Quick-Note Floating Widget</p>
                <p className="text-xs text-muted-foreground">Draw-over tab for installed Android/iOS app</p>
              </div>
              <button
                onClick={async () => {
                  const next = !settings.floatingBubbleEnabled;
                  onUpdate({ floatingBubbleEnabled: next });
                  if (next) {
                    const res = await requestDrawOverPermission();
                    setExtrasMsg(res.message);
                  } else {
                    await stopDrawOverBubble();
                    setExtrasMsg('Floating quick-note bubble turned off.');
                  }
                }}
                className={cn(
                  'w-11 h-6 rounded-full transition-colors relative shrink-0',
                  settings.floatingBubbleEnabled ? 'bg-secondary dark:bg-primary' : 'bg-border'
                )}
                aria-label="Toggle floating quick-note widget"
              >
                <span
                  className={cn(
                    'block w-4 h-4 rounded-full bg-white shadow absolute top-1 transition-transform',
                    settings.floatingBubbleEnabled ? 'translate-x-6' : 'translate-x-1'
                  )}
                />
              </button>
            </div>

            <div className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <LayoutGrid className="w-4 h-4 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">Home Screen Widget</p>
                  <p className="text-xs text-muted-foreground">Slides: Read Bible · Take Notes · Daily Thoughts</p>
                </div>
              </div>
              {widgetActive ? (
                <button
                  onClick={async () => {
                    const res = await promptAddHomeScreenWidget();
                    setExtrasMsg(res.message);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-bold shrink-0 transition-colors"
                  title="Widget is active on your home screen. Tap to add another."
                >
                  <Check className="w-3.5 h-3.5" />
                  Activated
                </button>
              ) : (
                <button
                  onClick={async () => {
                    const res = await promptAddHomeScreenWidget();
                    setExtrasMsg(res.message);
                    if (res.pinned) {
                      setWidgetActive(true);
                      try {
                        localStorage.setItem('scribepad_widget_activated', '1');
                      } catch {
                        // ignore
                      }
                    }
                  }}
                  className="px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 transition-colors"
                >
                  Activate
                </button>
              )}
            </div>

            {extrasMsg && (
              <p className="px-4 py-2.5 text-xs font-medium text-muted-foreground">{extrasMsg}</p>
            )}
          </div>
        </section>

        {/* Voice Typing (Speech-to-Text) */}
        <section id="voice-typing-section" className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Voice Typing
          </h2>
          <div className="rounded-2xl bg-card border border-border/50 divide-y divide-border/50">
            <div className="p-4 space-y-3">
              <div className="flex items-center gap-3">
                <Mic className="w-4 h-4 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Speech Engine</p>
                  <p className="text-xs text-muted-foreground">
                    {settings.voiceEngine === 'gemini'
                      ? 'Google Gemini Live streaming with accent & Scripture accuracy'
                      : settings.voiceEngine === 'offline'
                        ? 'Runs downloaded offline speech model privately on your device'
                        : 'Uses built-in device speech (0 MB)'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-surface-low">
                <button
                  type="button"
                  onClick={() => onUpdate({ voiceEngine: 'native' })}
                  className={cn(
                    'py-2 px-1.5 rounded-lg text-[11px] font-bold transition-colors truncate',
                    (settings.voiceEngine ?? 'native') === 'native'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Native
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!voiceModel.downloaded && !whisperPack?.downloaded) {
                      setVoiceMsg('Download Moonshine Tiny or Whisper Base below to enable offline voice typing.');
                      return;
                    }
                    onUpdate({
                      voiceEngine: 'offline',
                      offlineSpeechModel:
                        settings.offlineSpeechModel ||
                        (whisperPack?.downloaded ? 'whisper-base' : 'moonshine-tiny'),
                    });
                  }}
                  className={cn(
                    'py-2 px-1.5 rounded-lg text-[11px] font-bold transition-colors truncate',
                    settings.voiceEngine === 'offline'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Offline
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onUpdate({ voiceEngine: 'gemini' });
                    if (!geminiHasKey && !geminiVerifyMsg) {
                      setGeminiVerifyOk(null);
                      setGeminiVerifyMsg('Paste your free Google AI Studio key below to stream with Gemini Live.');
                    }
                  }}
                  className={cn(
                    'py-2 px-1.5 rounded-lg text-[11px] font-bold transition-colors truncate',
                    settings.voiceEngine === 'gemini'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Gemini Live
                </button>
              </div>
            </div>

            {/* Speech Accent / Locale Selector (In-app AppSelect) */}
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Globe className="w-4 h-4 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Speech Accent / Locale</p>
                  <p className="text-xs text-muted-foreground">
                    Tunes Native device speech &amp; regional English recognition
                  </p>
                </div>
              </div>
              <AppSelect
                value={settings.speechLocale ?? ''}
                options={SPEECH_LOCALE_OPTIONS}
                onChange={(val) => onUpdate({ speechLocale: val })}
                ariaLabel="Speech accent or locale"
                menuTitle="Speech Accent / Locale"
                align="right"
                menuMinWidth={240}
              />
            </div>

            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <p className="text-sm font-semibold truncate">{voiceModel.modelName}</p>
                    {voiceModel.downloaded &&
                      settings.voiceEngine === 'offline' &&
                      (settings.offlineSpeechModel ?? (whisperPack?.downloaded ? 'whisper-base' : 'moonshine-tiny')) === 'moonshine-tiny' && (
                        <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold">
                          Active
                        </span>
                      )}
                  </div>
                  <p className="text-xs text-muted-foreground truncate">
                    {voiceModel.downloaded
                      ? `Ready offline · ${formatModelSize(voiceModel.totalBytes || voiceModel.expectedBytes)}`
                      : `~${formatModelSize(voiceModel.expectedBytes)} · Fast English dictation`}
                  </p>
                </div>

                {voiceBusy ? (
                  <button
                    type="button"
                    onClick={handleCancelVoiceDownload}
                    className="px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 transition-colors"
                  >
                    Cancel
                  </button>
                ) : voiceModel.downloaded ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!(
                      settings.voiceEngine === 'offline' &&
                      (settings.offlineSpeechModel ?? (whisperPack?.downloaded ? 'whisper-base' : 'moonshine-tiny')) === 'moonshine-tiny'
                    ) ? (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate({ voiceEngine: 'offline', offlineSpeechModel: 'moonshine-tiny' })
                        }
                        className="px-2.5 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold transition-colors"
                      >
                        Use
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
                        <Check className="w-3.5 h-3.5" />
                        Ready
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={handleDeleteVoiceModel}
                      className="w-8 h-8 rounded-full bg-surface-low hover:bg-destructive/15 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                      title="Delete offline voice model"
                      aria-label="Delete offline voice model"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleDownloadVoiceModel}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full btn-honey text-[11px] font-bold shrink-0 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                )}
              </div>

              {voiceBusy && (
                <div className="space-y-1">
                  <progress
                    className="sp-progress w-full h-2"
                    value={voiceProgress > 0 ? voiceProgress : undefined}
                    max={100}
                    aria-label="Moonshine Tiny download progress"
                  />
                  <p className="text-[11px] font-medium text-muted-foreground text-right tabular-nums">
                    {voiceProgress}%
                  </p>
                </div>
              )}
            </div>

            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="text-sm font-semibold">{AI_PACKS['voice-whisper'].name}</p>
                    {whisperPack?.downloaded &&
                      settings.voiceEngine === 'offline' &&
                      (settings.offlineSpeechModel ?? 'whisper-base') === 'whisper-base' && (
                        <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold">
                          Active
                        </span>
                      )}
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">
                    {whisperPack?.downloaded
                      ? `Ready offline · ${formatAiBytes(whisperPack.totalBytes || AI_PACKS['voice-whisper'].expectedBytes)}`
                      : `~${formatAiBytes(AI_PACKS['voice-whisper'].expectedBytes)} · Recommended for accents & Scripture reading`}
                  </p>
                </div>

                {whisperBusy ? (
                  <button
                    type="button"
                    onClick={() => handleCancelAiPack('voice-whisper')}
                    className="px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 transition-colors"
                  >
                    Cancel
                  </button>
                ) : whisperPack?.downloaded ? (
                  <div className="flex items-center gap-1.5 shrink-0">
                    {!(
                      settings.voiceEngine === 'offline' &&
                      (settings.offlineSpeechModel ?? 'whisper-base') === 'whisper-base'
                    ) ? (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdate({ voiceEngine: 'offline', offlineSpeechModel: 'whisper-base' })
                        }
                        className="px-2.5 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold transition-colors"
                      >
                        Use
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
                        <Check className="w-3.5 h-3.5" />
                        Ready
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => handleDeleteAiPack('voice-whisper')}
                      className="w-8 h-8 rounded-full bg-surface-low hover:bg-destructive/15 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                      title="Delete Whisper Base model"
                      aria-label="Delete Whisper Base model"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleDownloadAiPack('voice-whisper')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full btn-honey text-[11px] font-bold shrink-0 transition-colors"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </button>
                )}
              </div>

              {whisperBusy && (
                <div className="space-y-1">
                  <progress
                    className="sp-progress w-full h-2"
                    value={whisperProgress > 0 ? whisperProgress : undefined}
                    max={100}
                    aria-label="Whisper Base download progress"
                  />
                  <p className="text-[11px] font-medium text-muted-foreground text-right tabular-nums">
                    {whisperProgress}%
                  </p>
                </div>
              )}

              {whisperMsg && (
                <p role="status" aria-live="polite" className="text-[11px] font-medium text-muted-foreground">
                  {whisperMsg}
                </p>
              )}

              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Stored separately inside your ScribePad folder so it survives updates without bloating the app.
              </p>
            </div>

            {/* Google Gemini Live API Key (Last option after Native & Offline; Free Tier on device) */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-start gap-3 min-w-0">
                  <KeyRound className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <p className="text-sm font-semibold">Gemini Live API Key</p>
                      {geminiHasKey ? (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                          Ready
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-surface-low text-muted-foreground text-[10px] font-bold">
                          Free Tier
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground leading-relaxed mt-0.5">
                      Powers Antigravity-grade streaming voice recognition, non-native accent accuracy &amp; context-aware Enhance. Stored locally on your phone only.
                    </p>
                  </div>
                </div>
                <a
                  href="https://aistudio.google.com/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold text-foreground shrink-0 transition-colors"
                >
                  Get free key
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <input
                    id="gemini-api-key-input"
                    type={showGeminiKey ? 'text' : 'password'}
                    value={geminiKeyInput}
                    onChange={(e) => setGeminiKeyInput(e.target.value)}
                    placeholder="Paste AIza... key from Google AI Studio"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-label="Google AI Studio API Key"
                    className="w-full h-9 pl-3 pr-9 rounded-xl bg-surface-low border border-border/50 text-xs font-mono text-foreground placeholder:text-muted-foreground/60 focus:outline-none focus:ring-2 focus:ring-primary/40"
                  />
                  <button
                    type="button"
                    onClick={() => setShowGeminiKey((v) => !v)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground"
                    aria-label={showGeminiKey ? 'Hide API key' : 'Show API key'}
                  >
                    {showGeminiKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleSaveGeminiKey}
                  className="h-9 px-3 rounded-xl bg-surface-low hover:bg-surface-mid text-xs font-bold shrink-0 transition-colors"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={handleVerifyGeminiKey}
                  disabled={geminiVerifying}
                  className="h-9 px-3 rounded-xl btn-honey text-xs font-bold shrink-0 inline-flex items-center gap-1.5 disabled:opacity-60 transition-colors"
                >
                  {geminiVerifying && <Loader2 className="w-3 h-3 animate-spin" />}
                  Verify
                </button>
              </div>

              {geminiVerifyMsg && (
                <p
                  role="status"
                  aria-live="polite"
                  className={cn(
                    'text-[11px] font-medium leading-snug',
                    geminiVerifyOk === true
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : geminiVerifyOk === false
                        ? 'text-rose-600 dark:text-rose-300'
                        : 'text-muted-foreground'
                  )}
                >
                  {geminiVerifyMsg}
                </p>
              )}
            </div>

            {voiceMsg && (
              <p className="px-4 py-2.5 text-xs font-medium text-muted-foreground">{voiceMsg}</p>
            )}
          </div>
        </section>

        {/* Offline AI & Smart Search */}
        <section id="ai-models-section" className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Offline AI &amp; Smart Search
            </h2>
            <span className="text-[10px] font-semibold text-muted-foreground">
              Optional Packs
            </span>
          </div>

          <div className="rounded-2xl border border-border/60 bg-card divide-y divide-border/50 overflow-hidden">
            {(
              [
                {
                  id: 'search-semantic' as const,
                  status: searchPack,
                  progress: searchPackProgress,
                  busy: searchPackBusy,
                  msg: searchPackMsg,
                  detail:
                    'Matches meanings and KJV/modern phrases across all 66 Bible books & your Notes completely offline.',
                },
                {
                  id: 'voice-edit' as const,
                  status: voiceEditPack,
                  progress: voiceEditProgress,
                  busy: voiceEditBusy,
                  msg: voiceEditMsg,
                  detail:
                    'Lightly edits dictated voice text on-device: fixes punctuation, Scripture refs, grammar, and bullet points.',
                },
              ]
            ).map((item) => {
              const def = AI_PACKS[item.id];
              const isDownloaded = Boolean(item.status?.downloaded);
              const sizeText = isDownloaded
                ? formatAiBytes(item.status?.totalBytes || def.expectedBytes)
                : item.status?.runtimeDownloaded
                  ? `~${formatAiBytes(def.expectedBytes)}`
                  : `~${formatAiBytes(def.expectedBytes)} (+~21 MB shared runtime)`;

              return (
                <div key={item.id} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-foreground">
                          {def.name}
                        </span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-secondary text-secondary-foreground">
                          {sizeText}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                        {item.detail}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                      {item.busy ? (
                        <button
                          type="button"
                          onClick={() => handleCancelAiPack(item.id)}
                          className="px-3 py-1.5 rounded-full bg-surface-low hover:bg-destructive/15 text-foreground text-[11px] font-bold transition-colors"
                        >
                          Cancel
                        </button>
                      ) : isDownloaded ? (
                        <>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
                            <Check className="w-3.5 h-3.5" />
                            Ready
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteAiPack(item.id)}
                            title={`Delete ${def.name}`}
                            aria-label={`Delete ${def.name}`}
                            className="w-8 h-8 rounded-full bg-surface-low hover:bg-destructive/15 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleDownloadAiPack(item.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full btn-honey text-[11px] font-bold transition-colors"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Download
                        </button>
                      )}
                    </div>
                  </div>

                  {item.busy && (
                    <div className="space-y-1">
                      <progress
                        className="sp-progress w-full h-2"
                        value={item.progress > 0 ? item.progress : undefined}
                        max={100}
                        aria-label={`${def.name} download progress`}
                      />
                      <p className="text-[11px] font-medium text-muted-foreground text-right tabular-nums">
                        {item.progress}%
                      </p>
                    </div>
                  )}

                  {item.msg && (
                    <p
                      role="status"
                      aria-live="polite"
                      className="text-[11px] font-medium text-muted-foreground leading-relaxed"
                    >
                      {item.msg}
                    </p>
                  )}
                </div>
              );
            })}

            <p className="px-4 py-2.5 text-[11px] text-muted-foreground leading-relaxed">
              Models stay outside the APK in{' '}
              <span className="font-mono">
                {searchPack?.locationLabel?.replace(/\/search-semantic$/, '') || 'Documents/ScribePad/ai-packs'}
              </span>{' '}
              so ScribePad stays ~5 MB while you only install what you use.
            </p>
          </div>
        </section>

        {/* Notifications Workflow */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Notifications
          </h2>
          <div className="rounded-2xl bg-card border border-border/50 divide-y divide-border/50">
            <div className="p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 bg-[#FAF8F4] text-[#3F3328] border border-[#3F3328]/25 dark:bg-[#292623] dark:text-[#FBC341] dark:border-[#FBC341]/35 transition-colors"
                  aria-hidden="true"
                >
                  <ScribeAppIcon className="w-[18px] h-[18px]" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Daily Thought Reminder</p>
                  <p className="text-xs text-muted-foreground">Gentle daily alert for reflection</p>
                </div>
              </div>
              <button
                onClick={async () => {
                  const next = !settings.notificationsEnabled;
                  if (next) {
                    const res = await requestNotificationPermission();
                    setNotifMsg(res.message);
                    if (res.granted) {
                      onUpdate({ notificationsEnabled: true });
                      await scheduleDailyThoughtReminder(settings.notificationTime || '07:00', true);
                    }
                  } else {
                    onUpdate({ notificationsEnabled: false });
                    await scheduleDailyThoughtReminder(settings.notificationTime || '07:00', false);
                    setNotifMsg('Daily reminders turned off.');
                  }
                }}
                className={cn(
                  'w-11 h-6 rounded-full transition-colors relative shrink-0',
                  settings.notificationsEnabled ? 'bg-secondary dark:bg-primary' : 'bg-border'
                )}
                aria-label="Toggle daily thought notifications"
              >
                <span
                  className={cn(
                    'block w-4 h-4 rounded-full bg-white shadow absolute top-1 transition-transform',
                    settings.notificationsEnabled ? 'translate-x-6' : 'translate-x-1'
                  )}
                />
              </button>
            </div>

            <div className="p-4 flex items-center justify-between gap-3">
              <span className="text-sm font-semibold">Reminder Time</span>
              <input
                type="time"
                value={settings.notificationTime || '07:00'}
                onChange={async (e) => {
                  const t = e.target.value;
                  onUpdate({ notificationTime: t });
                  if (settings.notificationsEnabled) {
                    await scheduleDailyThoughtReminder(t, true);
                  }
                }}
                className="px-3 py-1.5 rounded-full bg-surface-low text-xs font-bold outline-none"
              />
            </div>

            <div className="p-4 flex items-center justify-between gap-3">
              <span className="text-xs text-muted-foreground">Verify notifications work</span>
              <button
                onClick={async () => {
                  const res = await sendTestNotification();
                  setNotifMsg(res.message);
                }}
                className="px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 transition-colors"
              >
                Send Test
              </button>
            </div>

            {notifMsg && (
              <p className="px-4 py-2.5 text-xs font-medium text-muted-foreground">{notifMsg}</p>
            )}
          </div>
        </section>

        {/* Local Device Storage */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Local Storage
          </h2>
          <div className="rounded-2xl bg-card border border-border/50 divide-y divide-border/50">
            <div className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <HardDrive className="w-4 h-4 text-muted-foreground shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{storageInfo.locationLabel}</p>
                  <p className="text-xs text-muted-foreground">
                    {notes.length} {notes.length === 1 ? 'note' : 'notes'} stored locally
                  </p>
                </div>
              </div>
              <button
                onClick={handleRequestStorage}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                {storageInfo.permissionGranted ? 'Manage' : 'Grant Access'}
              </button>
            </div>

            <div className="p-4 flex items-center justify-between gap-2">
              <button
                onClick={() => exportNotesAsJSON(notes)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-surface-low hover:bg-surface-mid text-xs font-bold transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                Export Backup
              </button>
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-surface-low hover:bg-surface-mid text-xs font-bold transition-colors"
              >
                <Upload className="w-3.5 h-3.5" />
                Import Backup
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleImport}
                className="hidden"
              />
            </div>

            {storageMsg && (
              <p className="px-4 py-2.5 text-xs font-medium text-muted-foreground">{storageMsg}</p>
            )}
          </div>
        </section>

        {/* Quiet Attribution + Replay Intro */}
        <footer className="text-center text-xs text-muted-foreground pt-2 space-y-2">
          {onReplayOnboarding && (
            <button
              onClick={onReplayOnboarding}
              className="text-xs font-semibold text-foreground/80 hover:text-foreground underline underline-offset-4"
            >
              Replay intro tour
            </button>
          )}
          <p>
            Daily Thoughts powered by{' '}
            <a
              href={SCRIBERA_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold text-foreground hover:underline underline-offset-4"
            >
              Scribera
            </a>
          </p>
        </footer>
      </main>
    </div>
  );
}
