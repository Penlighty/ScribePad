/**
 * Dual-Engine Speech-to-Text Service for ScribePad
 *
 * 1. Default ("native"):
 *    - On Android APK: uses built-in Android SpeechRecognizer (0 MB APK bloat)
 *    - On Web: uses Web Speech API (SpeechRecognition / webkitSpeechRecognition)
 *
 * 2. Offline ("offline" — Moonshine Tiny int8, ~32 MB optional download):
 *    - On Android APK: downloads verified quantized ONNX weights directly into
 *      Documents/ScribePad/voice-model/ so they persist across app updates.
 *    - On Web: caches the same verified weights inside CacheStorage.
 *    - Lazily loads the lightweight Transformers.js WebAssembly runtime only
 *      when offline dictation is actually triggered (keeps base APK at ~5 MB).
 */

import {
  VOICE_WHISPER_REPO,
  ensureAiRuntimeDownloaded,
  getAiPackStatus,
  loadTransformersRuntime,
} from './ai-runtime';

export type VoiceEngine = 'native' | 'offline';
export type SpeechState = 'idle' | 'listening' | 'processing' | 'loading';

export interface VoiceModelFile {
  path: string;
  url: string;
  size: number;
}

export interface VoiceModelStatus {
  downloaded: boolean;
  downloading: boolean;
  totalBytes: number;
  expectedBytes: number;
  locationLabel: string;
  modelName: string;
}

export interface VoiceDownloadProgress {
  file: string;
  progress: number; // 0 - 100
  downloadedBytes: number;
  totalBytes: number;
}

const HF_MODEL_ID = 'onnx-community/moonshine-tiny-ONNX';
const HF_BASE_URL = `https://huggingface.co/${HF_MODEL_ID}/resolve/main`;
const WEB_CACHE_NAME = 'scribepad-moonshine-tiny-v1';
const WEB_META_KEY = 'scribepad_voice_model_meta_v1';

// Exact verified sizes from Hugging Face API for onnx-community/moonshine-tiny-ONNX (int8 quantized)
export const MOONSHINE_MODEL_FILES: VoiceModelFile[] = [
  { path: 'config.json', url: `${HF_BASE_URL}/config.json`, size: 921 },
  { path: 'generation_config.json', url: `${HF_BASE_URL}/generation_config.json`, size: 147 },
  { path: 'preprocessor_config.json', url: `${HF_BASE_URL}/preprocessor_config.json`, size: 128 },
  { path: 'special_tokens_map.json', url: `${HF_BASE_URL}/special_tokens_map.json`, size: 3 },
  { path: 'tokenizer_config.json', url: `${HF_BASE_URL}/tokenizer_config.json`, size: 135735 },
  { path: 'tokenizer.json', url: `${HF_BASE_URL}/tokenizer.json`, size: 3761754 },
  { path: 'onnx/encoder_model_int8.onnx', url: `${HF_BASE_URL}/onnx/encoder_model_int8.onnx`, size: 7919835 },
  { path: 'onnx/decoder_model_merged_int8.onnx', url: `${HF_BASE_URL}/onnx/decoder_model_merged_int8.onnx`, size: 20189512 },
];

export const MOONSHINE_EXPECTED_BYTES = MOONSHINE_MODEL_FILES.reduce((sum, f) => sum + f.size, 0);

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

export function formatModelSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(1)} MB`;
}

export async function getVoiceModelStatus(): Promise<VoiceModelStatus> {
  const bridge = getNativeBridge();
  if (bridge?.getVoiceModelStatus) {
    try {
      const res = await bridge.getVoiceModelStatus();
      return {
        downloaded: Boolean(res?.downloaded),
        downloading: Boolean(res?.downloading),
        totalBytes: Number(res?.totalBytes || 0),
        expectedBytes: MOONSHINE_EXPECTED_BYTES,
        locationLabel: 'Documents/ScribePad/voice-model',
        modelName: 'Moonshine Tiny (int8)',
      };
    } catch {
      // fall through
    }
  }

  // Web CacheStorage status
  try {
    const raw = localStorage.getItem(WEB_META_KEY);
    if (raw) {
      const meta = JSON.parse(raw);
      if (meta?.downloaded && typeof caches !== 'undefined') {
        const cache = await caches.open(WEB_CACHE_NAME);
        const match = await cache.match(`${HF_BASE_URL}/onnx/encoder_model_int8.onnx`);
        if (match) {
          return {
            downloaded: true,
            downloading: false,
            totalBytes: Number(meta.totalBytes || MOONSHINE_EXPECTED_BYTES),
            expectedBytes: MOONSHINE_EXPECTED_BYTES,
            locationLabel: 'Offline browser cache',
            modelName: 'Moonshine Tiny (int8)',
          };
        }
      }
    }
  } catch {
    // ignore
  }

  return {
    downloaded: false,
    downloading: false,
    totalBytes: 0,
    expectedBytes: MOONSHINE_EXPECTED_BYTES,
    locationLabel: bridge ? 'Documents/ScribePad/voice-model' : 'Offline browser cache',
    modelName: 'Moonshine Tiny (int8)',
  };
}

let activeAbortController: AbortController | null = null;

export async function downloadVoiceModel(
  onProgress?: (p: VoiceDownloadProgress) => void
): Promise<VoiceModelStatus> {
  await ensureAiRuntimeDownloaded(
    onProgress
      ? (p) =>
          onProgress({
            file: `runtime/${p.file}`,
            progress: Math.min(35, Math.round(p.progress * 0.35)),
            downloadedBytes: p.downloadedBytes,
            totalBytes: p.totalBytes + MOONSHINE_EXPECTED_BYTES,
          })
      : undefined
  );

  const bridge = getNativeBridge();
  if (bridge?.downloadVoiceModel) {
    let listener: any = null;
    try {
      if (onProgress && bridge.addListener) {
        listener = await bridge.addListener('voiceModelProgress', (data: any) => {
          onProgress({
            file: String(data?.file || ''),
            progress: Number(data?.progress || 0),
            downloadedBytes: Number(data?.downloadedBytes || 0),
            totalBytes: Number(data?.totalBytes || MOONSHINE_EXPECTED_BYTES),
          });
        });
      }
      const res = await bridge.downloadVoiceModel({ files: MOONSHINE_MODEL_FILES });
      return {
        downloaded: Boolean(res?.downloaded),
        downloading: false,
        totalBytes: Number(res?.totalBytes || MOONSHINE_EXPECTED_BYTES),
        expectedBytes: MOONSHINE_EXPECTED_BYTES,
        locationLabel: 'Documents/ScribePad/voice-model',
        modelName: 'Moonshine Tiny (int8)',
      };
    } finally {
      try {
        await listener?.remove?.();
      } catch {
        // ignore
      }
    }
  }

  // Web streaming download into CacheStorage
  if (typeof caches === 'undefined') {
    throw new Error('Offline caching is not supported in this browser.');
  }

  activeAbortController?.abort();
  activeAbortController = new AbortController();
  const signal = activeAbortController.signal;
  const cache = await caches.open(WEB_CACHE_NAME);

  let totalRead = 0;
  for (const file of MOONSHINE_MODEL_FILES) {
    const res = await fetch(file.url, { signal });
    if (!res.ok) {
      throw new Error(`Failed to download ${file.path} (HTTP ${res.status})`);
    }
    const reader = res.body?.getReader();
    if (!reader) {
      const blob = await res.blob();
      totalRead += blob.size;
      await cache.put(
        file.url,
        new Response(blob, { headers: res.headers })
      );
      onProgress?.({
        file: file.path,
        progress: Math.min(99, Math.round((totalRead * 100) / MOONSHINE_EXPECTED_BYTES)),
        downloadedBytes: totalRead,
        totalBytes: MOONSHINE_EXPECTED_BYTES,
      });
      continue;
    }

    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        totalRead += value.byteLength;
        onProgress?.({
          file: file.path,
          progress: Math.min(99, Math.round((totalRead * 100) / MOONSHINE_EXPECTED_BYTES)),
          downloadedBytes: totalRead,
          totalBytes: MOONSHINE_EXPECTED_BYTES,
        });
      }
    }
    const blob = new Blob(chunks as BlobPart[], {
      type: res.headers.get('content-type') || 'application/octet-stream',
    });
    await cache.put(file.url, new Response(blob, { headers: res.headers }));
  }

  localStorage.setItem(
    WEB_META_KEY,
    JSON.stringify({ downloaded: true, totalBytes: totalRead, downloadedAt: new Date().toISOString() })
  );
  onProgress?.({
    file: 'complete',
    progress: 100,
    downloadedBytes: totalRead,
    totalBytes: totalRead,
  });

  return {
    downloaded: true,
    downloading: false,
    totalBytes: totalRead,
    expectedBytes: MOONSHINE_EXPECTED_BYTES,
    locationLabel: 'Offline browser cache',
    modelName: 'Moonshine Tiny (int8)',
  };
}

export async function cancelVoiceModelDownload(): Promise<void> {
  const bridge = getNativeBridge();
  if (bridge?.cancelVoiceModelDownload) {
    try {
      await bridge.cancelVoiceModelDownload();
    } catch {
      // ignore
    }
  }
  activeAbortController?.abort();
  activeAbortController = null;
}

export async function deleteVoiceModel(): Promise<void> {
  const bridge = getNativeBridge();
  if (bridge?.deleteVoiceModel) {
    await bridge.deleteVoiceModel();
    return;
  }
  try {
    if (typeof caches !== 'undefined') {
      await caches.delete(WEB_CACHE_NAME);
    }
    localStorage.removeItem(WEB_META_KEY);
  } catch {
    // ignore
  }
}

// -----------------------------------------------------------------------------
// Offline Moonshine Tiny Inference (lazy WASM load, cached for offline use)
// -----------------------------------------------------------------------------

let cachedMoonshinePipeline: any | null = null;
let moonshineLoadPromise: Promise<any> | null = null;
let cachedWhisperPipeline: any | null = null;
let whisperLoadPromise: Promise<any> | null = null;

async function loadMoonshinePipeline(): Promise<any> {
  if (cachedMoonshinePipeline) return cachedMoonshinePipeline;
  if (moonshineLoadPromise) return moonshineLoadPromise;

  moonshineLoadPromise = (async () => {
    const { pipeline } = await loadTransformersRuntime();

    const transcriber = await pipeline(
      'automatic-speech-recognition',
      HF_MODEL_ID,
      {
        dtype: {
          encoder_model: 'int8',
          decoder_model_merged: 'int8',
        },
        device: 'wasm',
      }
    );
    cachedMoonshinePipeline = transcriber;
    return transcriber;
  })();

  try {
    return await moonshineLoadPromise;
  } catch (err) {
    moonshineLoadPromise = null;
    throw err;
  }
}

async function loadWhisperPipeline(): Promise<any> {
  if (cachedWhisperPipeline) return cachedWhisperPipeline;
  if (whisperLoadPromise) return whisperLoadPromise;

  whisperLoadPromise = (async () => {
    const { pipeline } = await loadTransformersRuntime();
    const transcriber = await pipeline(
      'automatic-speech-recognition',
      VOICE_WHISPER_REPO,
      {
        dtype: {
          encoder_model: 'int8',
          decoder_model_merged: 'int8',
        },
        device: 'wasm',
      }
    );
    cachedWhisperPipeline = transcriber;
    return transcriber;
  })();

  try {
    return await whisperLoadPromise;
  } catch (err) {
    whisperLoadPromise = null;
    throw err;
  }
}

function resampleTo16kHz(buffer: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === 16000) return buffer;
  const ratio = sourceRate / 16000;
  const targetLen = Math.max(1, Math.round(buffer.length / ratio));
  const out = new Float32Array(targetLen);
  for (let i = 0; i < targetLen; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const a = buffer[idx] ?? 0;
    const b = buffer[Math.min(buffer.length - 1, idx + 1)] ?? a;
    out[i] = a + (b - a) * frac;
  }
  return out;
}

export interface SpeechSessionOptions {
  engine: VoiceEngine;
  preferredOfflineModel?: 'moonshine-tiny' | 'whisper-base';
  onPartial?: (text: string) => void;
  onFinal: (text: string) => void;
  onStateChange?: (state: SpeechState) => void;
  onError?: (message: string) => void;
}

export interface ActiveSpeechSession {
  stop: () => Promise<void>;
}

/**
 * Starts a voice typing session using the selected engine:
 * - 'native': Android SpeechRecognizer (APK) or Web Speech API (browser)
 * - 'offline': Whisper Base (.en) or Moonshine Tiny ONNX (falls back to native preferOffline if needed)
 */
export async function startVoiceTypingSession(
  opts: SpeechSessionOptions
): Promise<ActiveSpeechSession> {
  const bridge = getNativeBridge();

  // If offline engine requested, verify Whisper Base or Moonshine Tiny exists
  if (opts.engine === 'offline') {
    const [moonshineSt, whisperSt] = await Promise.all([
      getVoiceModelStatus(),
      getAiPackStatus('voice-whisper').catch(() => ({ downloaded: false })),
    ]);

    const useWhisper =
      whisperSt.downloaded &&
      (opts.preferredOfflineModel === 'whisper-base' ||
        !opts.preferredOfflineModel ||
        !moonshineSt.downloaded);
    const useMoonshine = !useWhisper && moonshineSt.downloaded;

    if (!useWhisper && !useMoonshine) {
      opts.onError?.('Offline voice model not downloaded yet. Using default voice typing.');
    } else {
      try {
        opts.onStateChange?.('loading');
        const transcriber = useWhisper
          ? await loadWhisperPipeline()
          : await loadMoonshinePipeline();

        if (!navigator?.mediaDevices?.getUserMedia) {
          throw new Error('Microphone recording is not available on this device.');
        }

        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        const audioCtx = new AudioCtx();
        const source = audioCtx.createMediaStreamSource(stream);
        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        const chunks: Float32Array[] = [];
        let stopped = false;

        processor.onaudioprocess = (ev) => {
          if (stopped) return;
          const input = ev.inputBuffer.getChannelData(0);
          chunks.push(new Float32Array(input));
        };

        source.connect(processor);
        processor.connect(audioCtx.destination);
        opts.onStateChange?.('listening');

        return {
          stop: async () => {
            if (stopped) return;
            stopped = true;
            opts.onStateChange?.('processing');
            try {
              processor.disconnect();
              source.disconnect();
              stream.getTracks().forEach((t) => t.stop());
              const sampleRate = audioCtx.sampleRate || 48000;
              await audioCtx.close().catch(() => {});

              const totalLen = chunks.reduce((n, c) => n + c.length, 0);
              if (totalLen > 1600) {
                const merged = new Float32Array(totalLen);
                let offset = 0;
                for (const c of chunks) {
                  merged.set(c, offset);
                  offset += c.length;
                }
                const pcm16k = resampleTo16kHz(merged, sampleRate);
                const result = useWhisper
                  ? await transcriber(pcm16k, { chunk_length_s: 30, stride_length_s: 5 })
                  : await transcriber(pcm16k);
                const text = String(result?.text || '').trim();
                if (text) {
                  opts.onFinal(text);
                } else {
                  opts.onError?.('No speech detected. Try speaking again.');
                }
              } else {
                opts.onError?.('Recording too short. Hold/speak a bit longer.');
              }
            } catch (err: any) {
              opts.onError?.(err?.message || 'Offline transcription failed.');
            } finally {
              opts.onStateChange?.('idle');
            }
          },
        };
      } catch (err: any) {
        // Gracefully fall back to native Android offline-preferred speech recognizer if available
        if (bridge?.startSpeechRecognition) {
          opts.onError?.('Using device offline speech engine.');
          return startNativeAndroidSpeech(bridge, opts, true);
        }
        opts.onError?.(err?.message || 'Could not start offline voice typing. Using native mode.');
      }
    }
  }

  // Default: Native Android SpeechRecognizer on APK
  if (bridge?.startSpeechRecognition) {
    return startNativeAndroidSpeech(bridge, opts, false);
  }

  // Default: Web Speech API on browsers
  const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SpeechRec) {
    opts.onStateChange?.('idle');
    opts.onError?.('Voice typing is not supported in this browser.');
    return { stop: async () => {} };
  }

  const recognition = new SpeechRec();
  recognition.lang = navigator.language || 'en-US';
  recognition.continuous = true;
  recognition.interimResults = true;

  let userStopped = false;
  let lastInterim = '';
  let deliveredFinalForStop = false;
  let restartTimer: number | null = null;
  recognition.onstart = () => {
    if (!userStopped) opts.onStateChange?.('listening');
  };
  recognition.onresult = (event: any) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const item = event.results[i];
      const text = item?.[0]?.transcript || '';
      if (item.isFinal) {
        if (text.trim()) {
          deliveredFinalForStop = true;
          lastInterim = '';
          opts.onFinal(text.trim());
        }
      } else {
        interim += text;
      }
    }
    lastInterim = interim.trim();
    opts.onPartial?.(lastInterim);
  };
  recognition.onerror = (event: any) => {
    if (event?.error === 'aborted' || event?.error === 'no-speech') return;
    if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed') {
      userStopped = true;
      opts.onError?.('Microphone permission denied.');
      return;
    }
    // Soft errors during continuous recording will auto-restart in onend
    if (!userStopped && event?.error === 'network') {
      userStopped = true;
      opts.onError?.('Network unavailable. Switch to Offline Voice Model in Settings.');
    }
  };
  recognition.onend = () => {
    if (!deliveredFinalForStop && lastInterim) {
      opts.onFinal(lastInterim);
      lastInterim = '';
    }
    if (!userStopped) {
      deliveredFinalForStop = false;
      opts.onPartial?.('');
      opts.onStateChange?.('listening');
      restartTimer = window.setTimeout(() => {
        if (userStopped) return;
        try {
          recognition.start();
        } catch {
          // ignore if already restarting
        }
      }, 150);
      return;
    }
    opts.onPartial?.('');
    opts.onStateChange?.('idle');
  };

  try {
    recognition.start();
  } catch {
    opts.onError?.('Could not start voice typing.');
    opts.onStateChange?.('idle');
  }

  return {
    stop: async () => {
      userStopped = true;
      deliveredFinalForStop = false;
      if (restartTimer !== null) {
        window.clearTimeout(restartTimer);
        restartTimer = null;
      }
      try {
        recognition.stop();
      } catch {
        if (lastInterim) {
          opts.onFinal(lastInterim);
          lastInterim = '';
        }
        opts.onPartial?.('');
        opts.onStateChange?.('idle');
      }
    },
  };
}

async function startNativeAndroidSpeech(
  bridge: any,
  opts: SpeechSessionOptions,
  preferOffline: boolean
): Promise<ActiveSpeechSession> {
  const listeners: any[] = [];
  let cleanedUp = false;
  let lastPartial = '';
  let gotFinal = false;
  let stopTimer: number | null = null;

  const flushPartialIfNeeded = () => {
    if (!gotFinal && lastPartial.trim()) {
      const fallback = lastPartial.trim();
      gotFinal = true;
      lastPartial = '';
      opts.onFinal(fallback);
    }
  };

  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    if (stopTimer !== null) {
      window.clearTimeout(stopTimer);
      stopTimer = null;
    }
    for (const l of listeners) {
      try {
        await l?.remove?.();
      } catch {
        // ignore
      }
    }
    listeners.length = 0;
  };

  if (bridge.addListener) {
    listeners.push(
      await bridge.addListener('speechPartial', (d: any) => {
        const p = String(d?.text || '');
        lastPartial = p;
        opts.onPartial?.(p);
      })
    );
    listeners.push(
      await bridge.addListener('speechResult', (d: any) => {
        const txt = String(d?.text || '').trim();
        if (txt) {
          gotFinal = true;
          lastPartial = '';
          opts.onFinal(txt);
        }
        opts.onPartial?.('');
      })
    );
    listeners.push(
      await bridge.addListener('speechState', (d: any) => {
        const st = d?.state as SpeechState;
        if (st) opts.onStateChange?.(st);
        if (st === 'idle') {
          flushPartialIfNeeded();
          opts.onPartial?.('');
          void cleanup();
        }
      })
    );
    listeners.push(
      await bridge.addListener('speechError', (d: any) => {
        // Flush any already-spoken partial text before showing error
        flushPartialIfNeeded();
        const code = Number(d?.code ?? -1);
        // Ignore silent timeout codes if we already captured text
        if (!gotFinal || (code !== 6 && code !== 7)) {
          const msg = String(d?.message || 'Speech recognition error.');
          opts.onError?.(msg);
        }
      })
    );
  }

  try {
    await bridge.startSpeechRecognition({ preferOffline });
  } catch (err: any) {
    await cleanup();
    opts.onStateChange?.('idle');
    opts.onError?.(err?.message || 'Could not start speech recognition.');
  }

  return {
    stop: async () => {
      try {
        const res = await bridge.stopSpeechRecognition?.();
        if (res?.wasListening) {
          // Give Android SpeechRecognizer up to 1.5s to deliver final onResults
          if (stopTimer !== null) window.clearTimeout(stopTimer);
          stopTimer = window.setTimeout(() => {
            flushPartialIfNeeded();
            opts.onPartial?.('');
            opts.onStateChange?.('idle');
            void cleanup();
          }, 1500);
          return;
        }
      } catch {
        // fall through to immediate cleanup
      }
      flushPartialIfNeeded();
      await cleanup();
      opts.onPartial?.('');
      opts.onStateChange?.('idle');
    },
  };
}
