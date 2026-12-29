/**
 * Google Gemini Streaming Voice Transcription & Smart Editorial Service
 *
 * Brings Antigravity-grade, accent-resilient Google speech recognition & live
 * contextual self-correction directly into ScribePad with zero APK bloat:
 *
 * 1. Real-time streaming STT: `gemini-transcribe-live-1` over `v1beta` BidiGenerateContent
 *    WebSocket with `mode: "SMART"`, live `interimInputTranscription`, cumulative
 *    self-correcting `inputTranscription`, and Biblical `customVocabulary` biasing.
 * 2. Smart contextual Enhance: `gemini-helium` over `v1beta/interactions`
 *    (fallback `gemini-3.5-flash-lite`) using active note context & Scripture anchors.
 *
 * Stores the user's personal Google AI Studio API key strictly on-device in localStorage.
 */

const GEMINI_KEY_STORAGE = 'scribepad_gemini_api_key_v1';
const GEMINI_WS_ENDPOINT =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const GEMINI_INTERACTIONS_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/interactions';

// BCP-47 locales explicitly supported by Gemini Transcribe Live 1
// Regional English variants like en-NG/en-GH work best via automatic dialect detection (empty list)
const GEMINI_EXPLICIT_LOCALES = new Set([
  'en-US',
  'en-GB',
  'en-IN',
  'fr-FR',
  'es-ES',
  'es-US',
  'es-419',
  'pt-BR',
  'pt-PT',
  'de-DE',
  'ha-NG',
  'sw-KE',
]);

export function getGeminiApiKey(): string {
  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setGeminiApiKey(key: string): void {
  try {
    const clean = key.trim();
    if (clean) {
      localStorage.setItem(GEMINI_KEY_STORAGE, clean);
    } else {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
  } catch {
    // ignore storage errors
  }
}

export function hasGeminiApiKey(): boolean {
  return getGeminiApiKey().length >= 20;
}

export function toGeminiLanguageCodes(locale?: string): string[] {
  const clean = (locale || '').trim();
  if (!clean) return [];
  if (GEMINI_EXPLICIT_LOCALES.has(clean)) return [clean];
  return [];
}

function extractInteractionText(data: any): string {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) {
    return data.output_text.trim();
  }
  const steps = Array.isArray(data?.steps) ? data.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const st = steps[i];
    if (st?.type === 'model_output' && Array.isArray(st.content)) {
      const parts = st.content
        .filter((c: any) => c?.type === 'text' && typeof c?.text === 'string')
        .map((c: any) => c.text);
      const joined = parts.join('').trim();
      if (joined) return joined;
    }
  }
  // Defensive fallback if response wraps text differently
  if (typeof data?.candidates?.[0]?.content?.parts?.[0]?.text === 'string') {
    return data.candidates[0].content.parts[0].text.trim();
  }
  return '';
}

export async function verifyGeminiApiKey(apiKey: string): Promise<{
  ok: boolean;
  message: string;
}> {
  const clean = apiKey.trim();
  if (!clean) {
    return { ok: false, message: 'Enter an API key first.' };
  }
  try {
    const res = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': clean,
      },
      body: JSON.stringify({
        model: 'gemini-helium',
        store: false,
        input: 'Reply with OK.',
        generation_config: {
          thinking_level: 'minimal',
          max_output_tokens: 16,
        },
      }),
    });

    if (res.ok) {
      return {
        ok: true,
        message: 'Verified! Gemini Live Voice & AI Enhance are ready.',
      };
    }

    const errJson = await res.json().catch(() => ({}));
    const rawMsg =
      errJson?.error?.message ||
      errJson?.message ||
      `HTTP ${res.status}`;
    if (res.status === 400 || res.status === 401 || res.status === 403) {
      return {
        ok: false,
        message: `Key rejected (${res.status}): ${rawMsg}`,
      };
    }
    if (res.status === 429) {
      return {
        ok: true,
        message: 'Key accepted (rate limit currently busy — wait a moment before recording).',
      };
    }
    return { ok: false, message: `Verification failed: ${rawMsg}` };
  } catch (err: any) {
    return {
      ok: false,
      message: `Network check failed: ${err?.message || 'Check your internet connection.'}`,
    };
  }
}

export async function enhanceTextWithGemini(params: {
  rawText: string;
  noteContext?: string;
  contextTerms?: string[];
  organizeAsPoints?: boolean;
}): Promise<string | null> {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const raw = params.rawText.trim();
  if (!raw) return null;

  const hints = (params.contextTerms || []).slice(0, 60).join(', ');
  const contextBlock = (params.noteContext || '').trim().slice(0, 1400);

  const systemInstruction = [
    'You are editing raw voice-dictated sermon and Bible study notes written by a preacher or Christian listener (often with a Nigerian or West African English accent).',
    'Rewrite/clean the transcript ONLY to make it accurate, clear, grammatical, well-punctuated, and faithful to the speaker’s intended words.',
    'Rules:',
    '1. Fix speech-to-text acoustic mishearings (especially Biblical books, prophets, people, and places such as Hosea, Gomer, Habakkuk, Melchizedek, Nebuchadnezzar, Nicodemus, Galatians, Philippians, etc.) using Scripture knowledge and surrounding note context.',
    '2. Remove oral stutters ("um", "uh"), resolve spoken self-corrections cleanly, and fix missing/garbled grammar without inventing new claims or summarizing away detail.',
    '3. Format Bible references crisply as "Book Chapter:Verse" (e.g., "Hosea 1:2", "Psalms 23:1").',
    params.organizeAsPoints !== false
      ? '4. Keep flowing narrative sentences as clean cohesive paragraphs. Only use Markdown "- " bullets when the speaker clearly enumerates distinct points (e.g., "firstly", "second point", "number one").'
      : '4. Output clean cohesive paragraphs.',
    '5. Return ONLY the polished note text with zero commentary, quotes, or explanations.',
  ].join('\n');

  const userPrompt = [
    contextBlock ? `Surrounding active note context:\n"""\n${contextBlock}\n"""\n` : '',
    hints ? `Relevant Bible/note vocabulary: ${hints}\n` : '',
    `Voice transcript to clean:\n"""\n${raw}\n"""`,
  ]
    .filter(Boolean)
    .join('\n');

  const tryModel = async (model: 'gemini-helium' | 'gemini-3.5-flash-lite'): Promise<string | null> => {
    const res = await fetch(GEMINI_INTERACTIONS_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        model,
        store: false,
        system_instruction: systemInstruction,
        input: userPrompt,
        generation_config: {
          thinking_level: 'minimal',
          max_output_tokens: 1024,
        },
      }),
    });
    if (!res.ok) return null;
    const json = await res.json().catch(() => null);
    const out = extractInteractionText(json);
    return out || null;
  };

  try {
    return (await tryModel('gemini-helium')) || (await tryModel('gemini-3.5-flash-lite'));
  } catch {
    return null;
  }
}

export function float32ToPcm16Base64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const s16 = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    view.setInt16(i * 2, s16, true);
  }
  let binary = '';
  const chunk = 0x4000;
  for (let off = 0; off < bytes.length; off += chunk) {
    binary += String.fromCharCode(...bytes.subarray(off, off + chunk));
  }
  return btoa(binary);
}

export interface GeminiLiveStreamCallbacks {
  apiKey: string;
  customVocabulary: string[];
  languageCodes: string[];
  sourceText?: string;
  onReady: () => void;
  onInterim: (text: string) => void;
  onCommitted: (cumulativeText: string) => void;
  onError: (msg: string) => void;
  onClose: () => void;
}

export interface GeminiLiveStreamHandle {
  sendPcm16k: (samples16k: Float32Array) => void;
  flushUtterance: () => void;
  flushAndClose: () => Promise<void>;
  abort: () => void;
}

/**
 * Opens a bidirectional WebSocket session to `gemini-transcribe-live-1` in `SMART` mode.
 * Queues initial PCM chunks until `setupComplete` arrives per Gemini Live API specification.
 */
export function connectGeminiLiveTranscribe(
  cb: GeminiLiveStreamCallbacks
): Promise<GeminiLiveStreamHandle> {
  return new Promise((resolve, reject) => {
    const wsUrl = `${GEMINI_WS_ENDPOINT}?key=${encodeURIComponent(cb.apiKey.trim())}`;
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch (err: any) {
      reject(new Error(err?.message || 'Could not open Gemini Live WebSocket.'));
      return;
    }

    let isSetupComplete = false;
    let closed = false;
    let settled = false;
    const preSetupQueue: string[] = [];
    let stopResolver: (() => void) | null = null;
    let stopTimeout: number | null = null;

    const cleanupStopWaiter = () => {
      if (stopTimeout !== null) {
        window.clearTimeout(stopTimeout);
        stopTimeout = null;
      }
      if (stopResolver) {
        const fn = stopResolver;
        stopResolver = null;
        fn();
      }
    };

    const sendAudioB64 = (b64: string) => {
      if (closed || ws.readyState !== WebSocket.OPEN) return;
      ws.send(
        JSON.stringify({
          realtimeInput: {
            audio: {
              data: b64,
              mimeType: 'audio/pcm;rate=16000',
            },
          },
        })
      );
    };

    const handle: GeminiLiveStreamHandle = {
      sendPcm16k: (samples16k: Float32Array) => {
        if (closed || samples16k.length === 0) return;
        const b64 = float32ToPcm16Base64(samples16k);
        if (!isSetupComplete || ws.readyState !== WebSocket.OPEN) {
          // Buffer up to ~5s pre-handshake audio so first spoken syllable is never lost
          if (preSetupQueue.length < 60) {
            preSetupQueue.push(b64);
          }
          return;
        }
        sendAudioB64(b64);
      },
      flushUtterance: () => {
        if (closed || !isSetupComplete || ws.readyState !== WebSocket.OPEN) return;
        try {
          ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
        } catch {
          // ignore transient socket error
        }
      },
      flushAndClose: () => {
        return new Promise<void>((res) => {
          if (closed || ws.readyState !== WebSocket.OPEN) {
            res();
            return;
          }
          // Flush any queued audio first
          while (preSetupQueue.length > 0 && isSetupComplete) {
            const next = preSetupQueue.shift();
            if (next) sendAudioB64(next);
          }
          stopResolver = res;
          try {
            ws.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
          } catch {
            cleanupStopWaiter();
            return;
          }
          // Give server up to 1.8s to deliver final SMART transcription turn
          stopTimeout = window.setTimeout(() => {
            try {
              ws.close(1000, 'done');
            } catch {
              // ignore
            }
            cleanupStopWaiter();
          }, 1800);
        });
      },
      abort: () => {
        closed = true;
        cleanupStopWaiter();
        try {
          if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
            ws.close(1000, 'aborted');
          }
        } catch {
          // ignore
        }
      },
    };

    const handshakeTimer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        handle.abort();
        reject(new Error('Gemini Live connection timed out. Check your internet connection.'));
      }
    }, 12000);

    ws.onopen = () => {
      const setupPayload: any = {
        setup: {
          model: 'models/gemini-transcribe-live-1',
          generationConfig: {
            responseModalities: ['TEXT'],
          },
          inputAudioTranscription: {
            languageCodes: cb.languageCodes,
            customVocabulary: cb.customVocabulary.slice(0, 100),
            mode: 'SMART',
            ...(cb.sourceText ? { sourceText: cb.sourceText.slice(0, 60000) } : {}),
          },
        },
      };
      try {
        ws.send(JSON.stringify(setupPayload));
      } catch (err: any) {
        window.clearTimeout(handshakeTimer);
        if (!settled) {
          settled = true;
          reject(new Error(err?.message || 'Failed to configure Gemini Live session.'));
        }
      }
    };

    ws.onmessage = (event: MessageEvent) => {
      try {
        const msg = typeof event.data === 'string' ? JSON.parse(event.data) : null;
        if (!msg) return;

        if (msg.setupComplete !== undefined && !isSetupComplete) {
          isSetupComplete = true;
          window.clearTimeout(handshakeTimer);
          if (!settled) {
            settled = true;
            resolve(handle);
          }
          cb.onReady();
          while (preSetupQueue.length > 0) {
            const next = preSetupQueue.shift();
            if (next) sendAudioB64(next);
          }
        }

        const sc = msg.serverContent;
        if (sc) {
          if (sc.interimInputTranscription?.text !== undefined) {
            cb.onInterim(String(sc.interimInputTranscription.text || ''));
          }
          if (sc.inputTranscription) {
            cb.onCommitted(String(sc.inputTranscription.text || ''));
            // If we were waiting for final turn on Stop, resolve cleanly once turn completes
            if (stopResolver && (sc.turnComplete || sc.generationComplete)) {
              try {
                ws.close(1000, 'done');
              } catch {
                // ignore
              }
              cleanupStopWaiter();
            }
          }
          if (stopResolver && (sc.turnComplete || sc.generationComplete)) {
            try {
              ws.close(1000, 'done');
            } catch {
              // ignore
            }
            cleanupStopWaiter();
          }
        }
      } catch {
        // ignore non-JSON frames
      }
    };

    ws.onerror = () => {
      window.clearTimeout(handshakeTimer);
      if (!settled) {
        settled = true;
        reject(new Error('Could not connect to Gemini Live speech service. Check API key and network.'));
        return;
      }
      cb.onError('Gemini Live connection interrupted.');
    };

    ws.onclose = (ev: CloseEvent) => {
      window.clearTimeout(handshakeTimer);
      closed = true;
      cleanupStopWaiter();
      if (!settled) {
        settled = true;
        const reason = ev.reason ? `: ${ev.reason}` : '';
        reject(new Error(`Gemini Live rejected connection (${ev.code}${reason}). Verify API key in Settings.`));
        return;
      }
      if (ev.code === 1008 || ev.code === 1007) {
        cb.onError(`Gemini Live stopped (${ev.reason || `code ${ev.code}`}). Check your API key or settings.`);
      }
      cb.onClose();
    };
  });
}
