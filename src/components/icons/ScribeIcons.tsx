import React from 'react';

interface IconProps {
  className?: string;
}

/** Scribe book mark: Book silhouette with inscribed S (for ScribePad) */
export function ScribeBookSIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a2.5 2.5 0 0 1 0-5H20" />
      <path d="M14.3 7.25C13.75 6.05 10.35 5.95 9.85 7.6c-.45 1.5 4.8 1.75 4.5 3.8-.3 1.7-4.1 1.75-4.7.4" />
    </svg>
  );
}

/** ScribePad App Icon mark: Book with inscribed S enclosed cleanly inside a circle */
export function ScribeAppIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" strokeWidth="1.65" />
      <g transform="translate(5.34 5.34) scale(0.555)">
        <path
          d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a2.5 2.5 0 0 1 0-5H20"
          strokeWidth="2.1"
        />
        <path
          d="M14.3 7.25C13.75 6.05 10.35 5.95 9.85 7.6c-.45 1.5 4.8 1.75 4.5 3.8-.3 1.7-4.1 1.75-4.7.4"
          strokeWidth="2.25"
        />
      </g>
    </svg>
  );
}

/** Custom ScribePad brand mark */
export function ScribeMark({ className = 'w-5 h-5' }: IconProps) {
  return <ScribeAppIcon className={className} />;
}

/** Custom Note icon: soft page with gentle folded corner & ruled lines */
export function NoteIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4.5" y="3.5" width="15" height="17" rx="3.5" />
      <path d="M8.5 9H15.5" />
      <path d="M8.5 12.75H15.5" />
      <path d="M8.5 16.5H12.2" />
    </svg>
  );
}

/** Custom Bible icon: minimalist open book with subtle bookmark ribbon */
export function BibleIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 6.5C10.2 5.2 7.5 4.8 4 5.3V18.2C7.4 17.7 10.1 18.1 12 19.5C13.9 18.1 16.6 17.7 20 18.2V5.3C16.5 4.8 13.8 5.2 12 6.5Z" />
      <path d="M12 6.5V19.5" />
      <path d="M16 5.2V10.5L17.3 9.5L18.6 10.5V5.4" strokeWidth="1.5" />
    </svg>
  );
}

/** Custom Split-View icon: two balanced panes inside a soft frame */
export function SplitIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3.5" y="4.5" width="17" height="15" rx="3.5" />
      <path d="M12 4.5V19.5" />
    </svg>
  );
}

/** Custom Portrait Horizontal Split icon */
export function SplitHorizontalIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="4.5" y="3.5" width="15" height="17" rx="3.5" />
      <path d="M4.5 12H19.5" />
    </svg>
  );
}

/** Custom Swap icon: crisp opposing directional arrows */
export function SwapIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8.5 6V17.5" />
      <path d="M5.5 9L8.5 6L11.5 9" />
      <path d="M15.5 18V6.5" />
      <path d="M12.5 15L15.5 18L18.5 15" />
    </svg>
  );
}

/** Custom Horizontal Swap icon for landscape/desktop side-by-side split */
export function SwapHorizontalIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6 8.5H17.5" />
      <path d="M14.5 5.5L17.5 8.5L14.5 11.5" />
      <path d="M18 15.5H6.5" />
      <path d="M9.5 12.5L6.5 15.5L9.5 18.5" />
    </svg>
  );
}

/** Custom Quote icon: soft editorial double quotation marks */
export function QuoteIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5.5 12.5C5.5 9.2 7.2 6.8 10.2 6" />
      <rect x="4.5" y="12.5" width="5.5" height="5.5" rx="1.8" />
      <path d="M14.5 12.5C14.5 9.2 16.2 6.8 19.2 6" />
      <rect x="13.5" y="12.5" width="5.5" height="5.5" rx="1.8" />
    </svg>
  );
}

/** Custom Annotate icon: subtle inline link pill + pen spark */
export function AnnotateIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12.5 19.5H6.5C5.1 19.5 4 18.4 4 17V7C4 5.6 5.1 4.5 6.5 4.5H15" />
      <path d="M8 10H12" />
      <path d="M18.6 7.4L19.6 8.4C20.2 9 20.2 9.9 19.6 10.5L13.2 16.9L10.3 17.5L10.9 14.6L17.3 8.2C17.8 7.6 18.1 7.1 18.6 7.4Z" />
    </svg>
  );
}

/** Custom Copy icon */
export function CopyIcon({ className = 'w-4 h-4' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <rect x="8.5" y="8.5" width="11" height="11" rx="3" />
      <path d="M15.5 8.5V7C15.5 5.6 14.4 4.5 13 4.5H7C5.6 4.5 4.5 5.6 4.5 7V13C4.5 14.4 5.6 15.5 7 15.5H8.5" />
    </svg>
  );
}

/** Custom Home icon: soft rounded roof */
export function HomeIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 11.2L10.7 5.2C11.4 4.5 12.6 4.5 13.3 5.2L19.5 11.2" />
      <path d="M6.5 9.5V17.5C6.5 18.6 7.4 19.5 8.5 19.5H15.5C16.6 19.5 17.5 18.6 17.5 17.5V9.5" />
      <path d="M10.2 19.5V14.8C10.2 14.2 10.6 13.8 11.2 13.8H12.8C13.4 13.8 13.8 14.2 13.8 14.8V19.5" />
    </svg>
  );
}

/** Custom Quick Note icon */
export function QuickNoteIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13 3.5L6.5 13H11.5L10.5 20.5L17.5 10.5H12.5L13 3.5Z" />
    </svg>
  );
}

/** Custom Settings icon: refined minimal sliders */
export function SettingsIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4.5 8H11" />
      <path d="M15 8H19.5" />
      <circle cx="13" cy="8" r="2" />
      <path d="M4.5 16H8.5" />
      <path d="M12.5 16H19.5" />
      <circle cx="10.5" cy="16" r="2" />
    </svg>
  );
}

/** Custom Daily Thoughts icon: warm minimalist sunrise over calm horizon */
export function DailyThoughtIcon({ className = 'w-5 h-5' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 4V6.2" />
      <path d="M6.2 7.2L7.7 8.7" />
      <path d="M17.8 7.2L16.3 8.7" />
      <path d="M7.5 14.5C7.5 12.01 9.51 10 12 10C14.49 10 16.5 12.01 16.5 14.5" />
      <path d="M3.5 14.5H20.5" />
      <path d="M6.5 18H17.5" />
    </svg>
  );
}

