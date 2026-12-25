import React from 'react';
import { BookA } from 'lucide-react';
import { BibleIcon, NoteIcon, SplitHorizontalIcon } from '@/components/icons/ScribeIcons';
import { cn } from '@/lib/utils';

export type WorkspaceTab = 'note' | 'bible' | 'study';

interface WorkspaceTabBarProps {
  activeTab: WorkspaceTab;
  bibleVersion?: string;
  noteLabel?: string;
  showSplit?: boolean;
  splitActive?: boolean;
  onSelectNote: () => void;
  onSelectBible: () => void;
  onSelectStudy: () => void;
  onToggleSplit?: () => void;
}

/**
 * Dynamic 3-tab workspace switcher (Note | Bible | Study).
 * Only the currently active tab expands to show its full label;
 * inactive tabs collapse neatly to compact icon buttons.
 */
export function WorkspaceTabBar({
  activeTab,
  bibleVersion,
  noteLabel = 'Note',
  showSplit = false,
  splitActive = false,
  onSelectNote,
  onSelectBible,
  onSelectStudy,
  onToggleSplit,
}: WorkspaceTabBarProps) {
  const isNoteActive = activeTab === 'note' && !splitActive;
  const isBibleActive = activeTab === 'bible' && !splitActive;
  const isStudyActive = activeTab === 'study' && !splitActive;

  return (
    <div className="shrink-0 px-3 py-1.5 bg-card border-b border-border/60 flex items-center gap-1.5">
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={onSelectNote}
          title={noteLabel}
          aria-label={noteLabel}
          aria-current={isNoteActive ? 'page' : undefined}
          className={cn(
            'min-h-9 py-1 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-all duration-200 overflow-hidden whitespace-nowrap shrink-0',
            isNoteActive
              ? 'px-3.5 bg-secondary text-secondary-foreground'
              : 'w-9 bg-surface-low text-muted-foreground hover:text-foreground'
          )}
        >
          <NoteIcon className="w-4 h-4 shrink-0" />
          {isNoteActive && <span>{noteLabel}</span>}
        </button>

        <button
          type="button"
          onClick={onSelectBible}
          title={bibleVersion ? `Bible (${bibleVersion})` : 'Bible'}
          aria-label={bibleVersion ? `Bible (${bibleVersion})` : 'Bible'}
          aria-current={isBibleActive ? 'page' : undefined}
          className={cn(
            'min-h-9 py-1 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-all duration-200 overflow-hidden whitespace-nowrap shrink-0',
            isBibleActive
              ? 'px-3.5 bg-secondary text-secondary-foreground'
              : 'w-9 bg-surface-low text-muted-foreground hover:text-foreground'
          )}
        >
          <BibleIcon className="w-4 h-4 shrink-0" />
          {isBibleActive && (
            <span>{bibleVersion ? `Bible (${bibleVersion})` : 'Bible'}</span>
          )}
        </button>

        <button
          type="button"
          onClick={onSelectStudy}
          title="Study"
          aria-label="Study"
          aria-current={isStudyActive ? 'page' : undefined}
          className={cn(
            'min-h-9 py-1 rounded-full inline-flex items-center justify-center gap-1.5 text-xs font-bold transition-all duration-200 overflow-hidden whitespace-nowrap shrink-0',
            isStudyActive
              ? 'px-3.5 bg-secondary text-secondary-foreground'
              : 'w-9 bg-surface-low text-muted-foreground hover:text-foreground'
          )}
        >
          <BookA className="w-4 h-4 shrink-0" />
          {isStudyActive && <span>Study</span>}
        </button>
      </div>

      {showSplit && onToggleSplit && (
        <button
          type="button"
          onClick={onToggleSplit}
          className={cn(
            'ml-auto w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-colors',
            splitActive
              ? 'bg-primary text-primary-foreground'
              : 'bg-surface-low text-muted-foreground hover:text-foreground'
          )}
          title={splitActive ? 'Close split view' : 'Open split view'}
          aria-label="Toggle split view"
        >
          <SplitHorizontalIcon className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
