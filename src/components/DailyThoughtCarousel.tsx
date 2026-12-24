import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Check,
  Compass,
  Heart,
  Pause,
  Play,
  Share2,
  Sparkles,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { DailyThoughtSlide, SCRIBERA_URL } from '@/services/daily-thoughts';

// Exact soundtrack rotation from Scribera (CommunityFeedTab)
const SOUNDTRACKS = [
  { name: 'Bamboo Dawn', url: 'https://res.cloudinary.com/drtxkkq1l/video/upload/v1782263761/Bamboo-Dawn.ogg' },
  { name: 'Bamboo Dawn II', url: 'https://res.cloudinary.com/drtxkkq1l/video/upload/v1782263757/Bamboo-Dawn-_1_.ogg' },
  { name: 'Morning Stillness', url: 'https://res.cloudinary.com/drtxkkq1l/video/upload/v1782263770/Morning-Stillness.ogg' },
  { name: 'Morning Stillness II', url: 'https://res.cloudinary.com/drtxkkq1l/video/upload/v1782263765/Morning-Stillness-_1_.ogg' },
  { name: 'Soft Morning Breeze', url: 'https://res.cloudinary.com/drtxkkq1l/video/upload/v1782263784/Soft-Morning-Breeze.ogg' },
  { name: 'Soft Morning Breeze II', url: 'https://res.cloudinary.com/drtxkkq1l/video/upload/v1782263775/Soft-Morning-Breeze-_1_.ogg' },
  { name: 'Still Water Dawn', url: 'https://res.cloudinary.com/drtxkkq1l/video/upload/v1782263794/Still-Water-Dawn.ogg' },
  { name: 'Still Water Dawn II', url: 'https://res.cloudinary.com/drtxkkq1l/video/upload/v1782263789/Still-Water-Dawn-_1_.ogg' },
  { name: 'Still Water Mornings', url: 'https://res.cloudinary.com/drtxkkq1l/video/upload/v1782263807/Still-Water-Mornings.ogg' },
  { name: 'Still Water Mornings II', url: 'https://res.cloudinary.com/drtxkkq1l/video/upload/v1782263800/Still-Water-Mornings-_1_.ogg' },
];

function getSoundtrackForToday(): { name: string; url: string } {
  const dayIndex = Math.floor(Date.now() / (1000 * 60 * 60 * 24));
  const idx = Math.abs(dayIndex) % SOUNDTRACKS.length;
  return SOUNDTRACKS[idx];
}

class MeditationSoundtrack {
  private audio: HTMLAudioElement | null = null;
  private isMuted = false;
  private trackUrl: string;

  constructor(trackUrl: string) {
    this.trackUrl = trackUrl;
  }

  start() {
    try {
      this.audio = new Audio(this.trackUrl);
      this.audio.loop = true;
      this.audio.volume = this.isMuted ? 0 : 0.45;
      const playPromise = this.audio.play();
      if (playPromise !== undefined) {
        playPromise.catch(() => {
          // Autoplay policy may block audio until user interaction
        });
      }
    } catch {
      // Ignore audio creation errors
    }
  }

  setMute(mute: boolean) {
    this.isMuted = mute;
    if (this.audio) {
      this.audio.volume = mute ? 0 : 0.45;
    }
  }

  stop() {
    if (!this.audio) return;
    try {
      const audioRef = this.audio;
      this.audio = null;
      let currentVol = audioRef.volume;
      const interval = window.setInterval(() => {
        if (currentVol > 0.05) {
          currentVol = Math.max(0, currentVol - 0.05);
          audioRef.volume = currentVol;
        } else {
          window.clearInterval(interval);
          audioRef.pause();
        }
      }, 50);
    } catch {
      // Ignore stop errors
    }
  }
}

function getSlideIcon(category: string) {
  const c = category.toLowerCase();
  if (c.includes('verse') || c.includes('scripture')) return <BookOpen className="w-4 h-4" />;
  if (c.includes('reflection')) return <Sparkles className="w-4 h-4" />;
  if (c.includes('exposition') || c.includes('guide')) return <Compass className="w-4 h-4" />;
  if (c.includes('prayer')) return <Heart className="w-4 h-4" />;
  return <Sparkles className="w-4 h-4" />;
}

interface DailyThoughtCarouselProps {
  open: boolean;
  slides: DailyThoughtSlide[];
  initialIndex?: number;
  date: string;
  onClose: () => void;
  onWriteNote: (slide: DailyThoughtSlide, date: string) => void;
}

export function DailyThoughtCarousel({
  open,
  slides,
  initialIndex = 0,
  date,
  onClose,
  onWriteNote,
}: DailyThoughtCarouselProps) {
  const [storyIndex, setStoryIndex] = useState(initialIndex);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [copiedFeedback, setCopiedFeedback] = useState(false);

  const timerRef = useRef<number | null>(null);
  const soundtrackRef = useRef<MeditationSoundtrack | null>(null);
  const isHoldPausedRef = useRef(false);

  // Reset to requested slide whenever opened
  useEffect(() => {
    if (open) {
      setStoryIndex(Math.min(Math.max(initialIndex, 0), Math.max(slides.length - 1, 0)));
      setProgress(0);
      setIsPaused(false);
      setCopiedFeedback(false);
    }
  }, [open, initialIndex, slides.length]);

  // Ambient soundtrack lifecycle (mirroring Scribera)
  useEffect(() => {
    if (!open) {
      if (soundtrackRef.current) {
        soundtrackRef.current.stop();
        soundtrackRef.current = null;
      }
      return;
    }

    if (!soundtrackRef.current) {
      const track = getSoundtrackForToday();
      soundtrackRef.current = new MeditationSoundtrack(track.url);
      soundtrackRef.current.start();
    }
    soundtrackRef.current.setMute(isMuted);

    return () => {
      if (soundtrackRef.current) {
        soundtrackRef.current.stop();
        soundtrackRef.current = null;
      }
    };
  }, [open, isMuted]);

  const handleNext = () => {
    setProgress(0);
    setStoryIndex((prev) => (prev >= slides.length - 1 ? prev : prev + 1));
  };

  const handlePrev = () => {
    setProgress(0);
    setStoryIndex((prev) => (prev <= 0 ? 0 : prev - 1));
  };

  // Auto-advance segmented progress bar (reading-speed adaptive)
  useEffect(() => {
    if (!open || slides.length === 0) {
      setProgress(0);
      return;
    }

    if (isPaused) {
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }

    // Freeze at 100% on the last slide; user taps "Amen" or "X" to exit
    if (storyIndex >= slides.length - 1) {
      setProgress(100);
      if (timerRef.current) window.clearInterval(timerRef.current);
      return;
    }

    const current = slides[Math.min(storyIndex, slides.length - 1)];
    const words = current?.text ? current.text.trim().split(/\s+/).length : 15;
    const duration = Math.max(3500, Math.min(12000, (words / 3.3) * 1000 + 2500));
    const interval = 50;
    const incrementVal = (interval / duration) * 100;

    timerRef.current = window.setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          handleNext();
          return 0;
        }
        return prev + incrementVal;
      });
    }, interval);

    return () => {
      if (timerRef.current) window.clearInterval(timerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, storyIndex, isPaused, slides.length]);

  // Keyboard navigation (Escape, Left, Right, Space)
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') handleNext();
      else if (e.key === 'ArrowLeft') handlePrev();
      else if (e.key === ' ') {
        e.preventDefault();
        setIsPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, slides.length]);

  if (!open || slides.length === 0) return null;

  const safeIndex = Math.min(storyIndex, slides.length - 1);
  const currentSlide = slides[safeIndex];
  const isLast = safeIndex === slides.length - 1;

  const handleShare = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const shareUrl = `${SCRIBERA_URL}/community?thought=${encodeURIComponent(currentSlide.id)}&date=${encodeURIComponent(date)}`;
    const shareText = `${currentSlide.category}\n${currentSlide.title ? currentSlide.title + '\n' : ''}"${currentSlide.text}"\n\nPowered by Scribera`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: currentSlide.title || 'Daily Thought',
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share failed; fall back to clipboard
      }
    }
    try {
      await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
      setCopiedFeedback(true);
      window.setTimeout(() => setCopiedFeedback(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const pauseOnHold = () => {
    isHoldPausedRef.current = true;
    setIsPaused(true);
  };

  const resumeFromHold = () => {
    if (isHoldPausedRef.current) {
      isHoldPausedRef.current = false;
      setIsPaused(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[2000] bg-black flex flex-col items-center justify-center animate-in fade-in duration-200 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Daily Thoughts Carousel"
    >
      <div className="w-full max-w-lg h-full flex flex-col relative justify-between p-4">
        {/* Top segmented progress bars */}
        <div className="flex gap-1.5 w-full pt-[calc(env(safe-area-inset-top,0px)+8px)] z-20">
          {slides.map((s, idx) => (
            <div key={s.id} className="flex-1 h-1 bg-white/30 rounded overflow-hidden">
              <div
                className="h-full bg-white transition-all duration-75"
                style={{
                  width: idx < safeIndex ? '100%' : idx === safeIndex ? `${progress}%` : '0%',
                }}
              />
            </div>
          ))}
        </div>

        {/* Top Scribera attribution & controls bar */}
        <div className="flex items-center justify-between w-full mt-2 z-20 text-white">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-full bg-white/20 flex items-center justify-center text-xs font-bold border border-white/15">
              S
            </div>
            <div>
              <a
                href={SCRIBERA_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="text-xs font-bold tracking-wide hover:underline"
              >
                Scribera
              </a>
              <p className="text-[10px] opacity-70 leading-tight">Daily Thoughts</p>
            </div>
          </div>

          <div className="flex items-center gap-1">
            <button
              onClick={(e) => {
                e.stopPropagation();
                setIsMuted((m) => !m);
              }}
              className="h-9 w-9 flex items-center justify-center text-white hover:bg-white/15 rounded-full transition-colors"
              title={isMuted ? 'Unmute ambient sound' : 'Mute ambient sound'}
              aria-label={isMuted ? 'Unmute ambient sound' : 'Mute ambient sound'}
            >
              {isMuted ? <VolumeX className="w-[18px] h-[18px]" /> : <Volume2 className="w-[18px] h-[18px]" />}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                setIsPaused((p) => !p);
              }}
              className="h-9 w-9 flex items-center justify-center text-white hover:bg-white/15 rounded-full transition-colors"
              title={isPaused ? 'Play' : 'Pause'}
              aria-label={isPaused ? 'Play' : 'Pause'}
            >
              {isPaused ? <Play className="w-[18px] h-[18px]" /> : <Pause className="w-[18px] h-[18px]" />}
            </button>
            <button
              onClick={handleShare}
              className="h-9 w-9 flex items-center justify-center text-white hover:bg-white/15 rounded-full transition-colors"
              title="Share this thought"
              aria-label="Share this thought"
            >
              {copiedFeedback ? <Check className="w-[18px] h-[18px] text-emerald-300" /> : <Share2 className="w-[18px] h-[18px]" />}
            </button>
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="h-9 w-9 flex items-center justify-center text-white hover:bg-white/15 rounded-full transition-colors"
              title="Close"
              aria-label="Close carousel"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Middle Story Card */}
        <div
          className="flex-1 flex items-center justify-center my-5 relative"
          onPointerDown={pauseOnHold}
          onPointerUp={resumeFromHold}
          onPointerLeave={resumeFromHold}
          onTouchCancel={resumeFromHold}
        >
          {/* Tap Left / Right Navigation */}
          <div
            className="absolute left-0 top-0 bottom-0 w-[30%] z-10 cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              handlePrev();
            }}
          />
          <div
            className="absolute right-0 top-0 bottom-0 w-[70%] z-10 cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              handleNext();
            }}
          />

          <div
            className="w-full max-w-[420px] h-full max-h-[680px] rounded-2xl p-7 sm:p-8 flex flex-col justify-between shadow-2xl relative overflow-hidden border border-white/15 transition-all duration-300"
            style={{ background: currentSlide.bgGradient }}
          >
            {/* Subtle watermark */}
            <div className="absolute -right-16 -bottom-16 text-[140px] font-bold text-white/[0.04] select-none pointer-events-none leading-none">
              Scribera
            </div>

            <div className="flex flex-col gap-3.5 mt-4 relative z-20">
              <div className="inline-flex items-center gap-2 bg-white/15 backdrop-blur-md px-3 py-1 rounded-full text-white text-[10px] font-bold tracking-wider uppercase border border-white/15 w-fit">
                {getSlideIcon(currentSlide.category)}
                {currentSlide.category}
              </div>
              {currentSlide.title && (
                <h2 className="text-2xl font-bold font-serif tracking-tight leading-snug text-white">
                  {currentSlide.title}
                </h2>
              )}
            </div>

            <p className="text-xl sm:text-[22px] font-serif font-medium text-white/95 leading-relaxed pr-2 border-l-2 border-white/25 pl-4 my-auto relative z-20 overflow-y-auto max-h-[55%]">
              {currentSlide.text}
            </p>

            {/* Bottom card actions */}
            <div className="mt-auto pt-4 flex flex-col items-center gap-2.5 z-30 relative">
              <div className="flex items-center gap-3">
                <button
                  onClick={handleShare}
                  className="flex items-center gap-1.5 text-white/75 hover:text-white text-[11px] font-semibold tracking-wide transition-colors"
                >
                  {copiedFeedback ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Share2 className="w-3.5 h-3.5" />}
                  {copiedFeedback ? 'Copied!' : 'Share'}
                </button>
                <span className="text-white/30">·</span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                    onWriteNote(currentSlide, date);
                  }}
                  className="text-white/85 hover:text-white text-[11px] font-semibold tracking-wide underline underline-offset-2 decoration-white/35 hover:decoration-white transition-colors"
                >
                  Write note →
                </button>
              </div>

              {isLast ? (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  className="px-8 py-2.5 rounded-full bg-white/20 hover:bg-white/30 text-white font-bold border border-white/30 backdrop-blur-md transition-all active:scale-95 shadow-lg flex items-center gap-2 text-sm"
                >
                  <Check className="w-4 h-4 text-emerald-300" />
                  <span>Amen</span>
                </button>
              ) : (
                <a
                  href={SCRIBERA_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-[10px] text-white/50 hover:text-white/80 font-sans tracking-widest uppercase transition-colors"
                >
                  Powered by Scribera
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Bottom tap guidance */}
        <div className="flex justify-between w-full px-3 text-white/45 text-[10px] font-bold uppercase tracking-widest z-20 pb-3">
          <button
            onClick={(e) => {
              e.stopPropagation();
              handlePrev();
            }}
            className="hover:text-white transition-colors"
          >
            Tap Left to Go Back
          </button>
          {!isLast ? (
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleNext();
              }}
              className="hover:text-white transition-colors"
            >
              Tap Right to Skip
            </button>
          ) : (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onClose();
              }}
              className="hover:text-white transition-colors"
            >
              Tap Amen to Finish
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
