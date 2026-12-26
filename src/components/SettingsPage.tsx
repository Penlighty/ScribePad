import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Contrast,
  Download,
  FolderOpen,
  HardDrive,
  LayoutGrid,
  Mic,
  Moon,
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
import { SCRIBERA_URL } from '@/services/daily-thoughts';
import { BibleIcon, ScribeAppIcon } from '@/components/icons/ScribeIcons';
import { AppSelect } from '@/components/ui/AppSelect';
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

  useEffect(() => {
    setNameDraft(settings.userName || '');
  }, [settings.userName]);

  useEffect(() => {
    getVoiceModelStatus().then(setVoiceModel).catch(() => {});
  }, []);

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
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-surface-low text-sm font-semibold transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <h1 className="text-sm font-extrabold tracking-tight">
            {focusProfile ? 'Profile' : 'Settings'}
          </h1>
          <div className="w-16" />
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
                  } · {settings.readerFont === 'sans' ? 'Sans' : settings.readerFont === 'mono' ? 'Mono' : 'Serif'} (Bible only)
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
        <section className="space-y-2.5">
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
                    Default uses built-in device speech (0 MB)
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-surface-low">
                <button
                  type="button"
                  onClick={() => onUpdate({ voiceEngine: 'native' })}
                  className={cn(
                    'py-2 px-2.5 rounded-lg text-xs font-bold transition-colors',
                    (settings.voiceEngine ?? 'native') === 'native'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Native · 0 MB
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!voiceModel.downloaded) {
                      setVoiceMsg('Download Moonshine Tiny below to enable 100% offline voice typing.');
                      return;
                    }
                    onUpdate({ voiceEngine: 'offline' });
                  }}
                  className={cn(
                    'py-2 px-2.5 rounded-lg text-xs font-bold transition-colors',
                    settings.voiceEngine === 'offline'
                      ? 'bg-card text-foreground shadow-sm'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Offline · Tiny
                </button>
              </div>
            </div>

            <div className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{voiceModel.modelName}</p>
                  <p className="text-xs text-muted-foreground truncate">
                    {voiceModel.downloaded
                      ? `Ready offline · ${formatModelSize(voiceModel.totalBytes || voiceModel.expectedBytes)}`
                      : `~${formatModelSize(voiceModel.expectedBytes)} · Saved in ${voiceModel.locationLabel}`}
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
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-bold">
                      <Check className="w-3.5 h-3.5" />
                      Ready
                    </span>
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
                  <div className="w-full h-2 rounded-full bg-surface-low overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-200 rounded-full"
                      style={{ width: `${Math.max(4, voiceProgress)}%` }}
                    />
                  </div>
                  <p className="text-[11px] font-medium text-muted-foreground text-right tabular-nums">
                    {voiceProgress}%
                  </p>
                </div>
              )}

              <p className="text-[11px] text-muted-foreground leading-relaxed">
                Stored separately inside your ScribePad folder so it survives updates without bloating the app.
              </p>
            </div>

            {voiceMsg && (
              <p className="px-4 py-2.5 text-xs font-medium text-muted-foreground">{voiceMsg}</p>
            )}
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
