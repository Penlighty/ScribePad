import React from 'react';
import {
  AlignCenter,
  AlignLeft,
  ArrowLeft,
  Contrast,
  Moon,
  Sun,
} from 'lucide-react';
import {
  AppSettings,
  ReaderAlign,
  ReaderFont,
  ThemeMode,
} from '@/types';
import { BIBLE_TRANSLATIONS } from '@/services/bible';
import { AppSelect } from '@/components/ui/AppSelect';
import { M3Slider } from '@/components/ui/M3Slider';
import { BibleIcon } from '@/components/icons/ScribeIcons';
import { cn } from '@/lib/utils';

interface ReaderSettingsPageProps {
  settings: AppSettings;
  activeVersion: string;
  backLabel?: string;
  onVersionChange: (version: string) => void;
  onOpenVersionsPage?: () => void;
  onUpdate: (patch: Partial<AppSettings>) => void;
  onBack: () => void;
}

const FONT_OPTIONS: { id: ReaderFont; label: string; sample: string; cls: string }[] = [
  { id: 'serif', label: 'Serif', sample: 'Newsreader', cls: 'font-serif' },
  { id: 'sans', label: 'Sans', sample: 'Inter', cls: 'font-sans' },
  { id: 'mono', label: 'Mono', sample: 'JetBrains', cls: 'font-mono' },
];

const ALIGN_OPTIONS: { id: ReaderAlign; label: string; icon: React.ElementType }[] = [
  { id: 'left', label: 'Left', icon: AlignLeft },
  { id: 'center', label: 'Center', icon: AlignCenter },
];

const THEME_OPTIONS: { id: ThemeMode; label: string; swatch: string; icon: React.ElementType }[] = [
  { id: 'light', label: 'Light', swatch: 'bg-[#faf8f4] border-[#ded8ce] text-[#28231f]', icon: Sun },
  { id: 'sepia', label: 'Sepia', swatch: 'bg-[#f8f0df] border-[#d8c4a0] text-[#3d2814]', icon: BibleIcon },
  { id: 'grayscale', label: 'Grayscale', swatch: 'bg-[#f5f5f5] border-[#bdbdbd] text-[#1a1a1a]', icon: Contrast },
  { id: 'dark', label: 'Dark', swatch: 'bg-[#191614] border-[#332d29] text-[#f3f0ec]', icon: Moon },
];

export function ReaderSettingsPage({
  settings,
  activeVersion,
  backLabel = 'Bible',
  onVersionChange,
  onOpenVersionsPage,
  onUpdate,
  onBack,
}: ReaderSettingsPageProps) {
  const fontCls =
    settings.readerFont === 'sans'
      ? 'font-sans'
      : settings.readerFont === 'mono'
        ? 'font-mono'
        : 'font-serif';

  const readerFontWeight = settings.readerFontWeight ?? 400;
  const weightLabel =
    readerFontWeight >= 700
      ? 'Bold'
      : readerFontWeight >= 600
        ? 'Semibold'
        : readerFontWeight >= 500
          ? 'Medium'
          : 'Regular';

  return (
    <div className="min-h-full bg-background flex flex-col">
      {/* Clean Dedicated Page Header */}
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
          <h1 className="text-sm font-extrabold tracking-tight">Reader Preferences</h1>
          <div className="w-16" />
        </div>
      </header>

      <main className="w-full max-w-xl mx-auto px-5 py-6 pb-20 space-y-7 flex-1">
        {/* Live Scripture Preview (isolated from Global App Font Size) */}
        <section
          className={cn(
            'rounded-3xl bg-card border border-border/60 p-6 transition-all duration-200',
            settings.readerAlign === 'center' && 'text-center'
          )}
          style={{
            filter: `brightness(${settings.readerBrightness})`,
            ['--sp-ui-scale' as any]: '1',
          }}
        >
          <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground mb-2">
            Preview · John 1:5 ({activeVersion}) · Bible Only
          </p>
          <p
            className={cn(fontCls, 'text-foreground transition-all duration-150')}
            style={{
              fontSize: `${settings.fontSize}px`,
              lineHeight: settings.readerLineHeight ?? 1.8,
              fontWeight: readerFontWeight,
            }}
          >
            <sup className="font-sans font-bold text-[0.7em] text-amber-600/90 dark:text-amber-400 mr-1.5">
              5
            </sup>
            The light shines in the darkness, and the darkness has not overcome it.
          </p>
        </section>

        {/* Material 3 Thick Sliders: Brightness, Text Size, Font Weight & Line Spacing */}
        <section className="space-y-5">
          <div className="rounded-3xl bg-card border border-border/60 p-5 space-y-5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold flex items-center gap-2">
                  <Sun className="w-4 h-4 text-muted-foreground" />
                  Brightness
                </span>
                <span className="text-xs font-extrabold tabular-nums px-2.5 py-0.5 rounded-full bg-surface-low text-foreground">
                  {Math.round(settings.readerBrightness * 100)}%
                </span>
              </div>
              <M3Slider
                min={65}
                max={100}
                step={5}
                value={Math.round(settings.readerBrightness * 100)}
                onChange={(val) => onUpdate({ readerBrightness: val / 100 })}
                ariaLabel="Reading brightness"
              />
            </div>

            <div className="border-t border-border/50 pt-5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold flex items-center gap-2">
                  <span className="font-serif text-base leading-none text-muted-foreground">Aa</span>
                  Text Size
                </span>
                <span className="text-xs font-extrabold tabular-nums px-2.5 py-0.5 rounded-full bg-surface-low text-foreground">
                  {settings.fontSize}px
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-muted-foreground shrink-0">A</span>
                <M3Slider
                  min={13}
                  max={24}
                  step={1}
                  value={settings.fontSize}
                  onChange={(val) => onUpdate({ fontSize: val })}
                  ariaLabel="Bible text size"
                  className="flex-1"
                />
                <span className="text-lg font-extrabold shrink-0">A</span>
              </div>
            </div>

            <div className="border-t border-border/50 pt-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">Font Weight</span>
                <span className="text-xs font-extrabold tabular-nums px-2.5 py-0.5 rounded-full bg-surface-low text-foreground">
                  {weightLabel} · {readerFontWeight}
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-normal text-muted-foreground shrink-0">A</span>
                <M3Slider
                  min={400}
                  max={700}
                  step={100}
                  value={readerFontWeight}
                  onChange={(val) => onUpdate({ readerFontWeight: val })}
                  ariaLabel="Bible font weight"
                  className="flex-1"
                />
                <span className="text-sm font-bold text-foreground shrink-0">A</span>
              </div>
              <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                {([
                  { w: 400, label: 'Regular' },
                  { w: 500, label: 'Medium' },
                  { w: 600, label: 'Semibold' },
                  { w: 700, label: 'Bold' },
                ] as const).map((opt) => (
                  <button
                    key={opt.w}
                    type="button"
                    onClick={() => onUpdate({ readerFontWeight: opt.w })}
                    style={{ fontWeight: opt.w }}
                    className={cn(
                      'py-1.5 px-1 rounded-xl text-[11px] border transition-colors text-center',
                      readerFontWeight === opt.w
                        ? 'bg-primary/20 border-primary text-foreground'
                        : 'bg-surface-low border-transparent text-muted-foreground hover:text-foreground'
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="border-t border-border/50 pt-5 space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">Line Spacing</span>
                <span className="text-xs font-extrabold tabular-nums px-2.5 py-0.5 rounded-full bg-surface-low text-foreground">
                  {(settings.readerLineHeight ?? 1.8).toFixed(1)}×
                </span>
              </div>
              <M3Slider
                min={1.3}
                max={2.4}
                step={0.1}
                value={settings.readerLineHeight ?? 1.8}
                onChange={(val) => onUpdate({ readerLineHeight: Math.round(val * 10) / 10 })}
                ariaLabel="Bible line spacing"
              />
            </div>
          </div>
        </section>

        {/* Font Family */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Typeface
          </h2>
          <div className="grid grid-cols-3 gap-2.5">
            {FONT_OPTIONS.map((f) => {
              const active = settings.readerFont === f.id;
              return (
                <button
                  key={f.id}
                  onClick={() => onUpdate({ readerFont: f.id })}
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
            Reading Surface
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

        {/* Alignment & Translation */}
        <section className="space-y-2.5">
          <h2 className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground px-1">
            Layout &amp; Translation
          </h2>
          <div className="rounded-3xl bg-card border border-border/60 divide-y divide-border/50">
            <div className="p-4 flex items-center justify-between gap-4">
              <span className="text-sm font-semibold">Alignment</span>
              <div className="flex items-center gap-1 bg-surface-low p-1 rounded-full">
                {ALIGN_OPTIONS.map((a) => {
                  const Icon = a.icon;
                  const active = settings.readerAlign === a.id;
                  return (
                    <button
                      key={a.id}
                      onClick={() => onUpdate({ readerAlign: a.id })}
                      className={cn(
                        'flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold transition-colors',
                        active
                          ? 'bg-card shadow-sm text-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {a.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="p-4 flex items-center justify-between gap-4">
              <span className="text-sm font-semibold">Translation</span>
              {onOpenVersionsPage ? (
                <button
                  onClick={onOpenVersionsPage}
                  className="px-3.5 py-2 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-bold transition-colors"
                >
                  {BIBLE_TRANSLATIONS.find((t) => t.id.toUpperCase() === activeVersion.toUpperCase())?.label || activeVersion} · Manage →
                </button>
              ) : (
                <AppSelect
                  value={activeVersion}
                  onChange={onVersionChange}
                  ariaLabel="Bible translation"
                  searchable
                  searchPlaceholder="Search translation…"
                  align="right"
                  menuMinWidth={240}
                  triggerClassName="px-3.5 py-2 text-xs font-bold"
                  options={BIBLE_TRANSLATIONS.map((t) => ({
                    value: t.id,
                    label: t.label,
                    hint: t.title,
                  }))}
                />
              )}
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
