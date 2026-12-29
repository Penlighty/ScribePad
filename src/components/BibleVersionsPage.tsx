import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Download,
  Loader2,
  Search,
  Trash2,
  WifiOff,
  X,
  Headphones,
} from 'lucide-react';
import { BIBLE_TRANSLATIONS } from '@/services/bible';
import { getBuiltinHumanNarrators } from '@/services/audio-bible';
import {
  OfflineVersionMeta,
  downloadTranslationForOffline,
  formatBytesMB,
  getDownloadedVersionsMeta,
  removeOfflineTranslation,
} from '@/services/offline-bible';
import { CircleBackButton } from '@/components/ui/BackButton';
import { cn } from '@/lib/utils';

interface BibleVersionsPageProps {
  activeVersion: string;
  onSelectVersion: (version: string) => void;
  onBack: () => void;
}

export function BibleVersionsPage({
  activeVersion,
  onSelectVersion,
  onBack,
}: BibleVersionsPageProps) {
  const [filterMode, setFilterMode] = useState<'all' | 'downloaded'>('all');
  const [query, setQuery] = useState('');
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [downloadedMap, setDownloadedMap] = useState<Record<string, OfflineVersionMeta>>(() =>
    getDownloadedVersionsMeta()
  );
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('');

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const downloadedCount = Object.keys(downloadedMap).length;

  const filteredVersions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return BIBLE_TRANSLATIONS.filter((t) => {
      const isDl = Boolean(downloadedMap[t.id.toUpperCase()]);
      if (filterMode === 'downloaded' && !isDl) return false;
      if (!q) return true;
      return (
        t.label.toLowerCase().includes(q) ||
        t.id.toLowerCase().includes(q) ||
        t.title.toLowerCase().includes(q)
      );
    });
  }, [query, filterMode, downloadedMap]);

  const handleDownload = async (id: string, label: string) => {
    if (!isOnline) {
      setStatusMsg('Connect to the internet to download translations.');
      return;
    }
    setDownloadingId(id);
    setStatusMsg(`Downloading ${label} for offline reading…`);
    try {
      const meta = await downloadTranslationForOffline(id);
      setDownloadedMap(getDownloadedVersionsMeta());
      setStatusMsg(`${label} downloaded (${formatBytesMB(meta.sizeBytes)}) and ready offline!`);
    } catch (err: any) {
      setStatusMsg(err?.message || `Could not download ${label}.`);
    } finally {
      setDownloadingId(null);
    }
  };

  const handleRemove = async (id: string, label: string) => {
    await removeOfflineTranslation(id);
    setDownloadedMap(getDownloadedVersionsMeta());
    setStatusMsg(`Removed offline copy of ${label}.`);
  };

  return (
    <div className="min-h-full bg-background flex flex-col">
      <header className="sticky top-0 z-20 bg-background/92 backdrop-blur-md border-b border-border/50">
        <div className="max-w-xl mx-auto px-4 h-14 flex items-center justify-between gap-2">
          <CircleBackButton onClick={onBack} ariaLabel="Back" />
          <h1 className="text-sm font-extrabold tracking-tight">Bible Versions</h1>
          <div className="min-w-[36px] flex justify-end">
            {!isOnline && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold">
                <WifiOff className="w-3 h-3" />
                Offline
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="w-full max-w-xl mx-auto px-5 py-5 pb-20 space-y-4 flex-1">
        {/* Offline Banner */}
        {!isOnline && (
          <div className="rounded-2xl bg-amber-500/12 border border-amber-500/30 px-4 py-3 text-xs text-foreground flex items-center gap-2.5">
            <WifiOff className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              You are offline. Only your <strong>downloaded</strong> versions are available right now.
            </span>
          </div>
        )}

        {/* Filter & Search Row */}
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center gap-1 bg-surface-low p-1 rounded-full shrink-0">
            <button
              onClick={() => setFilterMode('all')}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-bold transition-colors',
                filterMode === 'all'
                  ? 'bg-card shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              All ({BIBLE_TRANSLATIONS.length})
            </button>
            <button
              onClick={() => setFilterMode('downloaded')}
              className={cn(
                'px-3 py-1 rounded-full text-xs font-bold transition-colors',
                filterMode === 'downloaded'
                  ? 'bg-card shadow-sm text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Offline ({downloadedCount})
            </button>
          </div>

          <div className="flex-1 min-w-0 relative">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter…"
              className="w-full pl-8 pr-7 py-1.5 rounded-full bg-card border border-border/60 text-xs outline-none focus:ring-2 focus:ring-primary/50"
            />
            {query && (
              <button
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear filter"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {statusMsg && (
          <p className="text-xs font-medium text-muted-foreground px-1">{statusMsg}</p>
        )}

        {/* Versions List */}
        {filteredVersions.length === 0 ? (
          <div className="rounded-3xl bg-card border border-border/50 p-10 text-center space-y-1.5">
            <p className="text-sm font-bold">
              {filterMode === 'downloaded' ? 'No offline versions yet' : 'No matching versions'}
            </p>
            <p className="text-xs text-muted-foreground">
              {filterMode === 'downloaded'
                ? 'Switch to All and tap the download icon to read offline.'
                : 'Try another name or abbreviation.'}
            </p>
          </div>
        ) : (
          <div className="rounded-3xl bg-card border border-border/60 divide-y divide-border/45 overflow-hidden">
            {filteredVersions.map((t) => {
              const key = t.id.toUpperCase();
              const meta = downloadedMap[key];
              const isDownloaded = Boolean(meta);
              const isActive = activeVersion.toUpperCase() === key;
              const isBusy = downloadingId === t.id;
              const unavailableOffline = !isOnline && !isDownloaded;

              return (
                <div
                  key={t.id}
                  className={cn(
                    'px-4 py-3.5 flex items-center justify-between gap-3 transition-colors',
                    unavailableOffline ? 'opacity-50' : 'hover:bg-surface-low/60'
                  )}
                >
                  <button
                    type="button"
                    disabled={unavailableOffline}
                    onClick={() => {
                      if (unavailableOffline) return;
                      onSelectVersion(t.id);
                      onBack();
                    }}
                    className="flex-1 min-w-0 flex items-center gap-3 text-left disabled:cursor-not-allowed"
                  >
                    <span
                      className={cn(
                        'w-12 h-9 rounded-xl flex items-center justify-center text-[11px] font-extrabold shrink-0',
                        isActive
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-surface-low text-foreground'
                      )}
                    >
                      {t.label}
                    </span>

                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate flex items-center gap-1.5">
                        <span className="truncate">{t.title}</span>
                        {isActive && <Check className="w-3.5 h-3.5 text-amber-600 dark:text-primary shrink-0" />}
                      </p>
                      <p className="text-[11px] text-muted-foreground flex items-center flex-wrap gap-1.5 mt-0.5">
                        {isDownloaded ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                            Downloaded · {formatBytesMB(meta.sizeBytes)}
                          </span>
                        ) : unavailableOffline ? (
                          <span>Unavailable offline</span>
                        ) : (
                          <span>Online only</span>
                        )}
                        {getBuiltinHumanNarrators(t.id).length > 0 && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500/12 text-amber-700 dark:text-amber-300 font-medium text-[10px]">
                            <Headphones className="w-2.5 h-2.5" />
                            Audio ({getBuiltinHumanNarrators(t.id).length}{' '}
                            {getBuiltinHumanNarrators(t.id).length === 1 ? 'voice' : 'voices'})
                          </span>
                        )}
                      </p>
                    </div>
                  </button>

                  <div className="shrink-0">
                    {isBusy ? (
                      <div className="w-9 h-9 rounded-full bg-surface-low flex items-center justify-center">
                        <Loader2 className="w-4 h-4 animate-spin text-primary" />
                      </div>
                    ) : isDownloaded ? (
                      <button
                        type="button"
                        onClick={() => handleRemove(t.id, t.label)}
                        className="w-9 h-9 rounded-full bg-emerald-500/12 hover:bg-destructive/12 text-emerald-700 dark:text-emerald-300 hover:text-destructive flex items-center justify-center transition-colors"
                        title={`Remove offline copy of ${t.label}`}
                        aria-label={`Remove offline copy of ${t.label}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!isOnline || Boolean(downloadingId)}
                        onClick={() => handleDownload(t.id, t.label)}
                        className="w-9 h-9 rounded-full bg-surface-low hover:bg-primary/25 disabled:opacity-40 text-foreground flex items-center justify-center transition-colors"
                        title={`Download ${t.label} for offline`}
                        aria-label={`Download ${t.label} for offline`}
                      >
                        <Download className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
