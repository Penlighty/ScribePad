import React from 'react';
import { ArrowLeft, Contrast, Moon, Sun } from 'lucide-react';
import { AppSettings, NoteFont, ThemeMode } from '@/types';
import { M3Slider } from '@/components/ui/M3Slider';
import { BibleIcon } from '@/components/icons/ScribeIcons';
import { cn } from '@/lib/utils';

interface NoteSettingsPageProps {
  settings: AppSettings;
  backLabel?: string;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onBack: () => void;
}

const NOTE_FONT_OPTIONS: { id: NoteFont; label: string; sample: string; cls: string }[] = [
  { id: 'serif', label: 'Serif', sample: 'Newsreader', cls: 'font-serif' },
  { id: 'sans', label: 'Sans', sample: 'Inter', cls: 'font-sans' },
  { id: 'mono', label: 'Mono', sample: 'JetBrains', cls: 'font-mono' },
  { id: 'script', label: 'Script', sample: 'Excalifont', cls: 'font-script' },
];

const THEME_OPTIONS: { id: ThemeMode; label: string; swatch: string; icon: React.ElementType }[] = [
  { id: 'light', label: 'Light', swatch: 'bg-[#faf8f4] border-[#ded8ce] text-[#28231f]', icon: Sun },
  { id: 'sepia', label: 'Sepia', swatch: 'bg-[#f8f0df] border-[#d8c4a0] text-[#3d2814]', icon: BibleIcon },
  { id: 'grayscale', label: 'Grayscale', swatch: 'bg-[#f5f5f5] border-[#bdbdbd] text-[#1a1a1a]', icon: Contrast },
  { id: 'dark', label: 'Dark', swatch: 'bg-[#191614] border-[#332d29] text-[#f3f0ec]', icon: Moon },
];

export function NoteSettingsPage({
  settings,
  backLabel = 'Note',
  onUpdate,
  onBack,
}: NoteSettingsPageProps) {
  const noteFont: NoteFont = settings.noteFont ?? 'sans';
  const noteFontSize = settings.noteFontSize ?? 16;
  const noteLineHeight = settings.noteLineHeight ?? 1.7;

  const fontCls =
    noteFont === 'serif'
      ? 'font-serif'
      : noteFont === 'mono'
        ? 'font-mono'
        : noteFont === 'script'
          ? 'font-script'
          : 'font-sans';

  return (
    <div className="min-h-full bg-background flex flex-col">
      {/* Dedicated Page Header matching ReaderSettingsPage */}
      <header className="sticky top-0 z-20 bg-background/90 backdrop-blur-md border-b border-border/50">
        <div className="max-w-xl mx-auto px-4 h-14 flex items-center justify-between">
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hover:bg-surface-low text-sm font-semibold transition-colors"
            aria-label={`Back to ${backLabel}`}
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{backLabel}</span>
          </button>
          <h1 className="text-sm font-extrabold tracking-tight">Note Preferences</h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="w-full max-w-xl mx-auto px-5 py-6 pb-20 space-y-7 flex-1">
        {/* Live Note Preview (applies inside every opened note only) */}
        <section
          className="rounded-3xl bg-card border border-border/60 p-6 transition-all duration-200 space-y-2"
          style={{ ['--sp-ui-scale' as any]: '1' }}
        >
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
            Preview · All Opened Notes Only
          </p>
          <p
            className={cn(fontCls, 'text-foreground transition-all duration-150')}
            style={{
              fontSize: `${noteFontSize}px`,
              lineHeight: noteLineHeight,
            }}
          >
            Grace does not erase our questions—it meets us inside them and invites us to keep walking in the light.
          </p>
          <p className="text-[11px] text-muted-foreground pt-1">
            Changes the text inside any note you open. The Notes list &amp; Study pages follow Settings.
          </p>
        </section>

        {/* Material 3 Thick Sliders: Text Size & Line Spacing */}
        <section className="rounded-3xl bg-card border border-border/60 p-5 space-y-5">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold flex items-center gap-2">
                <span className="font-serif text-base leading-none text-muted-foreground">Aa</span>
                Text Size
              </span>
              <span className="text-xs font-extrabold tabular-nums px-2.5 py-0.5 rounded-full bg-surface-low text-foreground">
                {noteFontSize}px
              </span>
            </div>
            <div className="flex items-center gap-3">
              <span className="text-xs font-bold text-muted-foreground shrink-0">A</span>
              <M3Slider
                min={13}
                max={24}
                step={1}
                value={noteFontSize}
                onChange={(val) => onUpdate({ noteFontSize: val })}
                ariaLabel="Note text size"
                className="flex-1"
              />
              <span className="text-lg font-extrabold shrink-0">A</span>
            </div>
          </div>

          <div className="border-t border-border/50 pt-5 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold">Line Spacing</span>
              <span className="text-xs font-extrabold tabular-nums px-2.5 py-0.5 rounded-full bg-surface-low text-foreground">
                {noteLineHeight.toFixed(1)}×
              </span>
            </div>
            <M3Slider
              min={1.3}
              max={2.4}
              step={0.1}
              value={noteLineHeight}
              onChange={(val) => onUpdate({ noteLineHeight: Math.round(val * 10) / 10 })}
              ariaLabel="Note line spacing"
            />
          </div>
        </section>

        {/* Typeface: Serif, Sans, Mono, Script (Handwriting) */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Typeface
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {NOTE_FONT_OPTIONS.map((f) => {
              const active = noteFont === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => onUpdate({ noteFont: f.id })}
                  className={cn(
                    'rounded-2xl py-3.5 px-3 border-2 flex flex-col items-center gap-0.5 transition-all active:scale-[0.97]',
                    active
                      ? 'bg-primary/20 border-primary text-foreground shadow-sm'
                      : 'bg-card border-border/60 text-muted-foreground hover:text-foreground hover:border-border'
                  )}
                >
                  <span className={cn('text-xl font-bold leading-tight', f.cls)}>Aa</span>
                  <span className="text-xs font-bold">{f.label}</span>
                  <span className="text-[10px] opacity-70">{f.sample}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Color Mode */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Writing Surface
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {THEME_OPTIONS.map((t) => {
              const active = settings.theme === t.id;
              const Icon = t.icon;
              return (
                <button
                  key={t.id}
                  onClick={() => onUpdate({ theme: t.id })}
                  className={cn(
                    'rounded-2xl py-3.5 px-3 border-2 flex flex-col items-center gap-1.5 transition-all active:scale-[0.97]',
                    t.swatch,
                    active ? 'ring-2 ring-primary ring-offset-2 ring-offset-background scale-[1.01]' : 'opacity-85 hover:opacity-100'
                  )}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-xs font-bold">{t.label}</span>
                </button>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
