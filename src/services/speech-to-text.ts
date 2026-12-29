/**
 * Tri-Engine Speech-to-Text Service for ScribePad
 *
 * 1. "gemini" (Google Gemini Transcribe Live 1 — SMART streaming mode):
 *    - Connects directly to Google's bidirectional WebSocket (`gemini-transcribe-live-1`)
 *      with user's free Google AI Studio API key stored locally on-device.
 *    - Accent-resilient across Nigerian/West African & global accents, streams live
 *      interim hypotheses + self-correcting cumulative transcripts (`customVocabulary` biasing).
 *
 * 2. "native" (Android SpeechRecognizer / Web Speech API — 0 MB APK bloat):
 *    - Supports explicit speech accent/locale selection (e.g., en-NG) & N-best re-ranking.
 *
 * 3. "offline" (Whisper Base / Moonshine Tiny int8 — 100% on-device ONNX):
 *    - Preprocessed 16kHz PCM + VAD pause chunking + Biblical lexicon repair.
 */

import {
  VOICE_WHISPER_REPO,
  ensureAiRuntimeDownloaded,
  getAiPackStatus,
  loadTransformersRuntime,
} from './ai-runtime';
import {
  getAndroidBiasingStrings,
  getGeminiCustomVocabulary,
  pickBestAsrCandidate,
  repairBiblicalVocabulary,
} from './bible-voice-lexicon';
import {
  connectGeminiLiveTranscribe,
  getGeminiApiKey,
  toGeminiLanguageCodes,
  type GeminiLiveStreamHandle,
} from './gemini-voice';

export type VoiceEngine = 'gemini' | 'native' | 'offline';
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

export function resampleTo16kHz(buffer: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === 16000) return buffer;
  const ratio = sourceRate / 16000;
  const targetLen = Math.max(1, Math.round(buffer.length / ratio));
  const out = new Float32Array(targetLen);

  // Box-average antialiasing window prevents 44.1k/48k high-frequency fricatives from aliasing
  if (ratio >= 1.5) {
    const halfWin = Math.max(1, Math.floor(ratio / 2));
    for (let i = 0; i < targetLen; i++) {
      const center = Math.round(i * ratio);
      const start = Math.max(0, center - halfWin);
      const end = Math.min(buffer.length - 1, center + halfWin);
      let acc = 0;
      let cnt = 0;
      for (let j = start; j <= end; j++) {
        acc += buffer[j];
        cnt++;
      }
      out[i] = cnt > 0 ? acc / cnt : 0;
    }
    return out;
  }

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

/**
 * Conditions raw 16kHz mic PCM for Whisper Base / Moonshine Tiny:
 * 1. Removes DC offset & low-frequency room/handling rumble (< 85 Hz)
 * 2. Detects speech frames vs ambient noise floor
 * 3. Trims dead air and compresses > 900ms pauses to prevent Whisper silence hallucinations
 * 4. Normalizes active speech RMS toward ~0.11 with soft peak limiting
 */
export function preprocessPcmForAsr(pcm16k: Float32Array): {
  audio: Float32Array;
  hasSpeech: boolean;
} {
  if (!pcm16k || pcm16k.length < 1600) {
    return { audio: new Float32Array(0), hasSpeech: false };
  }

  // 1. DC offset removal + 1st-order ~85 Hz high-pass filter @ 16kHz (RC coeff ~0.967)
  let mean = 0;
  for (let i = 0; i < pcm16k.length; i++) mean += pcm16k[i];
  mean /= pcm16k.length;

  const filtered = new Float32Array(pcm16k.length);
  const alpha = 0.967;
  let prevX = pcm16k[0] - mean;
  let prevY = prevX;
  filtered[0] = prevY;
  for (let i = 1; i < pcm16k.length; i++) {
    const x = pcm16k[i] - mean;
    const y = alpha * (prevY + x - prevX);
    filtered[i] = y;
    prevX = x;
    prevY = y;
  }

  // 2. Frame-level RMS over 20ms windows (320 samples @ 16kHz)
  const frameSize = 320;
  const numFrames = Math.floor(filtered.length / frameSize);
  if (numFrames < 2) {
    return { audio: new Float32Array(0), hasSpeech: false };
  }

  const frameRms = new Float32Array(numFrames);
  let maxRms = 0;
  for (let f = 0; f < numFrames; f++) {
    const base = f * frameSize;
    let sumSq = 0;
    for (let k = 0; k < frameSize; k++) {
      const s = filtered[base + k];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / frameSize);
    frameRms[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  const sortedRms = Array.from(frameRms).sort((a, b) => a - b);
  const noiseFloor = sortedRms[Math.floor(numFrames * 0.15)] || 0;
  const activeThresh = Math.max(0.0045, noiseFloor * 2.4, maxRms * 0.08);

  const isActive = new Uint8Array(numFrames);
  let activeCount = 0;
  for (let f = 0; f < numFrames; f++) {
    if (frameRms[f] >= activeThresh) {
      isActive[f] = 1;
      activeCount++;
    }
  }

  // Require real speech energy above ambient mic hiss
  if (maxRms < 0.0085 || activeCount < 3) {
    return { audio: new Float32Array(0), hasSpeech: false };
  }

  // Dilate speech mask by ±8 frames (~160ms) to preserve initial/final consonants cleanly
  const padFrames = 8;
  const keep = new Uint8Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    if (isActive[f]) {
      const lo = Math.max(0, f - padFrames);
      const hi = Math.min(numFrames - 1, f + padFrames);
      for (let g = lo; g <= hi; g++) keep[g] = 1;
    }
  }

  // Keep leading active region..trailing active region while compressing > 700ms interior silence down to 280ms
  const keptSegments: Float32Array[] = [];
  const maxSilentFrames = 14; // 280ms
  let f = 0;
  let seenSpeech = false;
  while (f < numFrames) {
    if (keep[f]) {
      seenSpeech = true;
      const start = f;
      while (f < numFrames && keep[f]) f++;
      keptSegments.push(filtered.subarray(start * frameSize, f * frameSize));
    } else {
      const silStart = f;
      while (f < numFrames && !keep[f]) f++;
      const hasMoreSpeech = f < numFrames;
      if (seenSpeech && hasMoreSpeech) {
        const takeFrames = Math.min(f - silStart, maxSilentFrames);
        keptSegments.push(filtered.subarray(silStart * frameSize, (silStart + takeFrames) * frameSize));
      }
    }
  }

  const totalKept = keptSegments.reduce((s, seg) => s + seg.length, 0);
  if (totalKept < 1600) {
    return { audio: new Float32Array(0), hasSpeech: false };
  }

  const compacted = new Float32Array(totalKept);
  let writeIdx = 0;
  for (const seg of keptSegments) {
    compacted.set(seg, writeIdx);
    writeIdx += seg.length;
  }

  // 3. Measure RMS of active speech frames for gentle AGC normalization (target RMS = 0.11)
  let speechSumSq = 0;
  let speechSamples = 0;
  for (let i = 0; i < numFrames; i++) {
    if (isActive[i]) {
      speechSumSq += frameRms[i] * frameRms[i] * frameSize;
      speechSamples += frameSize;
    }
  }
  const activeRms = speechSamples > 0 ? Math.sqrt(speechSumSq / speechSamples) : maxRms;
  const gain = Math.min(12, Math.max(1.0, 0.11 / Math.max(0.005, activeRms)));

  // Soft-limiter gain curve prevents harsh clipping on loud plosives
  for (let i = 0; i < compacted.length; i++) {
    const v = compacted[i] * gain;
    if (v > 0.85) {
      compacted[i] = 0.85 + 0.07 * Math.tanh((v - 0.85) * 4);
    } else if (v < -0.85) {
      compacted[i] = -0.85 + 0.07 * Math.tanh((v + 0.85) * 4);
    } else {
      compacted[i] = v;
    }
  }

  // Guarantee minimum 1.05s duration so Moonshine's max_new_tokens = floor(sec)*6 never evaluates to 0
  if (compacted.length < 16800) {
    const padded = new Float32Array(16800);
    padded.set(compacted, 0);
    return { audio: padded, hasSpeech: true };
  }

  return { audio: compacted, hasSpeech: true };
}

function isLikelyWhisperHallucination(text: string): boolean {
  const clean = text.trim();
  if (!clean) return true;
  if (/^\[(?:blank_audio|silence|music|applause|noise)\]$/i.test(clean)) return true;
  if (/^(?:thank you(?:\s+for\s+(?:watching|listening))?\.?|you\.?|\.+|bye\.?|subtitles by .+)$/i.test(clean)) {
    return true;
  }
  return false;
}

async function runWhisperOnChunk(
  transcriber: any,
  pcm16k: Float32Array
): Promise<string> {
  const res = await transcriber(pcm16k, {
    chunk_length_s: 28,
    stride_length_s: 5,
    no_repeat_ngram_size: 3,
    repetition_penalty: 1.08,
  });
  return String(res?.text || '').trim();
}

export interface SpeechSessionOptions {
  engine: VoiceEngine;
  preferredOfflineModel?: 'moonshine-tiny' | 'whisper-base';
  /** Dynamic proper nouns / Bible book hints extracted from active note & open chapter */
  contextTerms?: string[];
  /** Optional BCP-47 speech locale override (e.g. 'en-NG', 'en-GB', 'en-US') */
  language?: string;
  onPartial?: (text: string) => void;
  onFinal: (text: string) => void;
  /** Called by progressive rewriting engines (Gemini Live SMART mode) with full session text */
  onReplace?: (cumulativeText: string) => void;
  onStateChange?: (state: SpeechState) => void;
  onError?: (message: string) => void;
}

export interface ActiveSpeechSession {
  stop: () => Promise<void>;
}

const ACTIVE_AUDIO_ANCHOR = new Set<any>();

async function startGeminiLiveVoiceSession(
  bridge: any,
  opts: SpeechSessionOptions,
  apiKey: string
): Promise<{ session: ActiveSpeechSession; permissionDenied?: boolean } | null> {
  if (bridge?.ensureMicrophonePermission) {
    try {
      const perm = await bridge.ensureMicrophonePermission();
      if (perm && perm.granted === false) {
        opts.onStateChange?.('idle');
        opts.onError?.('Microphone permission is required for voice typing.');
        return { session: { stop: async () => {} }, permissionDenied: true };
      }
    } catch (permErr: any) {
      opts.onStateChange?.('idle');
      opts.onError?.(permErr?.message || 'Microphone permission denied.');
      return { session: { stop: async () => {} }, permissionDenied: true };
    }
  }

  if (!navigator?.mediaDevices?.getUserMedia) {
    opts.onError?.('Microphone streaming unavailable here. Using device voice typing.');
    return null;
  }

  let stream: MediaStream | null = null;
  let audioCtx: AudioContext | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let processor: ScriptProcessorNode | null = null;
  let muteGain: GainNode | null = null;
  let liveHandle: GeminiLiveStreamHandle | null = null;
  let graphAnchor: any = null;
  let stopped = false;

  let committedAny = false;
  let lastCommitted = '';
  let lastInterim = '';
  let interimDirtySinceCommit = false;

  const flushRemainingInterim = () => {
    if (!interimDirtySinceCommit || !lastInterim) return;
    const merged = lastCommitted
      ? lastCommitted.toLowerCase().endsWith(lastInterim.toLowerCase())
        ? lastCommitted
        : `${lastCommitted} ${lastInterim}`
      : lastInterim;
    interimDirtySinceCommit = false;
    lastInterim = '';
    committedAny = true;
    lastCommitted = merged;
    if (opts.onReplace) {
      opts.onReplace(merged);
    } else {
      opts.onFinal(merged);
    }
  };

  const cleanupAudio = async () => {
    if (graphAnchor) {
      ACTIVE_AUDIO_ANCHOR.delete(graphAnchor);
      graphAnchor = null;
    }
    try {
      await bridge?.setKeepScreenOn?.({ enabled: false });
    } catch {
      // ignore
    }
    try {
      processor?.disconnect();
    } catch {
      // ignore
    }
    try {
      source?.disconnect();
    } catch {
      // ignore
    }
    try {
      muteGain?.disconnect();
    } catch {
      // ignore
    }
    try {
      stream?.getTracks().forEach((t) => t.stop());
    } catch {
      // ignore
    }
    try {
      if (audioCtx && audioCtx.state !== 'closed') {
        await audioCtx.close();
      }
    } catch {
      // ignore
    }
  };

  try {
    opts.onStateChange?.('loading');
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
    } catch (micErr: any) {
      const name = String(micErr?.name || '');
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        opts.onStateChange?.('idle');
        opts.onError?.('Microphone permission denied.');
        return { session: { stop: async () => {} }, permissionDenied: true };
      }
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    }

    await bridge?.setKeepScreenOn?.({ enabled: true }).catch(() => {});

    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    audioCtx = new AudioCtx();
    await audioCtx.resume().catch(() => {});
    const sampleRate = audioCtx.sampleRate || 48000;
    source = audioCtx.createMediaStreamSource(stream);
    processor = audioCtx.createScriptProcessor(4096, 1, 1);
    muteGain = audioCtx.createGain();
    muteGain.gain.value = 0;

    graphAnchor = { stream, audioCtx, source, processor, muteGain };
    ACTIVE_AUDIO_ANCHOR.add(graphAnchor);

    const preConnectQueue: Float32Array[] = [];

    processor.onaudioprocess = (ev) => {
      if (stopped) return;
      const input = ev.inputBuffer.getChannelData(0);
      const copy = new Float32Array(input);
      const pcm16k = resampleTo16kHz(copy, sampleRate);

      if (liveHandle) {
        // Stream continuously so Gemini Live's native Server VAD handles pauses without mid-sentence chops
        liveHandle.sendPcm16k(pcm16k);
      } else if (preConnectQueue.length < 48) {
        preConnectQueue.push(pcm16k);
      }
    };

    source.connect(processor);
    processor.connect(muteGain);
    muteGain.connect(audioCtx.destination);

    liveHandle = await connectGeminiLiveTranscribe({
      apiKey,
      customVocabulary: getGeminiCustomVocabulary(opts.contextTerms, 85),
      languageCodes: toGeminiLanguageCodes(opts.language),
      onReady: () => {
        if (!stopped) opts.onStateChange?.('listening');
      },
      onInterim: (text) => {
        if (stopped) return;
        const repaired = repairBiblicalVocabulary(text, opts.contextTerms).trim();
        lastInterim = repaired;
        if (repaired) interimDirtySinceCommit = true;
        opts.onPartial?.(repaired);
      },
      onCommitted: (cumulativeText) => {
        const cleaned = repairBiblicalVocabulary(cumulativeText, opts.contextTerms).trim();
        if (!cleaned) return;
        committedAny = true;
        lastCommitted = cleaned;
        lastInterim = '';
        interimDirtySinceCommit = false;
        opts.onPartial?.('');
        if (opts.onReplace) {
          opts.onReplace(cleaned);
        } else {
          opts.onFinal(cleaned);
        }
      },
      onError: (msg) => {
        if (!stopped) opts.onError?.(msg);
      },
      onClose: () => {
        if (!stopped) {
          stopped = true;
          flushRemainingInterim();
          void cleanupAudio();
          opts.onPartial?.('');
          opts.onStateChange?.('idle');
        }
      },
    });

    while (preConnectQueue.length > 0 && !stopped) {
      const buf = preConnectQueue.shift();
      if (buf) liveHandle.sendPcm16k(buf);
    }

    if (stopped) {
      liveHandle.abort();
      await cleanupAudio();
    }

    return {
      session: {
        stop: async () => {
          if (stopped) return;
          stopped = true;
          opts.onStateChange?.('processing');
          await cleanupAudio();
          try {
            await liveHandle?.flushAndClose();
          } catch {
            // ignore
          }
          flushRemainingInterim();
          if (!committedAny) {
            opts.onError?.('No speech detected. Speak clearly closer to the mic and try again.');
          }
          opts.onPartial?.('');
          opts.onStateChange?.('idle');
        },
      },
    };
  } catch (err: any) {
    await cleanupAudio();
    opts.onError?.(
      err?.message
        ? `${err.message} Using device speech instead.`
        : 'Gemini Live unavailable. Using device speech instead.'
    );
    return null;
  }
}

/**
 * Starts a voice typing session using the selected engine:
 * - 'native': Android SpeechRecognizer (APK) with accent locale + N-best + biasing or Web Speech API
 * - 'offline': Whisper Base (.en) or Moonshine Tiny ONNX with VAD preprocessing & Bible vocabulary repair
 * - 'gemini': Google Gemini Transcribe Live 1 (SMART mode + customVocabulary)
 */
export async function startVoiceTypingSession(
  opts: SpeechSessionOptions
): Promise<ActiveSpeechSession> {
  const bridge = getNativeBridge();

  if (opts.engine === 'gemini') {
    const apiKey = getGeminiApiKey();
    if (!apiKey || apiKey.length < 20) {
      opts.onError?.('Add your free Google AI Studio key in Settings to use Gemini Live. Using device speech.');
    } else {
      const geminiResult = await startGeminiLiveVoiceSession(bridge, opts, apiKey);
      if (geminiResult) {
        return geminiResult.session;
      }
    }
  }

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
      let offlineAnchor: any = null;
      try {
        if (bridge?.ensureMicrophonePermission) {
          const perm = await bridge.ensureMicrophonePermission();
          if (perm && perm.granted === false) {
            throw new Error('Microphone permission denied.');
          }
        }
        opts.onStateChange?.('loading');
        const transcriber = useWhisper
          ? await loadWhisperPipeline()
          : await loadMoonshinePipeline();

        if (!navigator?.mediaDevices?.getUserMedia) {
          throw new Error('Microphone recording is not available on this device.');
        }

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              channelCount: 1,
            },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        }

        await bridge?.setKeepScreenOn?.({ enabled: true }).catch(() => {});

        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        const audioCtx = new AudioCtx();
        await audioCtx.resume().catch(() => {});
        const sampleRate = audioCtx.sampleRate || 48000;
        const source = audioCtx.createMediaStreamSource(stream);
        const processor = audioCtx.createScriptProcessor(4096, 1, 1);
        const muteGain = audioCtx.createGain();
        muteGain.gain.value = 0;

        offlineAnchor = { stream, audioCtx, source, processor, muteGain };
        ACTIVE_AUDIO_ANCHOR.add(offlineAnchor);

        let chunkBuffers: Float32Array[] = [];
        let chunkSamples = 0;
        let speechSeenInChunk = false;
        let trailingSilenceMs = 0;
        let stopped = false;
        let committedAny = false;
        let decodeChain: Promise<void> = Promise.resolve();

        const enqueueDecode = (rawSlice: Float32Array, isFinalFlush: boolean) => {
          decodeChain = decodeChain.then(async () => {
            try {
              if (rawSlice.length < 1600) return;
              const resampled = resampleTo16kHz(rawSlice, sampleRate);
              const { audio: cleanedAudio, hasSpeech } = preprocessPcmForAsr(resampled);
              if (!hasSpeech || cleanedAudio.length < 1600) return;

              if (!isFinalFlush) {
                opts.onPartial?.('Transcribing segment…');
              }

              let rawText = '';
              if (useWhisper) {
                rawText = await runWhisperOnChunk(transcriber, cleanedAudio);
              } else {
                // Chunk <= 20s cleanly for Moonshine Tiny
                const maxSeg = 20 * 16000;
                const segParts: string[] = [];
                for (let off = 0; off < cleanedAudio.length; off += maxSeg) {
                  const seg = cleanedAudio.subarray(off, Math.min(cleanedAudio.length, off + maxSeg));
                  const padded = seg.length < 16800 ? (() => {
                    const p = new Float32Array(16800);
                    p.set(seg, 0);
                    return p;
                  })() : seg;
                  const r = await transcriber(padded, {
                    no_repeat_ngram_size: 3,
                    repetition_penalty: 1.08,
                  });
                  const t = String(r?.text || '').trim();
                  if (t) segParts.push(t);
                }
                rawText = segParts.join(' ');
              }

              if (isLikelyWhisperHallucination(rawText)) {
                if (!isFinalFlush) opts.onPartial?.('');
                return;
              }

              const repaired = repairBiblicalVocabulary(rawText.trim(), opts.contextTerms);
              if (repaired) {
                committedAny = true;
                opts.onFinal(repaired);
              }
              if (!isFinalFlush) opts.onPartial?.('');
            } catch {
              if (!isFinalFlush) opts.onPartial?.('');
            }
          });
        };

        const flushPendingSegment = (isFinalFlush: boolean) => {
          if (chunkSamples <= 0) return;
          const merged = new Float32Array(chunkSamples);
          let off = 0;
          for (const b of chunkBuffers) {
            merged.set(b, off);
            off += b.length;
          }
          chunkBuffers = [];
          chunkSamples = 0;
          speechSeenInChunk = false;
          trailingSilenceMs = 0;
          enqueueDecode(merged, isFinalFlush);
        };

        processor.onaudioprocess = (ev) => {
          if (stopped) return;
          const input = ev.inputBuffer.getChannelData(0);
          const copy = new Float32Array(input);
          chunkBuffers.push(copy);
          chunkSamples += copy.length;

          // Compute frame RMS to detect natural speaking pauses
          let sq = 0;
          for (let i = 0; i < copy.length; i++) sq += copy[i] * copy[i];
          const rms = Math.sqrt(sq / copy.length);
          const frameMs = (copy.length / sampleRate) * 1000;

          if (rms >= 0.012) {
            speechSeenInChunk = true;
            trailingSilenceMs = 0;
          } else if (speechSeenInChunk) {
            trailingSilenceMs += frameMs;
          }

          const chunkDurationMs = (chunkSamples / sampleRate) * 1000;
          // Auto-segment on >= 1.15s pause after >= 4.5s spoken audio, OR hard split at 22s
          if (
            (speechSeenInChunk && chunkDurationMs >= 4500 && trailingSilenceMs >= 1150) ||
            chunkDurationMs >= 22000
          ) {
            flushPendingSegment(false);
          }
        };

        source.connect(processor);
        processor.connect(muteGain);
        muteGain.connect(audioCtx.destination);
        opts.onStateChange?.('listening');

        return {
          stop: async () => {
            if (stopped) return;
            stopped = true;
            opts.onStateChange?.('processing');
            if (offlineAnchor) {
              ACTIVE_AUDIO_ANCHOR.delete(offlineAnchor);
              offlineAnchor = null;
            }
            try {
              await bridge?.setKeepScreenOn?.({ enabled: false }).catch(() => {});
              processor.disconnect();
              source.disconnect();
              muteGain.disconnect();
              stream.getTracks().forEach((t) => t.stop());
              await audioCtx.close().catch(() => {});

              flushPendingSegment(true);
              await decodeChain;

              if (!committedAny) {
                opts.onError?.('No speech detected. Speak clearly closer to the mic and try again.');
              }
            } catch (err: any) {
              opts.onError?.(err?.message || 'Offline transcription failed.');
            } finally {
              opts.onPartial?.('');
              opts.onStateChange?.('idle');
            }
          },
        };
      } catch (err: any) {
        if (offlineAnchor) {
          ACTIVE_AUDIO_ANCHOR.delete(offlineAnchor);
          offlineAnchor = null;
        }
        await bridge?.setKeepScreenOn?.({ enabled: false }).catch(() => {});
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
  const SpeechRec =
    (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!SpeechRec) {
    opts.onStateChange?.('idle');
    opts.onError?.('Voice typing is not supported in this browser.');
    return { stop: async () => {} };
  }

  const recognition = new SpeechRec();
  const resolvedLang =
    opts.language ||
    (navigator.language && navigator.language.toLowerCase().startsWith('en')
      ? navigator.language
      : 'en-US');
  recognition.lang = resolvedLang;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 5;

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
      if (item.isFinal) {
        const candidates: string[] = [];
        for (let a = 0; a < item.length; a++) {
          const alt = item[a]?.transcript;
          if (alt && String(alt).trim()) candidates.push(String(alt).trim());
        }
        const chosen = pickBestAsrCandidate(candidates, opts.contextTerms);
        const repaired = repairBiblicalVocabulary(chosen, opts.contextTerms).trim();
        if (repaired) {
          deliveredFinalForStop = true;
          lastInterim = '';
          opts.onFinal(repaired);
        }
      } else {
        const text = item?.[0]?.transcript || '';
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
      opts.onFinal(repairBiblicalVocabulary(lastInterim, opts.contextTerms));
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
          opts.onFinal(repairBiblicalVocabulary(lastInterim, opts.contextTerms));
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
  let committedCurrentUtterance = false;
  let gotFinal = false;
  let stopTimer: number | null = null;

  const commitFinal = (rawCandidates: string[]) => {
    const chosen = pickBestAsrCandidate(rawCandidates, opts.contextTerms);
    const repaired = repairBiblicalVocabulary(chosen, opts.contextTerms).trim();
    if (!repaired) return;
    committedCurrentUtterance = true;
    gotFinal = true;
    lastPartial = '';
    opts.onFinal(repaired);
  };

  const flushPartialIfNeeded = () => {
    if (committedCurrentUtterance) return;
    const fallback = lastPartial.trim();
    if (fallback) {
      commitFinal([fallback]);
    }
  };

  const cleanup = async () => {
    if (cleanedUp) return;
    cleanedUp = true;
    await bridge?.setKeepScreenOn?.({ enabled: false }).catch(() => {});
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
        if (p.trim()) {
          committedCurrentUtterance = false;
        }
        lastPartial = p;
        opts.onPartial?.(p);
      })
    );
    listeners.push(
      await bridge.addListener('speechResult', (d: any) => {
        const primary = String(d?.text || '').trim();
        const rawAlts: string[] = Array.isArray(d?.alternatives)
          ? d.alternatives.map((x: any) => String(x || '').trim()).filter(Boolean)
          : [];
        if (primary && !rawAlts.includes(primary)) {
          rawAlts.unshift(primary);
        }
        if (rawAlts.length > 0) {
          commitFinal(rawAlts);
        }
        opts.onPartial?.('');
      })
    );
    listeners.push(
      await bridge.addListener('speechState', (d: any) => {
        const st = d?.state as SpeechState;
        if (st === 'listening') {
          committedCurrentUtterance = false;
        }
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
    await bridge?.setKeepScreenOn?.({ enabled: true }).catch(() => {});
    await bridge.startSpeechRecognition({
      preferOffline,
      biasingStrings: getAndroidBiasingStrings(opts.contextTerms, 40),
      ...(opts.language ? { language: opts.language } : {}),
    });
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
