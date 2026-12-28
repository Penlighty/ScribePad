import React, { useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Package,
  Trash2,
  X,
} from 'lucide-react';
import {
  DICTIONARIES,
  type DictionaryId,
  type DownloadedDictMeta,
  formatDictSize,
} from '@/services/dictionary';
import {
  type DownloadedStudyMeta,
  formatPackSize,
  STUDY_PACKS,
  type StudyPackId,
} from '@/services/study-data';
import {
  type DownloadedTopicsMeta,
  NAVES_EXPECTED_BYTES,
} from '@/services/topical';
import {
  ADAMS_ESTIMATED_OFFLINE_BYTES,
  type AdamsOfflineMeta,
  downloadAdamsChartOffline,
  removeAdamsChartOffline,
} from '@/services/adams-chart';
import {
  COMMENTARIES,
  type CommentaryId,
  type DownloadedCommentaryMeta,
  formatCommentarySize,
} from '@/services/commentaries';

interface StudyLibrarySheetProps {
  downloadedMeta: Partial<Record<DictionaryId, DownloadedDictMeta>>;
  studyMeta: Partial<Record<StudyPackId, DownloadedStudyMeta>>;
  topicsMeta: DownloadedTopicsMeta | null;
  commentaryMeta: Partial<Record<CommentaryId, DownloadedCommentaryMeta>>;
  adamsMeta: AdamsOfflineMeta | null;
  busyDictId: DictionaryId | null;
  downloadPct: number;
  busyStudyId: StudyPackId | null;
  studyDlPct: number;
  busyTopics: boolean;
  topicsPct: number;
  busyCommentaryId: CommentaryId | null;
  commentaryPct: number;
  dlMessage: string;
  onDownloadDict: (id: DictionaryId) => void;
  onRemoveDict: (id: DictionaryId) => void;
  onDownloadStudyPack: (id: StudyPackId) => Promise<void>;
  onRemoveStudyPack: (id: StudyPackId) => void;
  onDownloadTopics: () => Promise<void>;
  onRemoveTopics: () => void;
  onDownloadCommentary: (id: CommentaryId) => Promise<void>;
  onRemoveCommentary: (id: CommentaryId) => void;
  onDownloadBundle: () => Promise<void>;
  onAdamsMetaChange: (meta: AdamsOfflineMeta | null) => void;
  onClose: () => void;
}

export function StudyLibrarySheet({
  downloadedMeta,
  studyMeta,
  topicsMeta,
  commentaryMeta,
  adamsMeta,
  busyDictId,
  downloadPct,
  busyStudyId,
  studyDlPct,
  busyTopics,
  topicsPct,
  busyCommentaryId,
  commentaryPct,
  dlMessage,
  onDownloadDict,
  onRemoveDict,
  onDownloadStudyPack,
  onRemoveStudyPack,
  onDownloadTopics,
  onRemoveTopics,
  onDownloadCommentary,
  onRemoveCommentary,
  onDownloadBundle,
  onAdamsMetaChange,
  onClose,
}: StudyLibrarySheetProps) {
  const [bundleBusy, setBundleBusy] = useState(false);
  const [adamsBusy, setAdamsBusy] = useState(false);
  const [adamsPct, setAdamsPct] = useState(0);
  const [adamsLabel, setAdamsLabel] = useState('');

  const missingPacksCount =
    STUDY_PACKS.filter((p) => !studyMeta[p.id]).length + (topicsMeta ? 0 : 1);
  const missingBundleBytes =
    STUDY_PACKS.reduce((sum, p) => sum + (studyMeta[p.id] ? 0 : p.expectedBytes), 0) +
    (topicsMeta ? 0 : NAVES_EXPECTED_BYTES);

  const handleBundleClick = async () => {
    setBundleBusy(true);
    try {
      await onDownloadBundle();
    } finally {
      setBundleBusy(false);
    }
  };

  const handleDownloadAdams = async () => {
    setAdamsBusy(true);
    setAdamsPct(0);
    setAdamsLabel('0/42');
    try {
      const m = await downloadAdamsChartOffline((pct, label) => {
        setAdamsPct(pct);
        setAdamsLabel(label);
      });
      onAdamsMetaChange(m);
    } finally {
      setAdamsBusy(false);
    }
  };

  const handleRemoveAdams = async () => {
    await removeAdamsChartOffline();
    onAdamsMetaChange(null);
  };

  return (
    <section
      aria-label="Offline Study Library"
      className="rounded-2xl bg-card border border-border/60 divide-y divide-border/50 overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-extrabold tracking-tight">Study Library</h2>
          <p className="text-[11px] text-muted-foreground">
            Saved to Documents/ScribePad so app updates keep them
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-7 h-7 rounded-full hover:bg-surface-low flex items-center justify-center"
          aria-label="Close Study Library"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Complete Study Pack Bundle CTA */}
      <div className="px-4 py-3.5 bg-surface-low/45 space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl btn-honey flex items-center justify-center shrink-0 mt-0.5">
              <Package className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold">Complete Study Pack</p>
              <p className="text-[11px] text-muted-foreground leading-snug">
                {missingPacksCount === 0
                  ? 'All Related Verses, Atlas, People, Timeline, Chapter Context & Topics ready offline.'
                  : `Download Related Verses, Atlas, People, Timeline, Chapter Links & Topics (~${formatPackSize(missingBundleBytes)})`}
              </p>
            </div>
          </div>

          {missingPacksCount === 0 ? (
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold shrink-0">
              <Check className="w-3 h-3" />
              All Ready
            </span>
          ) : (
            <button
              type="button"
              disabled={bundleBusy || busyStudyId !== null || busyTopics}
              onClick={() => void handleBundleClick()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full btn-honey text-[11px] font-bold shrink-0 disabled:opacity-55"
            >
              {bundleBusy ? (
                <>
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Downloading…</span>
                </>
              ) : (
                <>
                  <Download className="w-3 h-3" />
                  <span>Get Pack</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Section: Study Context & Topics */}
      <div className="px-4 py-2 bg-surface-low/50">
        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          Context, Related Verses &amp; Topics
        </p>
      </div>
      {STUDY_PACKS.map((p) => {
        const meta = studyMeta[p.id];
        const isBusy = busyStudyId === p.id;
        return (
          <div key={p.id} className="px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold leading-snug">{p.name}</p>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  {meta
                    ? `Downloaded · ${meta.itemCount.toLocaleString()} items · ${formatPackSize(meta.sizeBytes)}`
                    : `~${formatPackSize(p.expectedBytes)} · ${p.description}`}
                </p>
              </div>
              {isBusy ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground shrink-0 tabular-nums">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {studyDlPct}%
                </span>
              ) : meta ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                    <Check className="w-3 h-3" />
                    Ready
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveStudyPack(p.id)}
                    className="w-7 h-7 rounded-full bg-surface-low hover:bg-destructive/15 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                    title={`Delete ${p.shortLabel}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busyStudyId !== null || bundleBusy}
                  onClick={() => void onDownloadStudyPack(p.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 disabled:opacity-50"
                >
                  <Download className="w-3 h-3" />
                  Get
                </button>
              )}
            </div>
            {isBusy && (
              <div className="w-full h-1.5 rounded-full bg-surface-low overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-150"
                  style={{ width: `${Math.max(4, studyDlPct)}%` }}
                />
              </div>
            )}
          </div>
        );
      })}

      {/* Nave's Topical Bible Pack */}
      <div className="px-4 py-3 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold leading-snug">Nave’s Topical Bible (5,300+ Topics)</p>
            <p className="text-[11px] text-muted-foreground leading-snug">
              {topicsMeta
                ? `Downloaded · ${topicsMeta.topicCount.toLocaleString()} topics · ${formatPackSize(topicsMeta.sizeBytes)}`
                : `~${formatPackSize(NAVES_EXPECTED_BYTES)} · Browse verses by theme & doctrine`}
            </p>
          </div>
          {busyTopics ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground shrink-0 tabular-nums">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {topicsPct}%
            </span>
          ) : topicsMeta ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                <Check className="w-3 h-3" />
                Ready
              </span>
              <button
                type="button"
                onClick={onRemoveTopics}
                className="w-7 h-7 rounded-full bg-surface-low hover:bg-destructive/15 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                title="Delete Nave's Topical Bible"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={bundleBusy || busyTopics}
              onClick={() => void onDownloadTopics()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 disabled:opacity-50"
            >
              <Download className="w-3 h-3" />
              Get
            </button>
          )}
        </div>
        {busyTopics && (
          <div className="w-full h-1.5 rounded-full bg-surface-low overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-150"
              style={{ width: `${Math.max(4, topicsPct)}%` }}
            />
          </div>
        )}
      </div>

      {/* Section: Lexicons & Bible Dictionary */}
      <div className="px-4 py-2 bg-surface-low/50">
        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          Lexicons &amp; Bible Dictionary
        </p>
      </div>
      {DICTIONARIES.map((d) => {
        const meta = downloadedMeta[d.id];
        const isBusy = busyDictId === d.id;
        return (
          <div key={d.id} className="px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold leading-snug">{d.name}</p>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  {meta
                    ? `Downloaded · ${meta.entryCount.toLocaleString()} entries · ${formatDictSize(meta.sizeBytes)}`
                    : `~${formatDictSize(d.expectedBytes)} · ${d.supportsLiveLookup ? 'Works online · download for offline' : 'Download required'}`}
                </p>
              </div>
              {isBusy ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground shrink-0 tabular-nums">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {downloadPct}%
                </span>
              ) : meta ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                    <Check className="w-3 h-3" />
                    Ready
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveDict(d.id)}
                    className="w-7 h-7 rounded-full bg-surface-low hover:bg-destructive/15 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                    title={`Delete ${d.shortLabel}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busyDictId !== null}
                  onClick={() => onDownloadDict(d.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 disabled:opacity-50"
                >
                  <Download className="w-3 h-3" />
                  Get
                </button>
              )}
            </div>
            {isBusy && (
              <div className="w-full h-1.5 rounded-full bg-surface-low overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-150"
                  style={{ width: `${Math.max(4, downloadPct)}%` }}
                />
              </div>
            )}
          </div>
        );
      })}

      {/* Section: Bible Commentaries */}
      <div className="px-4 py-2 bg-surface-low/50">
        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          Bible Commentaries
        </p>
      </div>
      {COMMENTARIES.map((c) => {
        const meta = commentaryMeta[c.id];
        const isBusy = busyCommentaryId === c.id;
        return (
          <div key={c.id} className="px-4 py-3 space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-bold leading-snug">{c.name}</p>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  {meta
                    ? `Downloaded · ${meta.chapterCount.toLocaleString()} chapters · ${formatCommentarySize(meta.sizeBytes)}`
                    : `~${formatCommentarySize(c.expectedBytes)} · ${c.coverageLabel} · Works live online`}
                </p>
              </div>
              {isBusy ? (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground shrink-0 tabular-nums">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  {commentaryPct}%
                </span>
              ) : meta ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                    <Check className="w-3 h-3" />
                    Ready
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveCommentary(c.id)}
                    className="w-7 h-7 rounded-full bg-surface-low hover:bg-destructive/15 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                    title={`Delete ${c.shortLabel}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busyCommentaryId !== null}
                  onClick={() => void onDownloadCommentary(c.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 disabled:opacity-50"
                >
                  <Download className="w-3 h-3" />
                  Get
                </button>
              )}
            </div>
            {isBusy && (
              <div className="w-full h-1.5 rounded-full bg-surface-low overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-150"
                  style={{ width: `${Math.max(4, commentaryPct)}%` }}
                />
              </div>
            )}
          </div>
        );
      })}

      {/* Section: Visual Charts HD */}
      <div className="px-4 py-2 bg-surface-low/50">
        <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          Visual Charts (Offline HD)
        </p>
      </div>
      <div className="px-4 py-3 space-y-2">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold leading-snug">Bible History Chart (Adams, 1871)</p>
            <p className="text-[11px] text-muted-foreground leading-snug">
              {adamsMeta
                ? `Downloaded · 40 HD quadrants · ${formatPackSize(adamsMeta.sizeBytes)}`
                : `~${formatPackSize(ADAMS_ESTIMATED_OFFLINE_BYTES)} · 2×2 HD panels (live deep zoom online)`}
            </p>
          </div>
          {adamsBusy ? (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground shrink-0 tabular-nums">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {adamsLabel || `${adamsPct}%`}
            </span>
          ) : adamsMeta ? (
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold">
                <Check className="w-3 h-3" />
                Ready
              </span>
              <button
                type="button"
                onClick={() => void handleRemoveAdams()}
                className="w-7 h-7 rounded-full bg-surface-low hover:bg-destructive/15 text-muted-foreground hover:text-destructive flex items-center justify-center transition-colors"
                title="Delete offline Bible History Chart"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={adamsBusy}
              onClick={() => void handleDownloadAdams()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-surface-low hover:bg-surface-mid text-[11px] font-bold shrink-0 disabled:opacity-50"
            >
              <Download className="w-3 h-3" />
              Get
            </button>
          )}
        </div>
        {adamsBusy && (
          <div className="w-full h-1.5 rounded-full bg-surface-low overflow-hidden">
            <div
              className="h-full bg-primary transition-all duration-150"
              style={{ width: `${Math.max(4, adamsPct)}%` }}
            />
          </div>
        )}
      </div>

      {dlMessage && (
        <p className="px-4 py-2.5 text-[11px] font-medium text-muted-foreground bg-surface-low/30">
          {dlMessage}
        </p>
      )}
    </section>
  );
}
