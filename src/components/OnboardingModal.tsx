import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  HardDrive,
  LayoutGrid,
  Layers,
  X,
} from 'lucide-react';
import { SermonNote } from '@/types';
import { requestDeviceStorageAccess } from '@/services/local-device-storage';
import { requestNotificationPermission, scheduleDailyThoughtReminder } from '@/services/notifications';
import { promptAddHomeScreenWidget, requestDrawOverPermission } from '@/services/device-prompts';
import { BibleIcon, DailyThoughtIcon, NoteIcon } from '@/components/icons/ScribeIcons';
import { cn } from '@/lib/utils';

interface OnboardingModalProps {
  open: boolean;
  notes: SermonNote[];
  notificationTime: string;
  onEnableNotifications: (enabled: boolean) => void;
  onEnableBubble: (enabled: boolean) => void;
  onComplete: () => void;
}

export function OnboardingModal({
  open,
  notes,
  notificationTime,
  onEnableNotifications,
  onEnableBubble,
  onComplete,
}: OnboardingModalProps) {
  const [step, setStep] = useState(0);
  const [doneMap, setDoneMap] = useState<Record<string, boolean>>({});
  const [statusMsg, setStatusMsg] = useState('');

  if (!open) return null;

  const markDone = (key: string, msg: string) => {
    setDoneMap((prev) => ({ ...prev, [key]: true }));
    setStatusMsg(msg);
  };

  const slides = [
    {
      id: 'welcome',
      badge: 'Welcome',
      title: 'Meet ScribePad',
      body: 'A calm, clutter-free space for your notes and Bible study — designed to keep Scripture one tap away.',
      visual: (
        <div className="flex flex-col items-center gap-3 py-4">
          <img
            src="/app-icon.png"
            alt="ScribePad"
            className="w-24 h-24 rounded-[26px] shadow-[0_14px_34px_rgba(63,51,40,0.28)]"
          />
          <div className="flex items-center gap-2 text-[11px] font-semibold text-muted-foreground">
            <span>Fast</span>
            <span>·</span>
            <span>Offline-ready</span>
            <span>·</span>
            <span>Clean</span>
          </div>
        </div>
      ),
    },
    {
      id: 'bible-notes',
      badge: 'Core Flow',
      title: 'Read & capture effortlessly',
      body: 'Open the Bible alone or alongside your notes. Tap any verse to Quote the full text or Annotate just the reference across 30+ English translations.',
      visual: (
        <div className="grid grid-cols-2 gap-3 py-3 w-full max-w-[290px] mx-auto">
          <div className="rounded-2xl bg-surface-low p-4 flex flex-col items-center gap-2 text-center">
            <div className="w-10 h-10 rounded-full bg-primary/25 flex items-center justify-center text-foreground">
              <BibleIcon className="w-5 h-5" />
            </div>
            <p className="text-xs font-bold">Bible Reader</p>
            <p className="text-[10px] text-muted-foreground leading-snug">
              Scroll-to-fullscreen &amp; modern fonts
            </p>
          </div>
          <div className="rounded-2xl bg-surface-low p-4 flex flex-col items-center gap-2 text-center">
            <div className="w-10 h-10 rounded-full bg-primary/25 flex items-center justify-center text-foreground">
              <NoteIcon className="w-5 h-5" />
            </div>
            <p className="text-xs font-bold">Rich Notes</p>
            <p className="text-[10px] text-muted-foreground leading-snug">
              Tags, sorting &amp; linked verses
            </p>
          </div>
        </div>
      ),
    },
    {
      id: 'thoughts',
      badge: 'Daily Inspiration',
      title: 'Daily Thoughts & smart search',
      body: 'Swipe through today’s Daily Thoughts powered by Scribera (or tap to open the ambient carousel). Search finds notes, tags, and verses instantly.',
      visual: (
        <div className="rounded-2xl bg-gradient-to-br from-[#d97706] to-[#ea580c] p-5 text-white w-full max-w-[290px] mx-auto shadow-lg space-y-2">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider opacity-90">
            <DailyThoughtIcon className="w-3.5 h-3.5" />
            <span>Powered by Scribera</span>
          </div>
          <p className="font-serif italic text-sm leading-relaxed">
            &ldquo;The light shines in the darkness, and the darkness has not overcome it.&rdquo;
          </p>
          <div className="flex items-center gap-1 pt-1">
            <span className="w-5 h-1.5 rounded-full bg-white" />
            <span className="w-1.5 h-1.5 rounded-full bg-white/45" />
            <span className="w-1.5 h-1.5 rounded-full bg-white/45" />
          </div>
        </div>
      ),
    },
    {
      id: 'setup',
      badge: 'Quick Setup',
      title: 'Enable helpful permissions',
      body: 'Grant access below so ScribePad saves locally, reminds you daily, and stays a tap away.',
      visual: (
        <div className="space-y-2 w-full text-left">
          <button
            type="button"
            onClick={async () => {
              const res = await requestDeviceStorageAccess(notes);
              markDone('storage', res.message);
            }}
            className="w-full rounded-2xl bg-surface-low hover:bg-surface-mid px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <HardDrive className="w-4 h-4 text-foreground shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">Local File Access</p>
                <p className="text-[10px] text-muted-foreground truncate">Save notes on your device</p>
              </div>
            </div>
            <span
              className={cn(
                'px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0',
                doneMap.storage ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-card border border-border/60'
              )}
            >
              {doneMap.storage ? <Check className="w-3 h-3" /> : 'Allow'}
            </span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const res = await requestNotificationPermission();
              if (res.granted) {
                onEnableNotifications(true);
                await scheduleDailyThoughtReminder(notificationTime, true);
              }
              markDone('notif', res.message);
            }}
            className="w-full rounded-2xl bg-surface-low hover:bg-surface-mid px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Bell className="w-4 h-4 text-foreground shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">Daily Thought Alerts</p>
                <p className="text-[10px] text-muted-foreground truncate">Gentle reminder at {notificationTime}</p>
              </div>
            </div>
            <span
              className={cn(
                'px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0',
                doneMap.notif ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-card border border-border/60'
              )}
            >
              {doneMap.notif ? <Check className="w-3 h-3" /> : 'Allow'}
            </span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const res = await requestDrawOverPermission();
              onEnableBubble(true);
              markDone('overlay', res.message);
            }}
            className="w-full rounded-2xl bg-surface-low hover:bg-surface-mid px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <Layers className="w-4 h-4 text-foreground shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">Quick-Note Floating Tab</p>
                <p className="text-[10px] text-muted-foreground truncate">Draw over other apps on mobile</p>
              </div>
            </div>
            <span
              className={cn(
                'px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0',
                doneMap.overlay ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-card border border-border/60'
              )}
            >
              {doneMap.overlay ? <Check className="w-3 h-3" /> : 'Enable'}
            </span>
          </button>

          <button
            type="button"
            onClick={async () => {
              const res = await promptAddHomeScreenWidget();
              markDone('widget', res.message);
            }}
            className="w-full rounded-2xl bg-surface-low hover:bg-surface-mid px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <LayoutGrid className="w-4 h-4 text-foreground shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold truncate">Home Screen Widget</p>
                <p className="text-[10px] text-muted-foreground truncate">One-tap access from your launcher</p>
              </div>
            </div>
            <span
              className={cn(
                'px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0',
                doneMap.widget ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300' : 'bg-card border border-border/60'
              )}
            >
              {doneMap.widget ? <Check className="w-3 h-3" /> : 'Add'}
            </span>
          </button>

          {statusMsg && (
            <p className="text-[10px] text-muted-foreground px-1 pt-0.5 leading-snug">
              {statusMsg}
            </p>
          )}
        </div>
      ),
    },
  ];

  const current = slides[step];
  const isLast = step === slides.length - 1;

  return (
    <div
      className="fixed inset-0 z-[1500] bg-black/50 backdrop-blur-[3px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ScribePad Onboarding"
    >
      <div className="w-full max-w-sm rounded-[28px] bg-card border border-border/70 shadow-2xl p-6 space-y-5 sheet-enter">
        <div className="flex items-center justify-between">
          <span className="px-2.5 py-0.5 rounded-full bg-primary/20 text-foreground text-[10px] font-extrabold uppercase tracking-wider">
            {current.badge}
          </span>
          <button
            onClick={onComplete}
            className="p-1.5 rounded-full hover:bg-surface-low text-muted-foreground hover:text-foreground transition-colors"
            aria-label="Skip onboarding"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="min-h-[176px] flex items-center justify-center">{current.visual}</div>

        <div className="text-center space-y-1.5">
          <h2 className="text-xl font-extrabold tracking-tight">{current.title}</h2>
          <p className="text-xs leading-relaxed text-muted-foreground">{current.body}</p>
        </div>

        {/* Step dots */}
        <div className="flex items-center justify-center gap-1.5">
          {slides.map((s, idx) => (
            <span
              key={s.id}
              className={cn(
                'h-1.5 rounded-full transition-all duration-300',
                idx === step ? 'w-6 bg-primary' : 'w-1.5 bg-border'
              )}
            />
          ))}
        </div>

        {/* Navigation Buttons */}
        <div className="flex items-center justify-between gap-2 pt-1">
          {step > 0 ? (
            <button
              onClick={() => setStep((s) => s - 1)}
              className="inline-flex items-center gap-1 px-4 py-2.5 rounded-full bg-surface-low hover:bg-surface-mid text-xs font-bold transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back
            </button>
          ) : (
            <button
              onClick={onComplete}
              className="px-4 py-2.5 rounded-full text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
            >
              Skip
            </button>
          )}

          {isLast ? (
            <button
              onClick={onComplete}
              className="inline-flex items-center gap-1.5 px-6 py-2.5 rounded-full btn-honey text-xs font-extrabold shadow-sm active:scale-95 transition-transform"
            >
              Get Started
              <Check className="w-3.5 h-3.5" />
            </button>
          ) : (
            <button
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full btn-honey text-xs font-extrabold shadow-sm active:scale-95 transition-transform"
            >
              Next
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
