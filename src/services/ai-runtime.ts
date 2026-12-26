/**
 * Shared Offline AI Runtime & Model Pack Vault for ScribePad
 *
 * Keeps the base APK at ~5 MB while allowing users to download compact
 * quantized ONNX models + the WASM inference runtime externally into:
 * - Android APK: Documents/ScribePad/ai-packs/<packId>/ (via ScribePadNative)
 * - Web / PWA: CacheStorage ('scribepad-ai-packs-v1')
 */

export type AiPackId =
  | 'ai-runtime'
  | 'search-semantic'
  | 'voice-edit'
  | 'voice-model'
  | 'voice-whisper';

export interface AiPackFileSpec {
  path: string;
  url: string;
  size: number;
  repoId?: string;
}

export interface AiPackDefinition {
  id: Exclude<AiPackId, 'ai-runtime' | 'voice-model'>;
  name: string;
  shortDesc: string;
  hfRepo: string;
  files: AiPackFileSpec[];
  requiredFiles: string[];
  expectedBytes: number;
}

export interface AiPackStatus {
  packId: AiPackId;
  downloaded: boolean;
  downloading: boolean;
  totalBytes: number;
  expectedBytes: number;
  runtimeDownloaded: boolean;
  locationLabel: string;
}

export interface AiPackProgress {
  packId: AiPackId;
  file: string;
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
}

const TRANSFORMERS_VERSION = '4.3.2';
const CDN_DIST_BASE = `https://cdn.jsdelivr.net/npm/@huggingface/transformers@${TRANSFORMERS_VERSION}/dist`;
const ORT_WEB_BASE =
  'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.0-dev.20260914-8d85527a0/dist';
const WEB_CACHE_NAME = 'scribepad-ai-packs-v1';
const WEB_META_PREFIX = 'scribepad_ai_pack_meta_v1_';

export const SEARCH_INDEX_URL =
  'https://raw.githubusercontent.com/Penlighty/ScribePad/main/releases/models/bible-semantic-index-v1.bin';

export const SEARCH_MODEL_REPO = 'Snowflake/snowflake-arctic-embed-xs';
export const VOICE_EDIT_MODEL_REPO = 'vikasghodke/quietchip-grammar-coedit-small-onnx';
export const VOICE_WHISPER_REPO = 'onnx-community/whisper-base.en';
const VOICE_ASR_REPO = 'onnx-community/moonshine-tiny-ONNX';

export const AI_RUNTIME_FILES: AiPackFileSpec[] = [
  {
    path: 'transformers.min.js',
    url: `${CDN_DIST_BASE}/transformers.min.js`,
    size: 587917,
  },
  {
    path: 'ort-wasm-simd-threaded.asyncify.mjs',
    url: `${ORT_WEB_BASE}/ort-wasm-simd-threaded.asyncify.mjs`,
    size: 53057,
  },
  {
    path: 'ort-wasm-simd-threaded.asyncify.wasm',
    url: `${ORT_WEB_BASE}/ort-wasm-simd-threaded.asyncify.wasm`,
    size: 26861777,
  },
];

export const AI_RUNTIME_EXPECTED_BYTES = AI_RUNTIME_FILES.reduce((s, f) => s + f.size, 0);

const SEARCH_HF_BASE = `https://huggingface.co/${SEARCH_MODEL_REPO}/resolve/main`;
const VOICE_EDIT_HF_BASE = `https://huggingface.co/${VOICE_EDIT_MODEL_REPO}/resolve/main`;
const VOICE_WHISPER_HF_BASE = `https://huggingface.co/${VOICE_WHISPER_REPO}/resolve/main`;

export const AI_PACKS: Record<'search-semantic' | 'voice-edit' | 'voice-whisper', AiPackDefinition> = {
  'search-semantic': {
    id: 'search-semantic',
    name: 'Smart Cross-Translation Search',
    shortDesc: 'Snowflake Arctic Embed XS + 66-book semantic index',
    hfRepo: SEARCH_MODEL_REPO,
    files: [
      { path: 'config.json', url: `${SEARCH_HF_BASE}/config.json`, size: 737, repoId: SEARCH_MODEL_REPO },
      {
        path: 'config_sentence_transformers.json',
        url: `${SEARCH_HF_BASE}/config_sentence_transformers.json`,
        size: 252,
        repoId: SEARCH_MODEL_REPO,
      },
      {
        path: 'special_tokens_map.json',
        url: `${SEARCH_HF_BASE}/special_tokens_map.json`,
        size: 695,
        repoId: SEARCH_MODEL_REPO,
      },
      { path: 'tokenizer.json', url: `${SEARCH_HF_BASE}/tokenizer.json`, size: 711649, repoId: SEARCH_MODEL_REPO },
      {
        path: 'tokenizer_config.json',
        url: `${SEARCH_HF_BASE}/tokenizer_config.json`,
        size: 1433,
        repoId: SEARCH_MODEL_REPO,
      },
      { path: 'vocab.txt', url: `${SEARCH_HF_BASE}/vocab.txt`, size: 231508, repoId: SEARCH_MODEL_REPO },
      {
        path: 'onnx/model_int8.onnx',
        url: `${SEARCH_HF_BASE}/onnx/model_int8.onnx`,
        size: 22972992,
        repoId: SEARCH_MODEL_REPO,
      },
      {
        path: 'bible-semantic-index-v1.bin',
        url: SEARCH_INDEX_URL,
        size: 6189314,
      },
    ],
    requiredFiles: ['onnx/model_int8.onnx', 'tokenizer.json', 'bible-semantic-index-v1.bin'],
    expectedBytes: 737 + 252 + 695 + 711649 + 1433 + 231508 + 22972992 + 6189314,
  },
  'voice-edit': {
    id: 'voice-edit',
    name: 'Voice Draft Polish AI',
    shortDesc: 'CoEdIT Small (q8) for punctuation, grammar & clarity',
    hfRepo: VOICE_EDIT_MODEL_REPO,
    files: [
      { path: 'config.json', url: `${VOICE_EDIT_HF_BASE}/config.json`, size: 1506, repoId: VOICE_EDIT_MODEL_REPO },
      {
        path: 'generation_config.json',
        url: `${VOICE_EDIT_HF_BASE}/generation_config.json`,
        size: 112,
        repoId: VOICE_EDIT_MODEL_REPO,
      },
      {
        path: 'special_tokens_map.json',
        url: `${VOICE_EDIT_HF_BASE}/special_tokens_map.json`,
        size: 2543,
        repoId: VOICE_EDIT_MODEL_REPO,
      },
      { path: 'tokenizer.json', url: `${VOICE_EDIT_HF_BASE}/tokenizer.json`, size: 2422234, repoId: VOICE_EDIT_MODEL_REPO },
      {
        path: 'tokenizer_config.json',
        url: `${VOICE_EDIT_HF_BASE}/tokenizer_config.json`,
        size: 20833,
        repoId: VOICE_EDIT_MODEL_REPO,
      },
      {
        path: 'onnx/encoder_model_quantized.onnx',
        url: `${VOICE_EDIT_HF_BASE}/onnx/encoder_model_quantized.onnx`,
        size: 35612462,
        repoId: VOICE_EDIT_MODEL_REPO,
      },
      {
        path: 'onnx/decoder_model_merged_quantized.onnx',
        url: `${VOICE_EDIT_HF_BASE}/onnx/decoder_model_merged_quantized.onnx`,
        size: 59041810,
        repoId: VOICE_EDIT_MODEL_REPO,
      },
    ],
    requiredFiles: [
      'onnx/encoder_model_quantized.onnx',
      'onnx/decoder_model_merged_quantized.onnx',
      'tokenizer.json',
    ],
    expectedBytes: 1506 + 112 + 2543 + 2422234 + 20833 + 35612462 + 59041810,
  },
  'voice-whisper': {
    id: 'voice-whisper',
    name: 'Whisper Base (.en · Better Accents)',
    shortDesc: 'Higher-accuracy offline English & Scripture voice recognition',
    hfRepo: VOICE_WHISPER_REPO,
    files: [
      { path: 'added_tokens.json', url: `${VOICE_WHISPER_HF_BASE}/added_tokens.json`, size: 34604, repoId: VOICE_WHISPER_REPO },
      { path: 'config.json', url: `${VOICE_WHISPER_HF_BASE}/config.json`, size: 2197, repoId: VOICE_WHISPER_REPO },
      { path: 'generation_config.json', url: `${VOICE_WHISPER_HF_BASE}/generation_config.json`, size: 1556, repoId: VOICE_WHISPER_REPO },
      { path: 'normalizer.json', url: `${VOICE_WHISPER_HF_BASE}/normalizer.json`, size: 52666, repoId: VOICE_WHISPER_REPO },
      { path: 'preprocessor_config.json', url: `${VOICE_WHISPER_HF_BASE}/preprocessor_config.json`, size: 339, repoId: VOICE_WHISPER_REPO },
      { path: 'special_tokens_map.json', url: `${VOICE_WHISPER_HF_BASE}/special_tokens_map.json`, size: 2173, repoId: VOICE_WHISPER_REPO },
      { path: 'tokenizer.json', url: `${VOICE_WHISPER_HF_BASE}/tokenizer.json`, size: 2405679, repoId: VOICE_WHISPER_REPO },
      { path: 'tokenizer_config.json', url: `${VOICE_WHISPER_HF_BASE}/tokenizer_config.json`, size: 282662, repoId: VOICE_WHISPER_REPO },
      { path: 'vocab.json', url: `${VOICE_WHISPER_HF_BASE}/vocab.json`, size: 999186, repoId: VOICE_WHISPER_REPO },
      { path: 'onnx/encoder_model_int8.onnx', url: `${VOICE_WHISPER_HF_BASE}/onnx/encoder_model_int8.onnx`, size: 23201297, repoId: VOICE_WHISPER_REPO },
      { path: 'onnx/decoder_model_merged_int8.onnx', url: `${VOICE_WHISPER_HF_BASE}/onnx/decoder_model_merged_int8.onnx`, size: 53692803, repoId: VOICE_WHISPER_REPO },
    ],
    requiredFiles: [
      'onnx/encoder_model_int8.onnx',
      'onnx/decoder_model_merged_int8.onnx',
      'tokenizer.json',
    ],
    expectedBytes: 34604 + 2197 + 1556 + 52666 + 339 + 2173 + 2405679 + 282662 + 999186 + 23201297 + 53692803,
  },
};

function getNativeBridge(): any | null {
  try {
    const cap = (window as any)?.Capacitor;
    if (cap?.isNativePlatform?.() && cap?.Plugins?.ScribePadNative) {
      return cap.Plugins.ScribePadNative;
    }
  } catch {
    // web fallback
  }
  return null;
}

function toWebViewSrc(absPath: string): string {
  try {
    const cap = (window as any)?.Capacitor;
    if (typeof cap?.convertFileSrc === 'function') {
      return cap.convertFileSrc(absPath);
    }
  } catch {
    // ignore
  }
  return absPath;
}

export function formatAiBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

async function isRuntimeDownloaded(): Promise<boolean> {
  const bridge = getNativeBridge();
  if (bridge?.getAiPackStatus) {
    try {
      const res = await bridge.getAiPackStatus({
        packId: 'ai-runtime',
        requiredFiles: AI_RUNTIME_FILES.map((f) => f.path),
      });
      if (res?.downloaded) return true;
    } catch {
      // fall through
    }
  }

  try {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(WEB_CACHE_NAME);
      const hits = await Promise.all(AI_RUNTIME_FILES.map((f) => cache.match(f.url)));
      if (hits.every(Boolean)) return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export async function getAiPackStatus(packId: 'search-semantic' | 'voice-edit' | 'voice-whisper'): Promise<AiPackStatus> {
  const def = AI_PACKS[packId];
  const runtimeDownloaded = await isRuntimeDownloaded();
  const bridge = getNativeBridge();

  if (bridge?.getAiPackStatus) {
    try {
      const res = await bridge.getAiPackStatus({
        packId,
        requiredFiles: def.requiredFiles,
      });
      return {
        packId,
        downloaded: Boolean(res?.downloaded),
        downloading: Boolean(res?.downloading),
        totalBytes: Number(res?.totalBytes || 0),
        expectedBytes: def.expectedBytes + (runtimeDownloaded ? 0 : AI_RUNTIME_EXPECTED_BYTES),
        runtimeDownloaded,
        locationLabel: `Documents/ScribePad/ai-packs/${packId}`,
      };
    } catch {
      // fall through
    }
  }

  try {
    const raw = localStorage.getItem(`${WEB_META_PREFIX}${packId}`);
    if (raw && typeof caches !== 'undefined') {
      const meta = JSON.parse(raw);
      if (meta?.downloaded) {
        const cache = await caches.open(WEB_CACHE_NAME);
        const firstReq = def.files.find((f) => f.path === def.requiredFiles[0])?.url;
        if (firstReq && (await cache.match(firstReq))) {
          return {
            packId,
            downloaded: true,
            downloading: false,
            totalBytes: Number(meta.totalBytes || def.expectedBytes),
            expectedBytes: def.expectedBytes + (runtimeDownloaded ? 0 : AI_RUNTIME_EXPECTED_BYTES),
            runtimeDownloaded,
            locationLabel: 'Offline browser cache',
          };
        }
      }
    }
  } catch {
    // ignore
  }

  return {
    packId,
    downloaded: false,
    downloading: false,
    totalBytes: 0,
    expectedBytes: def.expectedBytes + (runtimeDownloaded ? 0 : AI_RUNTIME_EXPECTED_BYTES),
    runtimeDownloaded,
    locationLabel: bridge ? `Documents/ScribePad/ai-packs/${packId}` : 'Offline browser cache',
  };
}

const activeWebControllers = new Map<string, AbortController>();

async function streamFilesToWebCache(
  packId: string,
  files: AiPackFileSpec[],
  offsetBytes: number,
  grandTotalBytes: number,
  signal: AbortSignal,
  onProgress?: (p: AiPackProgress) => void,
  emitPackId: AiPackId = packId as AiPackId
): Promise<number> {
  if (typeof caches === 'undefined') {
    throw new Error('Offline CacheStorage is unavailable in this browser.');
  }
  const cache = await caches.open(WEB_CACHE_NAME);
  let readInStep = 0;

  for (const file of files) {
    if (signal.aborted) throw new Error('Download cancelled.');
    const existing = await cache.match(file.url);
    if (existing) {
      readInStep += file.size;
      onProgress?.({
        packId: emitPackId,
        file: file.path,
        progress: Math.min(99, Math.round(((offsetBytes + readInStep) * 100) / Math.max(1, grandTotalBytes))),
        downloadedBytes: offsetBytes + readInStep,
        totalBytes: grandTotalBytes,
      });
      continue;
    }

    const res = await fetch(file.url, { signal });
    if (!res.ok) {
      throw new Error(`Failed to fetch ${file.path} (HTTP ${res.status})`);
    }

    const reader = res.body?.getReader();
    if (!reader) {
      const blob = await res.blob();
      readInStep += blob.size;
      await cache.put(file.url, new Response(blob, { headers: res.headers }));
      onProgress?.({
        packId: emitPackId,
        file: file.path,
        progress: Math.min(99, Math.round(((offsetBytes + readInStep) * 100) / Math.max(1, grandTotalBytes))),
        downloadedBytes: offsetBytes + readInStep,
        totalBytes: grandTotalBytes,
      });
      continue;
    }

    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        readInStep += value.byteLength;
        onProgress?.({
          packId: emitPackId,
          file: file.path,
          progress: Math.min(99, Math.round(((offsetBytes + readInStep) * 100) / Math.max(1, grandTotalBytes))),
          downloadedBytes: offsetBytes + readInStep,
          totalBytes: grandTotalBytes,
        });
      }
    }

    const contentType =
      file.path.endsWith('.js') || file.path.endsWith('.mjs')
        ? 'application/javascript'
        : file.path.endsWith('.wasm')
          ? 'application/wasm'
          : res.headers.get('content-type') || 'application/octet-stream';

    const blob = new Blob(chunks as BlobPart[], { type: contentType });
    await cache.put(
      file.url,
      new Response(blob, {
        status: 200,
        headers: { 'Content-Type': contentType },
      })
    );
  }

  localStorage.setItem(
    `${WEB_META_PREFIX}${packId}`,
    JSON.stringify({ downloaded: true, totalBytes: readInStep, downloadedAt: new Date().toISOString() })
  );
  return readInStep;
}

export async function ensureAiRuntimeDownloaded(
  onProgress?: (p: AiPackProgress) => void,
  parentPackId: AiPackId = 'ai-runtime',
  grandTotalBytes?: number
): Promise<boolean> {
  const ready = await isRuntimeDownloaded();
  if (ready) return false;

  const bridge = getNativeBridge();
  const totalBytes = grandTotalBytes || AI_RUNTIME_EXPECTED_BYTES;

  if (bridge?.downloadAiPack) {
    let listener: any = null;
    try {
      if (onProgress && bridge.addListener) {
        listener = await bridge.addListener('aiPackProgress', (data: any) => {
          if (data?.packId !== 'ai-runtime') return;
          const bytes = Number(data?.downloadedBytes || 0);
          onProgress({
            packId: parentPackId,
            file: String(data?.file || ''),
            progress: Math.min(99, Math.round((bytes * 100) / Math.max(1, totalBytes))),
            downloadedBytes: bytes,
            totalBytes,
          });
        });
      }
      await bridge.downloadAiPack({
        packId: 'ai-runtime',
        files: AI_RUNTIME_FILES,
      });
      return true;
    } finally {
      await listener?.remove?.().catch(() => {});
    }
  }

  const ctrl = new AbortController();
  activeWebControllers.set('ai-runtime', ctrl);
  try {
    await streamFilesToWebCache(
      'ai-runtime',
      AI_RUNTIME_FILES,
      0,
      totalBytes,
      ctrl.signal,
      onProgress,
      parentPackId
    );
    return true;
  } finally {
    activeWebControllers.delete('ai-runtime');
  }
}

export async function downloadAiPack(
  packId: 'search-semantic' | 'voice-edit' | 'voice-whisper',
  onProgress?: (p: AiPackProgress) => void
): Promise<AiPackStatus> {
  const def = AI_PACKS[packId];
  const needsRuntime = !(await isRuntimeDownloaded());
  const grandTotal = def.expectedBytes + (needsRuntime ? AI_RUNTIME_EXPECTED_BYTES : 0);
  const runtimeOffset = needsRuntime ? AI_RUNTIME_EXPECTED_BYTES : 0;

  if (needsRuntime) {
    await ensureAiRuntimeDownloaded(onProgress, packId, grandTotal);
  }

  const bridge = getNativeBridge();
  if (bridge?.downloadAiPack) {
    let listener: any = null;
    try {
      if (onProgress && bridge.addListener) {
        listener = await bridge.addListener('aiPackProgress', (data: any) => {
          if (data?.packId !== packId) return;
          const packRead = Number(data?.downloadedBytes || 0);
          const combinedRead = runtimeOffset + packRead;
          const pct = data?.file === 'complete'
            ? 100
            : Math.min(99, Math.round((combinedRead * 100) / Math.max(1, grandTotal)));
          onProgress({
            packId,
            file: String(data?.file || ''),
            progress: pct,
            downloadedBytes: combinedRead,
            totalBytes: grandTotal,
          });
        });
      }
      await bridge.downloadAiPack({
        packId,
        files: def.files,
      });
      return getAiPackStatus(packId);
    } finally {
      await listener?.remove?.().catch(() => {});
    }
  }

  activeWebControllers.get(packId)?.abort();
  const ctrl = new AbortController();
  activeWebControllers.set(packId, ctrl);
  try {
    await streamFilesToWebCache(packId, def.files, runtimeOffset, grandTotal, ctrl.signal, onProgress, packId);
    onProgress?.({
      packId,
      file: 'complete',
      progress: 100,
      downloadedBytes: grandTotal,
      totalBytes: grandTotal,
    });
    return getAiPackStatus(packId);
  } finally {
    activeWebControllers.delete(packId);
  }
}

export async function cancelAiPackDownload(packId: AiPackId): Promise<void> {
  const bridge = getNativeBridge();
  if (bridge?.cancelAiPackDownload) {
    await bridge.cancelAiPackDownload({ packId }).catch(() => {});
    await bridge.cancelAiPackDownload({ packId: 'ai-runtime' }).catch(() => {});
  }
  activeWebControllers.get(packId)?.abort();
  activeWebControllers.delete(packId);
  activeWebControllers.get('ai-runtime')?.abort();
  activeWebControllers.delete('ai-runtime');
}

export async function deleteAiPack(packId: 'search-semantic' | 'voice-edit' | 'voice-whisper'): Promise<void> {
  const def = AI_PACKS[packId];
  const bridge = getNativeBridge();
  if (bridge?.deleteAiPack) {
    await bridge.deleteAiPack({ packId }).catch(() => {});
  }
  try {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(WEB_CACHE_NAME);
      await Promise.all(def.files.map((f) => cache.delete(f.url)));
    }
    localStorage.removeItem(`${WEB_META_PREFIX}${packId}`);
  } catch {
    // ignore
  }
}

/**
 * Resolves a downloaded pack's file URL from Android Documents/ScribePad/ai-packs
 * or Web CacheStorage, falling back to `remoteUrl` when online.
 */
export async function fetchPackBinaryFile(
  packId: 'search-semantic' | 'voice-edit',
  relPath: string,
  remoteUrl: string
): Promise<ArrayBuffer> {
  const bridge = getNativeBridge();
  if (bridge?.listAiPackPaths) {
    try {
      const res = await bridge.listAiPackPaths({ packIds: [packId] });
      const dirPath = res?.paths?.[packId];
      if (dirPath) {
        const localSrc = toWebViewSrc(`${dirPath}/${relPath}`);
        const localRes = await fetch(localSrc);
        if (localRes.ok) {
          return await localRes.arrayBuffer();
        }
      }
    } catch {
      // fall through
    }
  }

  try {
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(WEB_CACHE_NAME);
      const cached = await cache.match(remoteUrl);
      if (cached) {
        return await cached.arrayBuffer();
      }
    }
  } catch {
    // ignore
  }

  const netRes = await fetch(remoteUrl);
  if (!netRes.ok) {
    throw new Error(`Unable to load ${relPath} (HTTP ${netRes.status})`);
  }
  return await netRes.arrayBuffer();
}

// -----------------------------------------------------------------------------
// Offline-Ready Transformers.js Loader (Android Capacitor + Web CacheStorage)
// -----------------------------------------------------------------------------

let cachedTransformersMod: any | null = null;
let transformersLoadPromise: Promise<any> | null = null;

function mapUrlToLocalPackPath(url: string, packPaths: Record<string, string>): string | null {
  const matchRepo = (repo: string, packKey: string) => {
    const dir = packPaths[packKey];
    if (!dir) return null;
    const prefix = `https://huggingface.co/${repo}/resolve/main/`;
    if (url.startsWith(prefix)) {
      const rel = decodeURIComponent(url.slice(prefix.length));
      return toWebViewSrc(`${dir}/${rel}`);
    }
    return null;
  };

  return (
    matchRepo(VOICE_ASR_REPO, 'voice-model') ||
    matchRepo(VOICE_WHISPER_REPO, 'voice-whisper') ||
    matchRepo(SEARCH_MODEL_REPO, 'search-semantic') ||
    matchRepo(VOICE_EDIT_MODEL_REPO, 'voice-edit')
  );
}

export async function loadTransformersRuntime(): Promise<any> {
  if (cachedTransformersMod) return cachedTransformersMod;
  if (transformersLoadPromise) return transformersLoadPromise;

  transformersLoadPromise = (async () => {
    const bridge = getNativeBridge();
    const runtimeVerified = await isRuntimeDownloaded();
    let packPaths: Record<string, string> = {};
    if (bridge?.listAiPackPaths) {
      try {
        const res = await bridge.listAiPackPaths({
          packIds: ['ai-runtime', 'voice-model', 'voice-whisper', 'search-semantic', 'voice-edit'],
        });
        packPaths = res?.paths || {};
      } catch {
        packPaths = {};
      }
    }

    // Also include voice-model path if stored via legacy getVoiceModelStatus
    if (!packPaths['voice-model'] && bridge?.getVoiceModelStatus) {
      try {
        const vRes = await bridge.getVoiceModelStatus();
        if (vRes?.downloaded && vRes?.path) {
          packPaths['voice-model'] = vRes.path;
        }
      } catch {
        // ignore
      }
    }

    // 1. Load standalone transformers.min.js (4.3.2) from verified offline vault, Web CacheStorage, or CDN
    let modUrl = AI_RUNTIME_FILES[0].url;
    let createdBlobUrl: string | null = null;
    if (runtimeVerified && packPaths['ai-runtime']) {
      modUrl = toWebViewSrc(`${packPaths['ai-runtime']}/transformers.min.js`);
    } else if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(WEB_CACHE_NAME);
        const hit = await cache.match(AI_RUNTIME_FILES[0].url);
        if (hit) {
          const blob = await hit.blob();
          createdBlobUrl = URL.createObjectURL(
            new Blob([blob], { type: 'application/javascript' })
          );
          modUrl = createdBlobUrl;
        }
      } catch {
        // fall back to CDN
      }
    }

    let transformers: any;
    try {
      transformers = await import(/* @vite-ignore */ modUrl);
    } catch {
      transformers = await import(/* @vite-ignore */ AI_RUNTIME_FILES[0].url);
    } finally {
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl);
    }

    const { env } = transformers;
    env.allowLocalModels = false;
    env.useBrowserCache = true;

    // Configure ONNX Runtime WebAssembly paths cleanly for offline Android + Web
    env.backends = env.backends || {};
    env.backends.onnx = env.backends.onnx || {};
    env.backends.onnx.wasm = env.backends.onnx.wasm || {};
    env.backends.onnx.wasm.proxy = false;
    if (typeof crossOriginIsolated === 'undefined' || !crossOriginIsolated) {
      env.backends.onnx.wasm.numThreads = 1;
    }

    if (runtimeVerified && packPaths['ai-runtime']) {
      env.backends.onnx.wasm.wasmPaths = `${toWebViewSrc(packPaths['ai-runtime']).replace(/\/+$/, '')}/`;
    } else if (typeof caches !== 'undefined') {
      try {
        const cache = await caches.open(WEB_CACHE_NAME);
        const mjsHit = await cache.match(AI_RUNTIME_FILES[1].url);
        const wasmHit = await cache.match(AI_RUNTIME_FILES[2].url);
        if (mjsHit && wasmHit) {
          const mjsUrl = URL.createObjectURL(
            new Blob([await mjsHit.blob()], { type: 'application/javascript' })
          );
          const wasmUrl = URL.createObjectURL(
            new Blob([await wasmHit.blob()], { type: 'application/wasm' })
          );
          env.backends.onnx.wasm.wasmPaths = { mjs: mjsUrl, wasm: wasmUrl };
        }
      } catch {
        // keep default CDN wasmPaths
      }
    }

    // Custom cache bridging HuggingFace model requests to Android Documents/ScribePad & Web CacheStorage
    env.useCustomCache = true;
    env.customCache = {
      async match(request: Request | string) {
        const url = typeof request === 'string' ? request : request.url;

        // 1. Refresh native pack paths dynamically in case a model was just downloaded
        if (bridge?.listAiPackPaths) {
          try {
            const latest = await bridge.listAiPackPaths({
              packIds: ['voice-model', 'voice-whisper', 'search-semantic', 'voice-edit'],
            });
            packPaths = { ...packPaths, ...(latest?.paths || {}) };
          } catch {
            // ignore
          }
        }

        const localUri = mapUrlToLocalPackPath(url, packPaths);
        if (localUri) {
          try {
            const localResp = await fetch(localUri);
            if (localResp.ok) return localResp;
          } catch {
            // fall through to browser CacheStorage / network
          }
        }

        if (typeof caches !== 'undefined') {
          try {
            const packCache = await caches.open(WEB_CACHE_NAME);
            const hit = await packCache.match(url);
            if (hit) return hit;

            // Backward compat with legacy Moonshine Tiny web cache
            const legacyVoiceCache = await caches.open('scribepad-moonshine-tiny-v1');
            const legacyHit = await legacyVoiceCache.match(url);
            if (legacyHit) return legacyHit;

            const tfCache = await caches.open('transformers-cache');
            const tfHit = await tfCache.match(url);
            if (tfHit) return tfHit;
          } catch {
            // ignore
          }
        }
        return undefined;
      },
      async put(request: Request | string, response: Response) {
        if (typeof caches === 'undefined') return;
        try {
          const packCache = await caches.open(WEB_CACHE_NAME);
          await packCache.put(request, response);
        } catch {
          // ignore quota errors
        }
      },
    };

    cachedTransformersMod = transformers;
    return transformers;
  })();

  try {
    return await transformersLoadPromise;
  } catch (err) {
    transformersLoadPromise = null;
    throw err;
  }
}
