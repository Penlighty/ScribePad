import React from 'react';
import {
  BookOpen,
  Contrast,
  Download,
  Moon,
  PenLine,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import { AppSettings, SermonNote, ThemeMode } from '@/types';
import { BIBLE_TRANSLATIONS } from '@/services/bible';
import { exportNotesAsJSON } from '@/services/storage';
import { ScribeBookSIcon } from '@/components/icons/ScribeIcons';
import { AppSelect } from '@/components/ui/AppSelect';
import { cn } from '@/lib/utils';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  notes: SermonNote[];
  onClose: () => void;
  onUpdate: (patch: Partial<AppSettings>) => void;
}

export function SettingsModal({
  open,
  settings,
  notes,
  onClose,
  onUpdate,
}: SettingsModalProps) {
  if (!open) return null;

  const latestNote = notes[0];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-3">
      <div className="w-full max-w-lg max-h-[90vh] flex flex-col rounded-3xl bg-card border border-border shadow-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-border/60 flex items-center justify-between shrink-0">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight">ScribePad Settings</h2>
            <p className="text-xs text-muted-foreground">Reading mode, floating icon &amp; home screen widgets</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-full hover:bg-surface-low text-muted-foreground"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-6">
          {/* Personalized Name */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
              Your Name
            </label>
            <input
              type="text"
              value={settings.userName || ''}
              onChange={(e) => onUpdate({ userName: e.target.value })}
              placeholder="e.g. David"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-surface-low text-sm font-semibold outline-none focus:ring-2 focus:ring-primary/50"
            />
          </div>

          {/* Reading Theme */}
          <div className="space-y-2.5">
            <label className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
              Reading Theme
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {([
                { id: 'light', label: 'Light', icon: Sun },
                { id: 'sepia', label: 'Sepia', icon: BookOpen },
                { id: 'grayscale', label: 'Grayscale', icon: Contrast },
                { id: 'dark', label: 'Dark', icon: Moon },
              ] as { id: ThemeMode; label: string; icon: React.ElementType }[]).map((t) => {
                const Icon = t.icon;
                return (
                  <button
                    key={t.id}
                    onClick={() => onUpdate({ theme: t.id })}
                    className={cn(
                      'flex items-center justify-center gap-2 py-2.5 rounded-2xl text-xs font-bold border transition-all',
                      settings.theme === t.id
                        ? 'bg-primary text-primary-foreground border-primary'
                        : 'bg-surface-low border-transparent hover:border-border'
                    )}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default Bible Version & Font Size */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                Default Bible Version
              </label>
              <AppSelect
                value={settings.defaultVersion}
                onChange={(val) => onUpdate({ defaultVersion: val })}
                ariaLabel="Default Bible Version"
                searchable
                searchPlaceholder="Search translation…"
                align="left"
                menuMinWidth={250}
                triggerClassName="w-full px-3.5 py-2.5 rounded-2xl text-sm font-semibold border-transparent"
                options={BIBLE_TRANSLATIONS.map((t) => ({
                  value: t.id,
                  label: t.label,
                  hint: t.title,
                }))}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                  App Text Size
                </label>
                <span className="text-xs font-bold">{settings.appFontSize ?? 16}px</span>
              </div>
              <input
                type="range"
                min={13}
                max={24}
                value={settings.appFontSize ?? 16}
                onChange={(e) => onUpdate({ appFontSize: Number(e.target.value) })}
                className="w-full accent-[#c1d42f] mt-2"
              />
            </div>
          </div>

          {/* Floating Draw-Over Quick Note Widget (Android / iOS APK) */}
          <div className="rounded-2xl bg-surface-low p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl btn-honey flex items-center justify-center shrink-0">
                  <ScribeBookSIcon className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-bold">Floating Quick-Note Widget</p>
                  <p className="text-xs text-muted-foreground">
                    Enable the draggable draw-over icon when installed as an Android/iOS app
                  </p>
                </div>
              </div>

              <button
                onClick={() => onUpdate({ floatingBubbleEnabled: !settings.floatingBubbleEnabled })}
                className={cn(
                  'w-12 h-7 rounded-full transition-colors relative shrink-0',
                  settings.floatingBubbleEnabled ? 'bg-secondary dark:bg-primary' : 'bg-border'
                )}
                aria-label="Toggle floating quick-note widget"
              >
                <span
                  className={cn(
                    'block w-5 h-5 rounded-full bg-white shadow absolute top-1 transition-transform',
                    settings.floatingBubbleEnabled ? 'translate-x-6' : 'translate-x-1'
                  )}
                />
              </button>
            </div>
            <p className="text-[11px] text-muted-foreground">
              In the installed Android app, this activates <code className="px-1 py-0.5 rounded bg-card">FloatingBubbleService</code> (&ldquo;Display over other apps&rdquo;) so you can drag a quick-note tab to any corner of your screen.
            </p>
          </div>

          {/* Auto-detect Scripture References */}
          <div className="flex items-center justify-between gap-3 px-1">
            <div>
              <p className="text-sm font-bold">Auto-Detect Scripture References</p>
              <p className="text-xs text-muted-foreground">
                Turn typed references like &ldquo;John 3:16&rdquo; into clickable pills
              </p>
            </div>
            <button
              onClick={() => onUpdate({ autoDetectRefs: !settings.autoDetectRefs })}
              className={cn(
                'w-12 h-7 rounded-full transition-colors relative shrink-0',
                settings.autoDetectRefs ? 'bg-secondary dark:bg-primary' : 'bg-border'
              )}
              aria-label="Toggle auto-detect scripture references"
            >
              <span
                className={cn(
                  'block w-5 h-5 rounded-full bg-white shadow absolute top-1 transition-transform',
                  settings.autoDetectRefs ? 'translate-x-6' : 'translate-x-1'
                )}
              />
            </button>
          </div>

          {/* Android Home Screen Widget Preview */}
          <div className="space-y-3 pt-2 border-t border-border/60">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-secondary dark:text-primary" />
              <h3 className="text-xs font-extrabold uppercase tracking-wider">
                Home Screen Widgets (Android)
              </h3>
            </div>
            <p className="text-xs text-muted-foreground">
              Add ScribePad to your Android home screen for one-tap sermon notes. Native widget layouts are included in <code className="px-1 py-0.5 rounded bg-surface-low">android/</code>.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 2x2 Quick Note Widget Preview */}
              <div
                onClick={() => onUpdate({ widgetStyle: 'quick' })}
                className={cn(
                  'rounded-2xl p-4 bg-[#191c1c] text-white cursor-pointer border-2 transition-all space-y-3',
                  settings.widgetStyle === 'quick' ? 'border-[#c1d42f]' : 'border-transparent opacity-85 hover:opacity-100'
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#c1d42f]">
                    2×2 Quick Note
                  </span>
                  <PenLine className="w-4 h-4 text-[#c1d42f]" />
                </div>
                <p className="text-sm font-bold leading-snug">Tap to capture a scripture note</p>
              </div>

              {/* 4x2 Recent Note Widget Preview */}
              <div
                onClick={() => onUpdate({ widgetStyle: 'recent' })}
                className={cn(
                  'rounded-2xl p-4 bg-[#f3f4f3] text-[#191c1c] cursor-pointer border-2 transition-all space-y-2',
                  settings.widgetStyle === 'recent' ? 'border-[#29695b]' : 'border-transparent opacity-85 hover:opacity-100'
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#29695b]">
                    4×2 Recent Note
                  </span>
                  <BookOpen className="w-4 h-4 text-[#29695b]" />
                </div>
                <p className="text-xs font-bold truncate">
                  {latestNote?.title || 'Start your first sermon'}
                </p>
                <p className="text-[11px] text-zinc-600 truncate">
                  {latestNote?.anchors[0]
                    ? `${latestNote.anchors[0].reference} (${latestNote.anchors[0].version})`
                    : 'Tap to open split-screen Bible'}
                </p>
              </div>
            </div>
          </div>

          {/* Export / Backup */}
          <div className="pt-2 border-t border-border/60 flex items-center justify-between">
            <div>
              <p className="text-sm font-bold">Backup Your Notes</p>
              <p className="text-xs text-muted-foreground">Export all {notes.length} notes &amp; linked passages as JSON</p>
            </div>
            <button
              onClick={() => exportNotesAsJSON(notes)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-bold transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Export
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
