package com.scribepad.app;

import android.Manifest;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.PlaybackParams;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.WindowManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "ScribePadNative",
    permissions = {
        @Permission(
            alias = "microphone",
            strings = { Manifest.permission.RECORD_AUDIO }
        )
    }
)
public class ScribePadNativePlugin extends Plugin {

    private SpeechRecognizer speechRecognizer;
    private boolean isListening = false;
    private boolean keepListening = false;
    private boolean preferOfflineSpeech = false;
    private String speechLanguageTag = null;
    private final ArrayList<String> speechBiasingStrings = new ArrayList<>();
    private String latestPartialText = "";
    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable restartRunnable = null;
    private final ExecutorService downloadExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelDownloadFlag = new AtomicBoolean(false);
    private final AtomicBoolean isDownloadingFlag = new AtomicBoolean(false);

    // Offline Audio Bible downloader & native MediaPlayer
    private final ExecutorService audioBibleExecutor = Executors.newCachedThreadPool();
    private final ConcurrentHashMap<String, AtomicBoolean> audioDownloadActive = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, AtomicBoolean> audioDownloadCancelled = new ConcurrentHashMap<>();
    private MediaPlayer offlineMediaPlayer = null;
    private Runnable mediaTickRunnable = null;
    private float currentMediaSpeed = 1.0f;

    // Native Android Text-to-Speech
    private TextToSpeech nativeTts = null;
    private volatile boolean ttsReady = false;
    private volatile boolean ttsInitializing = false;
    private final ArrayList<Runnable> pendingTtsCallbacks = new ArrayList<>();

    private void setBubblePref(Context ctx, boolean enabled) {
        SharedPreferences prefs = ctx.getSharedPreferences("scribepad_prefs", Context.MODE_PRIVATE);
        prefs.edit().putBoolean("bubble_enabled", enabled).apply();
    }

    private void launchBubbleService(Context ctx) {
        Intent svc = new Intent(ctx, FloatingBubbleService.class);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ctx.startForegroundService(svc);
            } else {
                ctx.startService(svc);
            }
        } catch (Exception ignored) {}
    }

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        Context ctx = getContext();
        setBubblePref(ctx, true);
        JSObject ret = new JSObject();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && !Settings.canDrawOverlays(ctx)) {
            Intent intent = new Intent(
                Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                Uri.parse("package:" + ctx.getPackageName())
            );
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            ret.put("granted", false);
        } else {
            launchBubbleService(ctx);
            ret.put("granted", true);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void requestPinWidget(PluginCall call) {
        Context ctx = getContext();
        JSObject ret = new JSObject();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AppWidgetManager manager = ctx.getSystemService(AppWidgetManager.class);
            ComponentName provider = new ComponentName(ctx, ScribePadWidgetProvider.class);
            if (manager != null && manager.isRequestPinAppWidgetSupported()) {
                boolean pinned = manager.requestPinAppWidget(provider, null, null);
                ret.put("pinned", pinned);
                call.resolve(ret);
                return;
            }
        }
        ret.put("pinned", false);
        call.resolve(ret);
    }

    @PluginMethod
    public void startBubbleService(PluginCall call) {
        Context ctx = getContext();
        setBubblePref(ctx, true);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx)) {
            launchBubbleService(ctx);
        }
        call.resolve();
    }

    @PluginMethod
    public void stopBubbleService(PluginCall call) {
        Context ctx = getContext();
        setBubblePref(ctx, false);
        try {
            ctx.stopService(new Intent(ctx, FloatingBubbleService.class));
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void getNativeStatus(PluginCall call) {
        Context ctx = getContext();
        boolean overlayGranted = Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx);
        SharedPreferences prefs = ctx.getSharedPreferences("scribepad_prefs", Context.MODE_PRIVATE);
        boolean bubbleEnabled = prefs.getBoolean("bubble_enabled", false);

        boolean widgetActive = false;
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
            ComponentName provider = new ComponentName(ctx, ScribePadWidgetProvider.class);
            int[] ids = manager.getAppWidgetIds(provider);
            widgetActive = ids != null && ids.length > 0;
        } catch (Exception ignored) {}

        JSObject ret = new JSObject();
        ret.put("overlayGranted", overlayGranted);
        ret.put("bubbleEnabled", bubbleEnabled);
        ret.put("widgetActive", widgetActive);
        call.resolve(ret);
    }

    @PluginMethod
    public void setKeepScreenOn(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", false);
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                try {
                    if (enabled) {
                        getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    } else {
                        getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                    }
                } catch (Exception ignored) {}
                call.resolve();
            });
        } else {
            call.resolve();
        }
    }

    // -------------------------------------------------------------------------
    // Native Android SpeechRecognizer (0 MB APK bloat)
    // -------------------------------------------------------------------------

    @PluginMethod
    public void isSpeechRecognitionAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            ret.put("available", SpeechRecognizer.isRecognitionAvailable(getContext()));
        } catch (Exception e) {
            ret.put("available", false);
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void ensureMicrophonePermission(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        requestPermissionForAlias("microphone", call, "micOnlyPermissionCallback");
    }

    @PermissionCallback
    private void micOnlyPermissionCallback(PluginCall call) {
        boolean granted = getPermissionState("microphone") == PermissionState.GRANTED;
        if (granted) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
        } else {
            call.reject("Microphone permission is required for voice typing.");
        }
    }

    @PluginMethod
    public void startSpeechRecognition(PluginCall call) {
        preferOfflineSpeech = call.getBoolean("preferOffline", false);
        speechLanguageTag = call.getString("language", null);
        latestPartialText = "";
        speechBiasingStrings.clear();
        JSArray biasArray = call.getArray("biasingStrings");
        if (biasArray != null) {
            int max = Math.min(100, biasArray.length());
            for (int i = 0; i < max; i++) {
                try {
                    String term = biasArray.getString(i);
                    if (term != null) {
                        String trimmed = term.trim();
                        if (!trimmed.isEmpty()) {
                            speechBiasingStrings.add(trimmed);
                        }
                    }
                } catch (Exception ignored) {}
            }
        }
        if (getPermissionState("microphone") != PermissionState.GRANTED) {
            requestPermissionForAlias("microphone", call, "micPermissionCallback");
            return;
        }
        beginNativeListening(call);
    }

    @PermissionCallback
    private void micPermissionCallback(PluginCall call) {
        if (getPermissionState("microphone") == PermissionState.GRANTED) {
            beginNativeListening(call);
        } else {
            emitSpeechState("idle");
            call.reject("Microphone permission is required for voice typing.");
        }
    }

    private Intent createRecognizerIntent() {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        String activeLang = (speechLanguageTag != null && !speechLanguageTag.trim().isEmpty())
            ? speechLanguageTag.trim()
            : Locale.getDefault().toLanguageTag();
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, activeLang);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, activeLang);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
        // Balanced silence thresholds prevent premature phrase drops without stalling final delivery
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 3200L);
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 2600L);
        if (Build.VERSION.SDK_INT >= 33 && !speechBiasingStrings.isEmpty()) {
            intent.putStringArrayListExtra(
                "android.speech.extra.BIASING_STRINGS",
                new ArrayList<>(speechBiasingStrings.subList(0, Math.min(40, speechBiasingStrings.size())))
            );
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && preferOfflineSpeech) {
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        }
        return intent;
    }

    private void cancelPendingRestart() {
        if (restartRunnable != null) {
            mainHandler.removeCallbacks(restartRunnable);
            restartRunnable = null;
        }
    }

    private int consecutiveSpeechErrors = 0;

    private String nextFallbackLocale(String current) {
        if (current == null || current.trim().isEmpty()) return "en-US";
        String lower = current.trim().toLowerCase(Locale.US);
        if (lower.startsWith("en-us")) return null;
        if (lower.startsWith("en-gb")) return "en-US";
        return "en-GB";
    }

    private void recreateAndStartRecognizer() {
        if (!keepListening || getActivity() == null) return;
        try {
            if (speechRecognizer != null) {
                try {
                    speechRecognizer.cancel();
                } catch (Exception ignored) {}
                try {
                    speechRecognizer.destroy();
                } catch (Exception ignored) {}
                speechRecognizer = null;
            }
            speechRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
            attachRecognitionListener(speechRecognizer);
            speechRecognizer.startListening(createRecognizerIntent());
            isListening = true;
        } catch (Exception e) {
            if (keepListening && consecutiveSpeechErrors < 6) {
                scheduleRestart(550, true);
            } else {
                keepListening = false;
                emitSpeechState("idle");
            }
        }
    }

    private void scheduleRestart(long delayMs, boolean recreate) {
        cancelPendingRestart();
        if (!keepListening) return;
        restartRunnable = () -> {
            if (!keepListening || getActivity() == null) {
                return;
            }
            try {
                if (recreate || speechRecognizer == null) {
                    recreateAndStartRecognizer();
                    return;
                }
                speechRecognizer.startListening(createRecognizerIntent());
                isListening = true;
            } catch (Exception e) {
                if (keepListening) {
                    scheduleRestart(500, true);
                }
            }
        };
        mainHandler.postDelayed(restartRunnable, delayMs);
    }

    private void attachRecognitionListener(SpeechRecognizer recognizer) {
        recognizer.setRecognitionListener(new RecognitionListener() {
            @Override
            public void onReadyForSpeech(Bundle params) {
                isListening = true;
                emitSpeechState("listening");
            }

            @Override
            public void onBeginningOfSpeech() {
                consecutiveSpeechErrors = 0;
                emitSpeechState("listening");
            }

            @Override
            public void onRmsChanged(float rmsdB) {}

            @Override
            public void onBufferReceived(byte[] buffer) {}

            @Override
            public void onEndOfSpeech() {
                if (!keepListening) {
                    emitSpeechState("processing");
                }
            }

            @Override
            public void onError(int error) {
                isListening = false;
                boolean busyOrClient =
                    error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY ||
                    error == SpeechRecognizer.ERROR_CLIENT;
                boolean langUnsupported = error == 12 || error == 13; // LANGUAGE_NOT_SUPPORTED / UNAVAILABLE
                boolean serverTransient = error == 4 || error == 10 || error == 11; // SERVER / TOO_MANY_REQUESTS / DISCONNECTED
                boolean recoverable =
                    error == SpeechRecognizer.ERROR_NO_MATCH ||
                    error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ||
                    busyOrClient ||
                    serverTransient ||
                    langUnsupported;

                if (recoverable && !busyOrClient && !latestPartialText.isEmpty()) {
                    String flushed = latestPartialText;
                    latestPartialText = "";
                    JSObject partialCommit = new JSObject();
                    partialCommit.put("text", flushed);
                    JSArray singleAlt = new JSArray();
                    singleAlt.put(flushed);
                    partialCommit.put("alternatives", singleAlt);
                    notifyListeners("speechResult", partialCommit);
                } else {
                    latestPartialText = "";
                }

                if (langUnsupported) {
                    String fallback = nextFallbackLocale(speechLanguageTag);
                    if (fallback != null && keepListening) {
                        speechLanguageTag = fallback;
                        consecutiveSpeechErrors++;
                        scheduleRestart(300, true);
                        return;
                    }
                }

                if (keepListening && recoverable && consecutiveSpeechErrors < 10) {
                    consecutiveSpeechErrors++;
                    long baseDelay = busyOrClient ? 450L : (serverTransient ? 600L : 260L);
                    long backoff = Math.min(1200L, baseDelay + (consecutiveSpeechErrors * 90L));
                    scheduleRestart(backoff, busyOrClient || serverTransient);
                    return;
                }

                keepListening = false;
                cancelPendingRestart();
                JSObject err = new JSObject();
                err.put("code", error);
                err.put("message", mapSpeechError(error));
                notifyListeners("speechError", err);
                emitSpeechState("idle");
            }

            @Override
            public void onResults(Bundle results) {
                isListening = false;
                consecutiveSpeechErrors = 0;
                latestPartialText = "";
                ArrayList<String> matches = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (matches != null && !matches.isEmpty()) {
                    JSArray alternatives = new JSArray();
                    String firstNonEmpty = null;
                    for (String item : matches) {
                        if (item == null) continue;
                        String cleaned = item.trim();
                        if (cleaned.isEmpty()) continue;
                        if (firstNonEmpty == null) firstNonEmpty = cleaned;
                        alternatives.put(cleaned);
                    }
                    if (firstNonEmpty != null) {
                        JSObject data = new JSObject();
                        data.put("text", firstNonEmpty);
                        data.put("alternatives", alternatives);
                        notifyListeners("speechResult", data);
                    }
                }
                if (keepListening) {
                    scheduleRestart(220, false);
                } else {
                    emitSpeechState("idle");
                }
            }

            @Override
            public void onPartialResults(Bundle partialResults) {
                consecutiveSpeechErrors = 0;
                ArrayList<String> matches = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                if (matches != null && !matches.isEmpty()) {
                    String partial = matches.get(0);
                    if (partial != null) {
                        String trimmed = partial.trim();
                        if (!trimmed.isEmpty()) {
                            latestPartialText = trimmed;
                        }
                        JSObject data = new JSObject();
                        data.put("text", partial);
                        notifyListeners("speechPartial", data);
                    }
                }
            }

            @Override
            public void onEvent(int eventType, Bundle params) {}
        });
    }

    private void beginNativeListening(PluginCall call) {
        if (getActivity() == null) {
            call.reject("Activity unavailable.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                if (!SpeechRecognizer.isRecognitionAvailable(getContext())) {
                    keepListening = false;
                    emitSpeechState("idle");
                    call.reject("Speech recognition is not available on this device.");
                    return;
                }
                cancelPendingRestart();
                consecutiveSpeechErrors = 0;
                if (speechRecognizer != null) {
                    try {
                        speechRecognizer.cancel();
                    } catch (Exception ignored) {}
                    try {
                        speechRecognizer.destroy();
                    } catch (Exception ignored) {}
                    speechRecognizer = null;
                }

                keepListening = true;
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                attachRecognitionListener(speechRecognizer);
                speechRecognizer.startListening(createRecognizerIntent());
                isListening = true;
                emitSpeechState("listening");

                JSObject ret = new JSObject();
                ret.put("started", true);
                call.resolve(ret);
            } catch (Exception e) {
                keepListening = false;
                isListening = false;
                emitSpeechState("idle");
                call.reject("Could not start speech recognition: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void stopSpeechRecognition(PluginCall call) {
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                keepListening = false;
                cancelPendingRestart();
                boolean wasListening = isListening;
                try {
                    if (speechRecognizer != null && isListening) {
                        speechRecognizer.stopListening();
                        emitSpeechState("processing");
                    } else {
                        emitSpeechState("idle");
                    }
                } catch (Exception ignored) {
                    emitSpeechState("idle");
                }
                isListening = false;
                JSObject ret = new JSObject();
                ret.put("wasListening", wasListening);
                call.resolve(ret);
            });
        } else {
            keepListening = false;
            cancelPendingRestart();
            call.resolve();
        }
    }

    private void emitSpeechState(String state) {
        JSObject obj = new JSObject();
        obj.put("state", state);
        notifyListeners("speechState", obj);
    }

    private String mapSpeechError(int code) {
        switch (code) {
            case SpeechRecognizer.ERROR_AUDIO:
                return "Audio recording error.";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "Microphone permission denied.";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "Network unavailable. Switch to Offline Voice Model in Settings for 100% offline dictation.";
            case SpeechRecognizer.ERROR_NO_MATCH:
                return "No speech detected. Try speaking again.";
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
                return "Speech recognizer is busy. Please try again.";
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
                return "No speech heard.";
            case 12:
            case 13:
                return "Selected speech accent is unavailable on this device.";
            default:
                return "Speech recognition stopped.";
        }
    }

    // -------------------------------------------------------------------------
    // Offline Voice Model Vault (Documents/ScribePad/voice-model/)
    // -------------------------------------------------------------------------

    private File getVoiceModelDir() {
        try {
            File docs = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS);
            File dir = new File(docs, "ScribePad/voice-model");
            if (!dir.exists()) {
                dir.mkdirs();
            }
            if (dir.exists() && dir.canWrite()) {
                return dir;
            }
        } catch (Exception ignored) {}
        File fallback = new File(getContext().getFilesDir(), "ScribePad/voice-model");
        if (!fallback.exists()) {
            fallback.mkdirs();
        }
        return fallback;
    }

    private long getFolderSize(File dir) {
        long size = 0;
        if (dir == null || !dir.exists()) return 0;
        File[] files = dir.listFiles();
        if (files == null) return 0;
        for (File f : files) {
            if (f.isDirectory()) {
                size += getFolderSize(f);
            } else {
                size += f.length();
            }
        }
        return size;
    }

    private void deleteRecursive(File target) {
        if (target == null || !target.exists()) return;
        if (target.isDirectory()) {
            File[] children = target.listFiles();
            if (children != null) {
                for (File child : children) {
                    deleteRecursive(child);
                }
            }
        }
        target.delete();
    }

    @PluginMethod
    public void getVoiceModelStatus(PluginCall call) {
        File dir = getVoiceModelDir();
        File marker = new File(dir, ".ready");
        File encoder = new File(dir, "onnx/encoder_model_int8.onnx");
        File decoder = new File(dir, "onnx/decoder_model_merged_int8.onnx");
        boolean downloaded = marker.exists() && encoder.exists() && decoder.exists();
        long totalBytes = downloaded ? getFolderSize(dir) : 0;

        JSObject ret = new JSObject();
        ret.put("downloaded", downloaded);
        ret.put("downloading", isDownloadingFlag.get());
        ret.put("totalBytes", totalBytes);
        ret.put("path", dir.getAbsolutePath());
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelVoiceModelDownload(PluginCall call) {
        cancelDownloadFlag.set(true);
        call.resolve();
    }

    @PluginMethod
    public void deleteVoiceModel(PluginCall call) {
        File dir = getVoiceModelDir();
        deleteRecursive(dir);
        JSObject ret = new JSObject();
        ret.put("deleted", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadVoiceModel(PluginCall call) {
        if (isDownloadingFlag.get()) {
            call.reject("Voice model download is already in progress.");
            return;
        }
        JSArray files = call.getArray("files");
        if (files == null || files.length() == 0) {
            call.reject("No model files specified.");
            return;
        }

        cancelDownloadFlag.set(false);
        isDownloadingFlag.set(true);
        File dir = getVoiceModelDir();

        downloadExecutor.execute(() -> {
            long totalExpected = 0;
            try {
                for (int i = 0; i < files.length(); i++) {
                    JSONObject item = files.getJSONObject(i);
                    totalExpected += item.optLong("size", 0);
                }

                long totalRead = 0;
                for (int i = 0; i < files.length(); i++) {
                    if (cancelDownloadFlag.get()) {
                        isDownloadingFlag.set(false);
                        call.reject("Download cancelled.");
                        return;
                    }
                    JSONObject item = files.getJSONObject(i);
                    String relPath = item.getString("path");
                    String urlStr = item.getString("url");

                    File dest = new File(dir, relPath);
                    File parent = dest.getParentFile();
                    if (parent != null && !parent.exists()) {
                        parent.mkdirs();
                    }
                    File tmp = new File(dest.getAbsolutePath() + ".part");

                    HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(30000);
                    conn.setInstanceFollowRedirects(true);
                    int code = conn.getResponseCode();
                    if (code < 200 || code >= 300) {
                        conn.disconnect();
                        throw new Exception("HTTP " + code + " downloading " + relPath);
                    }

                    long lastEmit = 0;
                    try (InputStream in = new BufferedInputStream(conn.getInputStream());
                         FileOutputStream out = new FileOutputStream(tmp)) {
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            if (cancelDownloadFlag.get()) {
                                tmp.delete();
                                conn.disconnect();
                                isDownloadingFlag.set(false);
                                call.reject("Download cancelled.");
                                return;
                            }
                            out.write(buf, 0, n);
                            totalRead += n;

                            long now = System.currentTimeMillis();
                            if (now - lastEmit > 180) {
                                lastEmit = now;
                                int pct = totalExpected > 0
                                    ? (int) Math.min(99, (totalRead * 100L) / totalExpected)
                                    : 0;
                                JSObject prog = new JSObject();
                                prog.put("file", relPath);
                                prog.put("progress", pct);
                                prog.put("downloadedBytes", totalRead);
                                prog.put("totalBytes", totalExpected);
                                notifyListeners("voiceModelProgress", prog);
                            }
                        }
                    } finally {
                        conn.disconnect();
                    }

                    if (dest.exists()) dest.delete();
                    if (!tmp.renameTo(dest)) {
                        throw new Exception("Failed to save " + relPath);
                    }
                }

                // Write ready marker
                try (FileOutputStream mark = new FileOutputStream(new File(dir, ".ready"))) {
                    mark.write(("moonshine-tiny-int8:" + System.currentTimeMillis()).getBytes());
                }

                JSObject doneProg = new JSObject();
                doneProg.put("file", "complete");
                doneProg.put("progress", 100);
                doneProg.put("downloadedBytes", totalRead);
                doneProg.put("totalBytes", totalRead);
                notifyListeners("voiceModelProgress", doneProg);

                isDownloadingFlag.set(false);
                JSObject ret = new JSObject();
                ret.put("downloaded", true);
                ret.put("totalBytes", totalRead);
                ret.put("path", dir.getAbsolutePath());
                call.resolve(ret);
            } catch (Exception e) {
                isDownloadingFlag.set(false);
                call.reject("Offline model download failed: " + e.getMessage());
            }
        });
    }

    // -------------------------------------------------------------------------
    // Shared Offline AI Model Vault (Documents/ScribePad/ai-packs/<packId>/)
    // -------------------------------------------------------------------------

    private final java.util.concurrent.ConcurrentHashMap<String, AtomicBoolean> aiPackDownloading =
        new java.util.concurrent.ConcurrentHashMap<>();
    private final java.util.concurrent.ConcurrentHashMap<String, AtomicBoolean> aiPackCancelled =
        new java.util.concurrent.ConcurrentHashMap<>();
    private final ExecutorService aiPackExecutor = Executors.newCachedThreadPool();

    private String sanitizePackId(String raw) {
        if (raw == null) return "";
        return raw.replaceAll("[^a-zA-Z0-9_-]", "");
    }

    private File getAiPackDir(String packId) {
        String safe = sanitizePackId(packId);
        if ("voice-model".equals(safe)) {
            return getVoiceModelDir();
        }
        try {
            File docs = Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS);
            File dir = new File(docs, "ScribePad/ai-packs/" + safe);
            if (!dir.exists()) {
                dir.mkdirs();
            }
            if (dir.exists() && dir.canWrite()) {
                return dir;
            }
        } catch (Exception ignored) {}
        File fallback = new File(getContext().getFilesDir(), "ScribePad/ai-packs/" + safe);
        if (!fallback.exists()) {
            fallback.mkdirs();
        }
        return fallback;
    }

    private boolean isPackReady(File dir, JSArray requiredFiles) {
        if (dir == null || !dir.exists()) return false;
        File marker = new File(dir, ".ready");
        if (!marker.exists()) return false;
        if (requiredFiles != null) {
            for (int i = 0; i < requiredFiles.length(); i++) {
                String rel = requiredFiles.optString(i, "");
                if (rel.isEmpty() || rel.contains("..")) continue;
                File target = new File(dir, rel);
                if (!target.exists() || target.length() <= 0) {
                    return false;
                }
            }
        }
        return true;
    }

    @PluginMethod
    public void getAiPackStatus(PluginCall call) {
        String packId = sanitizePackId(call.getString("packId", ""));
        if (packId.isEmpty()) {
            call.reject("Invalid packId.");
            return;
        }
        JSArray requiredFiles = call.getArray("requiredFiles");
        File dir = getAiPackDir(packId);
        boolean ready = isPackReady(dir, requiredFiles);
        AtomicBoolean active = aiPackDownloading.get(packId);
        boolean downloading = active != null && active.get();
        long totalBytes = ready ? getFolderSize(dir) : 0;

        JSObject ret = new JSObject();
        ret.put("packId", packId);
        ret.put("downloaded", ready);
        ret.put("downloading", downloading);
        ret.put("totalBytes", totalBytes);
        ret.put("path", dir.getAbsolutePath());
        call.resolve(ret);
    }

    @PluginMethod
    public void listAiPackPaths(PluginCall call) {
        JSArray packIds = call.getArray("packIds");
        JSObject paths = new JSObject();
        if (packIds != null) {
            for (int i = 0; i < packIds.length(); i++) {
                String pid = sanitizePackId(packIds.optString(i, ""));
                if (pid.isEmpty()) continue;
                File dir = getAiPackDir(pid);
                if (new File(dir, ".ready").exists()) {
                    paths.put(pid, dir.getAbsolutePath());
                }
            }
        }
        JSObject ret = new JSObject();
        ret.put("paths", paths);
        call.resolve(ret);
    }

    @PluginMethod
    public void cancelAiPackDownload(PluginCall call) {
        String packId = sanitizePackId(call.getString("packId", ""));
        if (!packId.isEmpty()) {
            AtomicBoolean cancelFlag = aiPackCancelled.get(packId);
            if (cancelFlag != null) {
                cancelFlag.set(true);
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void deleteAiPack(PluginCall call) {
        String packId = sanitizePackId(call.getString("packId", ""));
        if (packId.isEmpty()) {
            call.reject("Invalid packId.");
            return;
        }
        AtomicBoolean cancelFlag = aiPackCancelled.get(packId);
        if (cancelFlag != null) cancelFlag.set(true);
        File dir = getAiPackDir(packId);
        deleteRecursive(dir);
        JSObject ret = new JSObject();
        ret.put("packId", packId);
        ret.put("deleted", true);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadAiPack(PluginCall call) {
        String packId = sanitizePackId(call.getString("packId", ""));
        if (packId.isEmpty()) {
            call.reject("Invalid packId.");
            return;
        }
        JSArray files = call.getArray("files");
        if (files == null || files.length() == 0) {
            call.reject("No pack files specified.");
            return;
        }

        AtomicBoolean downloadingFlag = aiPackDownloading.computeIfAbsent(packId, k -> new AtomicBoolean(false));
        if (!downloadingFlag.compareAndSet(false, true)) {
            call.reject("Download is already in progress for " + packId);
            return;
        }
        AtomicBoolean cancelFlag = aiPackCancelled.computeIfAbsent(packId, k -> new AtomicBoolean(false));
        cancelFlag.set(false);

        File dir = getAiPackDir(packId);

        aiPackExecutor.execute(() -> {
            long totalExpected = 0;
            try {
                for (int i = 0; i < files.length(); i++) {
                    JSONObject item = files.getJSONObject(i);
                    totalExpected += item.optLong("size", 0);
                }

                long totalRead = 0;
                for (int i = 0; i < files.length(); i++) {
                    if (cancelFlag.get()) {
                        downloadingFlag.set(false);
                        call.reject("Download cancelled.");
                        return;
                    }
                    JSONObject item = files.getJSONObject(i);
                    String relPath = item.getString("path");
                    if (relPath.contains("..")) {
                        throw new Exception("Invalid file path: " + relPath);
                    }
                    String urlStr = item.getString("url");

                    File dest = new File(dir, relPath);
                    long expectedFileSize = item.optLong("size", 0);
                    // Skip files that already exist with matching size when resuming/retrying
                    if (dest.exists() && expectedFileSize > 0 && dest.length() == expectedFileSize) {
                        totalRead += dest.length();
                        continue;
                    }

                    File parent = dest.getParentFile();
                    if (parent != null && !parent.exists()) {
                        parent.mkdirs();
                    }
                    File tmp = new File(dest.getAbsolutePath() + ".part");

                    HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(45000);
                    conn.setInstanceFollowRedirects(true);
                    int code = conn.getResponseCode();
                    if (code < 200 || code >= 300) {
                        conn.disconnect();
                        throw new Exception("HTTP " + code + " downloading " + relPath);
                    }

                    long lastEmit = 0;
                    try (InputStream in = new BufferedInputStream(conn.getInputStream());
                         FileOutputStream out = new FileOutputStream(tmp)) {
                        byte[] buf = new byte[16384];
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            if (cancelFlag.get()) {
                                tmp.delete();
                                conn.disconnect();
                                downloadingFlag.set(false);
                                call.reject("Download cancelled.");
                                return;
                            }
                            out.write(buf, 0, n);
                            totalRead += n;

                            long now = System.currentTimeMillis();
                            if (now - lastEmit > 180) {
                                lastEmit = now;
                                int pct = totalExpected > 0
                                    ? (int) Math.min(99, (totalRead * 100L) / totalExpected)
                                    : 0;
                                JSObject prog = new JSObject();
                                prog.put("packId", packId);
                                prog.put("file", relPath);
                                prog.put("progress", pct);
                                prog.put("downloadedBytes", totalRead);
                                prog.put("totalBytes", totalExpected);
                                notifyListeners("aiPackProgress", prog);
                            }
                        }
                    } finally {
                        conn.disconnect();
                    }

                    if (dest.exists()) dest.delete();
                    if (!tmp.renameTo(dest)) {
                        throw new Exception("Failed to save " + relPath);
                    }
                }

                try (FileOutputStream mark = new FileOutputStream(new File(dir, ".ready"))) {
                    mark.write((packId + ":" + System.currentTimeMillis()).getBytes());
                }

                long diskSize = getFolderSize(dir);
                JSObject doneProg = new JSObject();
                doneProg.put("packId", packId);
                doneProg.put("file", "complete");
                doneProg.put("progress", 100);
                doneProg.put("downloadedBytes", diskSize);
                doneProg.put("totalBytes", diskSize);
                notifyListeners("aiPackProgress", doneProg);

                downloadingFlag.set(false);
                JSObject ret = new JSObject();
                ret.put("packId", packId);
                ret.put("downloaded", true);
                ret.put("totalBytes", diskSize);
                ret.put("path", dir.getAbsolutePath());
                call.resolve(ret);
            } catch (Exception e) {
                downloadingFlag.set(false);
                call.reject("AI pack download failed (" + packId + "): " + e.getMessage());
            }
        });
    }

    // -------------------------------------------------------------------------
    // Offline Audio Bible Cache (files/ScribePad/audio-bible/<ver>/<narr>/<book>/)
    // -------------------------------------------------------------------------

    private String sanitizeAudioSegment(String raw) {
        if (raw == null) return "";
        return raw.replaceAll("[^a-zA-Z0-9_-]", "");
    }

    private File getAudioBibleBaseDir() {
        File dir = new File(getContext().getFilesDir(), "ScribePad/audio-bible");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        File nomedia = new File(dir, ".nomedia");
        if (!nomedia.exists()) {
            try {
                nomedia.createNewFile();
            } catch (Exception ignored) {}
        }
        return dir;
    }

    private File getAudioChapterFile(String translation, String narrator, String book, int chapter) {
        File base = getAudioBibleBaseDir();
        return new File(
            new File(
                new File(new File(base, sanitizeAudioSegment(translation)), sanitizeAudioSegment(narrator)),
                sanitizeAudioSegment(book)
            ),
            chapter + ".mp3"
        );
    }

    private File getAudioTimingsFile(String translation, String narrator, String book, int chapter) {
        File base = getAudioBibleBaseDir();
        return new File(
            new File(
                new File(new File(base, sanitizeAudioSegment(translation)), sanitizeAudioSegment(narrator)),
                sanitizeAudioSegment(book)
            ),
            chapter + ".timings.json"
        );
    }

    @PluginMethod
    public void getBibleAudioChapterPath(PluginCall call) {
        String translation = sanitizeAudioSegment(call.getString("translation", ""));
        String narrator = sanitizeAudioSegment(call.getString("narrator", ""));
        String book = sanitizeAudioSegment(call.getString("book", ""));
        int chapter = call.getInt("chapter", 1);

        if (translation.isEmpty() || narrator.isEmpty() || book.isEmpty() || chapter <= 0) {
            call.reject("Invalid audio chapter parameters.");
            return;
        }

        File mp3 = getAudioChapterFile(translation, narrator, book, chapter);
        boolean exists = mp3.exists() && mp3.length() > 1024;
        File timings = getAudioTimingsFile(translation, narrator, book, chapter);

        JSObject ret = new JSObject();
        ret.put("exists", exists);
        ret.put("path", exists ? mp3.getAbsolutePath() : "");
        ret.put("size", exists ? mp3.length() : 0);
        if (timings.exists() && timings.length() > 0) {
            try (FileInputStream fis = new FileInputStream(timings)) {
                byte[] data = new byte[(int) Math.min(timings.length(), 524288)];
                int n = fis.read(data);
                if (n > 0) {
                    ret.put("timingsJson", new String(data, 0, n, StandardCharsets.UTF_8));
                }
            } catch (Exception ignored) {}
        }
        call.resolve(ret);
    }

    @PluginMethod
    public void getBibleAudioBookStatus(PluginCall call) {
        String translation = sanitizeAudioSegment(call.getString("translation", ""));
        String narrator = sanitizeAudioSegment(call.getString("narrator", ""));
        String book = sanitizeAudioSegment(call.getString("book", ""));

        JSArray chapters = new JSArray();
        long totalBytes = 0;

        if (!translation.isEmpty() && !narrator.isEmpty() && !book.isEmpty()) {
            File bookDir = new File(
                new File(new File(getAudioBibleBaseDir(), translation), narrator),
                book
            );
            if (bookDir.exists() && bookDir.isDirectory()) {
                File[] list = bookDir.listFiles();
                if (list != null) {
                    ArrayList<Integer> nums = new ArrayList<>();
                    for (File f : list) {
                        String name = f.getName();
                        if (name.endsWith(".mp3") && f.length() > 1024) {
                            totalBytes += f.length();
                            try {
                                nums.add(Integer.parseInt(name.substring(0, name.length() - 4)));
                            } catch (Exception ignored) {}
                        } else if (name.endsWith(".timings.json")) {
                            totalBytes += f.length();
                        }
                    }
                    Collections.sort(nums);
                    for (Integer n : nums) {
                        chapters.put(n);
                    }
                }
            }
        }

        JSObject ret = new JSObject();
        ret.put("chapters", chapters);
        ret.put("totalBytes", totalBytes);
        call.resolve(ret);
    }

    @PluginMethod
    public void getBibleAudioPackSummary(PluginCall call) {
        File base = getAudioBibleBaseDir();
        JSArray packs = new JSArray();
        long grandTotal = 0;

        File[] transDirs = base.listFiles();
        if (transDirs != null) {
            for (File tDir : transDirs) {
                if (!tDir.isDirectory()) continue;
                File[] narrDirs = tDir.listFiles();
                if (narrDirs == null) continue;
                for (File nDir : narrDirs) {
                    if (!nDir.isDirectory()) continue;
                    int chapters = 0;
                    int books = 0;
                    long bytes = 0;
                    File[] bookDirs = nDir.listFiles();
                    if (bookDirs != null) {
                        for (File bDir : bookDirs) {
                            if (!bDir.isDirectory()) continue;
                            int bookChs = 0;
                            File[] files = bDir.listFiles();
                            if (files != null) {
                                for (File f : files) {
                                    if (f.getName().endsWith(".mp3") && f.length() > 1024) {
                                        bookChs++;
                                        bytes += f.length();
                                    } else if (f.getName().endsWith(".timings.json")) {
                                        bytes += f.length();
                                    }
                                }
                            }
                            if (bookChs > 0) {
                                books++;
                                chapters += bookChs;
                            }
                        }
                    }
                    if (chapters > 0) {
                        grandTotal += bytes;
                        JSObject p = new JSObject();
                        p.put("translation", tDir.getName());
                        p.put("narrator", nDir.getName());
                        p.put("chapters", chapters);
                        p.put("books", books);
                        p.put("totalBytes", bytes);
                        packs.put(p);
                    }
                }
            }
        }

        JSObject ret = new JSObject();
        ret.put("packs", packs);
        ret.put("totalBytes", grandTotal);
        call.resolve(ret);
    }

    @PluginMethod
    public void downloadBibleAudioFiles(PluginCall call) {
        String jobId = sanitizeAudioSegment(call.getString("jobId", "default"));
        if (jobId.isEmpty()) jobId = "default";
        JSArray files = call.getArray("files");
        if (files == null || files.length() == 0) {
            call.reject("No audio files specified.");
            return;
        }

        AtomicBoolean activeFlag = audioDownloadActive.computeIfAbsent(jobId, k -> new AtomicBoolean(false));
        if (!activeFlag.compareAndSet(false, true)) {
            call.reject("Audio download already in progress for " + jobId);
            return;
        }
        AtomicBoolean cancelFlag = audioDownloadCancelled.computeIfAbsent(jobId, k -> new AtomicBoolean(false));
        cancelFlag.set(false);

        final String finalJobId = jobId;
        audioBibleExecutor.execute(() -> {
            long totalBytesDownloaded = 0;
            int totalFiles = files.length();
            try {
                for (int i = 0; i < totalFiles; i++) {
                    if (cancelFlag.get()) {
                        activeFlag.set(false);
                        call.reject("Audio download cancelled.");
                        return;
                    }
                    JSONObject item = files.getJSONObject(i);
                    String translation = sanitizeAudioSegment(item.optString("translation", ""));
                    String narrator = sanitizeAudioSegment(item.optString("narrator", ""));
                    String book = sanitizeAudioSegment(item.optString("book", ""));
                    int chapter = item.optInt("chapter", 0);
                    String urlStr = item.optString("url", "");
                    String timingUrl = item.optString("timingUrl", "");

                    if (translation.isEmpty() || narrator.isEmpty() || book.isEmpty() || chapter <= 0 || urlStr.isEmpty()) {
                        throw new Exception("Invalid audio item at index " + i);
                    }

                    File dest = getAudioChapterFile(translation, narrator, book, chapter);
                    File parent = dest.getParentFile();
                    if (parent != null && !parent.exists()) parent.mkdirs();

                    if (dest.exists() && dest.length() > 1024) {
                        totalBytesDownloaded += dest.length();
                    } else {
                        File tmp = new File(dest.getAbsolutePath() + ".part");
                        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
                        conn.setConnectTimeout(15000);
                        conn.setReadTimeout(60000);
                        conn.setInstanceFollowRedirects(true);
                        conn.setRequestProperty("User-Agent", "ScribePad-Android/1.0");
                        int code = conn.getResponseCode();
                        if (code < 200 || code >= 300) {
                            conn.disconnect();
                            throw new Exception("HTTP " + code + " downloading " + book + " " + chapter);
                        }

                        long contentLen = Math.max(conn.getContentLengthLong(), 0);
                        long fileRead = 0;
                        long lastEmit = 0;
                        try (InputStream in = new BufferedInputStream(conn.getInputStream());
                             FileOutputStream out = new FileOutputStream(tmp)) {
                            byte[] buf = new byte[32768];
                            int n;
                            while ((n = in.read(buf)) != -1) {
                                if (cancelFlag.get()) {
                                    tmp.delete();
                                    conn.disconnect();
                                    activeFlag.set(false);
                                    call.reject("Audio download cancelled.");
                                    return;
                                }
                                out.write(buf, 0, n);
                                fileRead += n;
                                totalBytesDownloaded += n;

                                long now = System.currentTimeMillis();
                                if (now - lastEmit > 160) {
                                    lastEmit = now;
                                    double fileFrac = contentLen > 0 ? Math.min(1.0, (double) fileRead / contentLen) : 0.0;
                                    int pct = (int) Math.min(99, Math.round(((i + fileFrac) / totalFiles) * 100.0));
                                    JSObject prog = new JSObject();
                                    prog.put("jobId", finalJobId);
                                    prog.put("completedFiles", i);
                                    prog.put("totalFiles", totalFiles);
                                    prog.put("book", book);
                                    prog.put("chapter", chapter);
                                    prog.put("downloadedBytes", totalBytesDownloaded);
                                    prog.put("progress", pct);
                                    notifyListeners("audioDownloadProgress", prog);
                                }
                            }
                        } finally {
                            conn.disconnect();
                        }

                        if (dest.exists()) dest.delete();
                        if (!tmp.renameTo(dest)) {
                            throw new Exception("Failed to write audio file for " + book + " " + chapter);
                        }
                    }

                    // Best-effort offline verse timings JSON download when available
                    if (!timingUrl.isEmpty()) {
                        File timingsFile = getAudioTimingsFile(translation, narrator, book, chapter);
                        if (!timingsFile.exists() || timingsFile.length() == 0) {
                            try {
                                HttpURLConnection tConn = (HttpURLConnection) new URL(timingUrl).openConnection();
                                tConn.setConnectTimeout(10000);
                                tConn.setReadTimeout(20000);
                                tConn.setInstanceFollowRedirects(true);
                                tConn.setRequestProperty("User-Agent", "ScribePad-Android/1.0");
                                if (tConn.getResponseCode() >= 200 && tConn.getResponseCode() < 300) {
                                    try (InputStream tin = new BufferedInputStream(tConn.getInputStream());
                                         ByteArrayOutputStream bos = new ByteArrayOutputStream()) {
                                        byte[] tbuf = new byte[8192];
                                        int tn;
                                        while ((tn = tin.read(tbuf)) != -1) {
                                            bos.write(tbuf, 0, tn);
                                        }
                                        byte[] tbytes = bos.toByteArray();
                                        if (tbytes.length > 0) {
                                            try (FileOutputStream tout = new FileOutputStream(timingsFile)) {
                                                tout.write(tbytes);
                                            }
                                            totalBytesDownloaded += tbytes.length;
                                        }
                                    }
                                }
                                tConn.disconnect();
                            } catch (Exception ignored) {}
                        }
                    }

                    int pctAfter = (int) Math.min(99, Math.round(((double) (i + 1) / totalFiles) * 100.0));
                    JSObject stepProg = new JSObject();
                    stepProg.put("jobId", finalJobId);
                    stepProg.put("completedFiles", i + 1);
                    stepProg.put("totalFiles", totalFiles);
                    stepProg.put("book", book);
                    stepProg.put("chapter", chapter);
                    stepProg.put("downloadedBytes", totalBytesDownloaded);
                    stepProg.put("progress", i + 1 == totalFiles ? 100 : pctAfter);
                    notifyListeners("audioDownloadProgress", stepProg);
                }

                activeFlag.set(false);
                JSObject ret = new JSObject();
                ret.put("jobId", finalJobId);
                ret.put("completedFiles", totalFiles);
                ret.put("totalBytes", totalBytesDownloaded);
                call.resolve(ret);
            } catch (Exception e) {
                activeFlag.set(false);
                call.reject("Audio download failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void cancelBibleAudioDownload(PluginCall call) {
        String jobId = sanitizeAudioSegment(call.getString("jobId", "all"));
        if ("all".equals(jobId)) {
            for (AtomicBoolean flag : audioDownloadCancelled.values()) {
                flag.set(true);
            }
        } else {
            AtomicBoolean flag = audioDownloadCancelled.get(jobId);
            if (flag != null) flag.set(true);
        }
        call.resolve();
    }

    @PluginMethod
    public void deleteBibleAudio(PluginCall call) {
        String translation = sanitizeAudioSegment(call.getString("translation", ""));
        String narrator = sanitizeAudioSegment(call.getString("narrator", ""));
        String book = sanitizeAudioSegment(call.getString("book", ""));
        Integer chapter = call.getInt("chapter", 0);

        File base = getAudioBibleBaseDir();
        if (translation.isEmpty()) {
            deleteRecursive(base);
        } else {
            File tDir = new File(base, translation);
            if (narrator.isEmpty()) {
                deleteRecursive(tDir);
            } else {
                File nDir = new File(tDir, narrator);
                if (book.isEmpty()) {
                    deleteRecursive(nDir);
                } else {
                    File bDir = new File(nDir, book);
                    if (chapter != null && chapter > 0) {
                        new File(bDir, chapter + ".mp3").delete();
                        new File(bDir, chapter + ".timings.json").delete();
                    } else {
                        deleteRecursive(bDir);
                    }
                }
            }
        }

        JSObject ret = new JSObject();
        ret.put("deleted", true);
        call.resolve(ret);
    }

    // -------------------------------------------------------------------------
    // Native Offline MediaPlayer (supports seek + speed without WebView CORS/206 issues)
    // -------------------------------------------------------------------------

    private void stopMediaTicker() {
        if (mediaTickRunnable != null) {
            mainHandler.removeCallbacks(mediaTickRunnable);
            mediaTickRunnable = null;
        }
    }

    private void releaseOfflineMediaPlayer() {
        stopMediaTicker();
        if (offlineMediaPlayer != null) {
            try {
                if (offlineMediaPlayer.isPlaying()) offlineMediaPlayer.stop();
            } catch (Exception ignored) {}
            try {
                offlineMediaPlayer.release();
            } catch (Exception ignored) {}
            offlineMediaPlayer = null;
        }
    }

    private void startMediaTicker() {
        stopMediaTicker();
        mediaTickRunnable = new Runnable() {
            @Override
            public void run() {
                MediaPlayer mp = offlineMediaPlayer;
                if (mp == null) return;
                try {
                    if (mp.isPlaying()) {
                        JSObject ev = new JSObject();
                        ev.put("type", "timeupdate");
                        ev.put("currentTime", mp.getCurrentPosition() / 1000.0);
                        ev.put("duration", Math.max(0, mp.getDuration()) / 1000.0);
                        ev.put("playing", true);
                        notifyListeners("nativeAudioEvent", ev);
                        mainHandler.postDelayed(this, 220);
                    }
                } catch (Exception ignored) {}
            }
        };
        mainHandler.postDelayed(mediaTickRunnable, 220);
    }

    private void applyMediaPlayerSpeed(MediaPlayer mp, float speed) {
        currentMediaSpeed = Math.max(0.5f, Math.min(2.0f, speed));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && mp != null) {
            try {
                PlaybackParams params = mp.getPlaybackParams();
                if (params == null) params = new PlaybackParams();
                params.setSpeed(currentMediaSpeed);
                mp.setPlaybackParams(params);
            } catch (Exception ignored) {}
        }
    }

    @PluginMethod
    public void playOfflineAudioFile(PluginCall call) {
        String path = call.getString("path", "");
        double startSec = call.getDouble("startTime", 0.0);
        float speed = call.getFloat("speed", 1.0f);
        if (path.isEmpty() || !new File(path).exists()) {
            call.reject("Offline audio file not found.");
            return;
        }

        mainHandler.post(() -> {
            try {
                releaseOfflineMediaPlayer();
                MediaPlayer mp = new MediaPlayer();
                mp.setAudioAttributes(
                    new AudioAttributes.Builder()
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .build()
                );
                mp.setDataSource(path);
                mp.setOnPreparedListener(player -> {
                    if (startSec > 0.2) {
                        player.seekTo((int) Math.round(startSec * 1000.0));
                    }
                    player.start();
                    applyMediaPlayerSpeed(player, speed);
                    JSObject ev = new JSObject();
                    ev.put("type", "play");
                    ev.put("currentTime", player.getCurrentPosition() / 1000.0);
                    ev.put("duration", Math.max(0, player.getDuration()) / 1000.0);
                    ev.put("playing", true);
                    notifyListeners("nativeAudioEvent", ev);
                    startMediaTicker();
                });
                mp.setOnCompletionListener(player -> {
                    stopMediaTicker();
                    JSObject ev = new JSObject();
                    ev.put("type", "ended");
                    ev.put("currentTime", Math.max(0, player.getDuration()) / 1000.0);
                    ev.put("duration", Math.max(0, player.getDuration()) / 1000.0);
                    ev.put("playing", false);
                    notifyListeners("nativeAudioEvent", ev);
                });
                mp.setOnErrorListener((player, what, extra) -> {
                    stopMediaTicker();
                    JSObject ev = new JSObject();
                    ev.put("type", "error");
                    ev.put("error", "MediaPlayer error (" + what + "/" + extra + ")");
                    ev.put("playing", false);
                    notifyListeners("nativeAudioEvent", ev);
                    return true;
                });
                offlineMediaPlayer = mp;
                mp.prepareAsync();
                call.resolve();
            } catch (Exception e) {
                releaseOfflineMediaPlayer();
                call.reject("Failed to play offline audio: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void pauseOfflineAudio(PluginCall call) {
        mainHandler.post(() -> {
            stopMediaTicker();
            if (offlineMediaPlayer != null) {
                try {
                    if (offlineMediaPlayer.isPlaying()) offlineMediaPlayer.pause();
                    JSObject ev = new JSObject();
                    ev.put("type", "pause");
                    ev.put("currentTime", offlineMediaPlayer.getCurrentPosition() / 1000.0);
                    ev.put("duration", Math.max(0, offlineMediaPlayer.getDuration()) / 1000.0);
                    ev.put("playing", false);
                    notifyListeners("nativeAudioEvent", ev);
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void resumeOfflineAudio(PluginCall call) {
        mainHandler.post(() -> {
            if (offlineMediaPlayer != null) {
                try {
                    offlineMediaPlayer.start();
                    applyMediaPlayerSpeed(offlineMediaPlayer, currentMediaSpeed);
                    JSObject ev = new JSObject();
                    ev.put("type", "play");
                    ev.put("currentTime", offlineMediaPlayer.getCurrentPosition() / 1000.0);
                    ev.put("duration", Math.max(0, offlineMediaPlayer.getDuration()) / 1000.0);
                    ev.put("playing", true);
                    notifyListeners("nativeAudioEvent", ev);
                    startMediaTicker();
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void seekOfflineAudio(PluginCall call) {
        double timeSec = call.getDouble("time", 0.0);
        mainHandler.post(() -> {
            if (offlineMediaPlayer != null) {
                try {
                    offlineMediaPlayer.seekTo((int) Math.max(0, Math.round(timeSec * 1000.0)));
                    JSObject ev = new JSObject();
                    ev.put("type", "timeupdate");
                    ev.put("currentTime", offlineMediaPlayer.getCurrentPosition() / 1000.0);
                    ev.put("duration", Math.max(0, offlineMediaPlayer.getDuration()) / 1000.0);
                    ev.put("playing", offlineMediaPlayer.isPlaying());
                    notifyListeners("nativeAudioEvent", ev);
                } catch (Exception ignored) {}
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void setOfflineAudioSpeed(PluginCall call) {
        float speed = call.getFloat("speed", 1.0f);
        mainHandler.post(() -> {
            if (offlineMediaPlayer != null) {
                try {
                    boolean wasPlaying = offlineMediaPlayer.isPlaying();
                    applyMediaPlayerSpeed(offlineMediaPlayer, speed);
                    if (!wasPlaying && offlineMediaPlayer.isPlaying()) {
                        offlineMediaPlayer.pause();
                    }
                } catch (Exception ignored) {}
            } else {
                currentMediaSpeed = Math.max(0.5f, Math.min(2.0f, speed));
            }
            call.resolve();
        });
    }

    @PluginMethod
    public void stopOfflineAudio(PluginCall call) {
        mainHandler.post(() -> {
            releaseOfflineMediaPlayer();
            JSObject ev = new JSObject();
            ev.put("type", "stopped");
            ev.put("currentTime", 0);
            ev.put("duration", 0);
            ev.put("playing", false);
            notifyListeners("nativeAudioEvent", ev);
            call.resolve();
        });
    }

    // -------------------------------------------------------------------------
    // Native Android Text-to-Speech (0-bloat OS voices for any translation)
    // -------------------------------------------------------------------------

    private void ensureTtsReady(Runnable onReady) {
        synchronized (pendingTtsCallbacks) {
            if (ttsReady && nativeTts != null) {
                mainHandler.post(onReady);
                return;
            }
            pendingTtsCallbacks.add(onReady);
            if (ttsInitializing) return;
            ttsInitializing = true;
        }

        mainHandler.post(() -> {
            try {
                nativeTts = new TextToSpeech(getContext().getApplicationContext(), status -> {
                    boolean ok = status == TextToSpeech.SUCCESS && nativeTts != null;
                    if (ok) {
                        try {
                            nativeTts.setLanguage(Locale.US);
                        } catch (Exception ignored) {}
                        nativeTts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                            @Override
                            public void onStart(String utteranceId) {
                                JSObject ev = new JSObject();
                                ev.put("type", "start");
                                ev.put("utteranceId", utteranceId);
                                notifyListeners("ttsEvent", ev);
                            }

                            @Override
                            public void onDone(String utteranceId) {
                                JSObject ev = new JSObject();
                                ev.put("type", "done");
                                ev.put("utteranceId", utteranceId);
                                notifyListeners("ttsEvent", ev);
                            }

                            @Override
                            public void onError(String utteranceId) {
                                JSObject ev = new JSObject();
                                ev.put("type", "error");
                                ev.put("utteranceId", utteranceId);
                                notifyListeners("ttsEvent", ev);
                            }
                        });
                    }
                    ArrayList<Runnable> callbacks;
                    synchronized (pendingTtsCallbacks) {
                        ttsReady = ok;
                        ttsInitializing = false;
                        callbacks = new ArrayList<>(pendingTtsCallbacks);
                        pendingTtsCallbacks.clear();
                    }
                    for (Runnable cb : callbacks) {
                        cb.run();
                    }
                });
            } catch (Exception e) {
                ArrayList<Runnable> callbacks;
                synchronized (pendingTtsCallbacks) {
                    ttsReady = false;
                    ttsInitializing = false;
                    callbacks = new ArrayList<>(pendingTtsCallbacks);
                    pendingTtsCallbacks.clear();
                }
                for (Runnable cb : callbacks) {
                    cb.run();
                }
            }
        });
    }

    @PluginMethod
    public void getTtsVoices(PluginCall call) {
        ensureTtsReady(() -> {
            JSArray out = new JSArray();
            if (ttsReady && nativeTts != null) {
                try {
                    Set<Voice> voices = nativeTts.getVoices();
                    if (voices != null) {
                        ArrayList<Voice> engVoices = new ArrayList<>();
                        for (Voice v : voices) {
                            if (v == null || v.getLocale() == null) continue;
                            String lang = v.getLocale().getLanguage();
                            if ("en".equalsIgnoreCase(lang) || "eng".equalsIgnoreCase(lang)) {
                                engVoices.add(v);
                            }
                        }
                        Collections.sort(engVoices, Comparator
                            .comparingInt((Voice v) -> v.isNetworkConnectionRequired() ? 1 : 0)
                            .thenComparingInt(v -> -v.getQuality())
                            .thenComparing(Voice::getName));
                        int limit = Math.min(engVoices.size(), 40);
                        for (int i = 0; i < limit; i++) {
                            Voice v = engVoices.get(i);
                            JSObject obj = new JSObject();
                            obj.put("name", v.getName());
                            obj.put("locale", v.getLocale().toLanguageTag());
                            obj.put("network", v.isNetworkConnectionRequired());
                            obj.put("quality", v.getQuality());
                            out.put(obj);
                        }
                    }
                } catch (Exception ignored) {}
            }
            JSObject ret = new JSObject();
            ret.put("available", ttsReady);
            ret.put("voices", out);
            call.resolve(ret);
        });
    }

    @PluginMethod
    public void speakText(PluginCall call) {
        String text = call.getString("text", "");
        String utteranceId = call.getString("utteranceId", "tts");
        String queueMode = call.getString("queueMode", "flush");
        float rate = call.getFloat("rate", 1.0f);
        float pitch = call.getFloat("pitch", 1.0f);
        String voiceName = call.getString("voiceName", "");

        if (text.trim().isEmpty()) {
            call.resolve();
            return;
        }

        ensureTtsReady(() -> {
            if (!ttsReady || nativeTts == null) {
                call.reject("Android Text-to-Speech unavailable on this device.");
                return;
            }
            try {
                nativeTts.setSpeechRate(Math.max(0.5f, Math.min(2.0f, rate)));
                nativeTts.setPitch(Math.max(0.6f, Math.min(1.5f, pitch)));
                if (voiceName != null && !voiceName.isEmpty()) {
                    Set<Voice> voices = nativeTts.getVoices();
                    if (voices != null) {
                        for (Voice v : voices) {
                            if (voiceName.equals(v.getName())) {
                                nativeTts.setVoice(v);
                                break;
                            }
                        }
                    }
                }
                int mode = "add".equals(queueMode) ? TextToSpeech.QUEUE_ADD : TextToSpeech.QUEUE_FLUSH;
                Bundle params = new Bundle();
                params.putString(TextToSpeech.Engine.KEY_PARAM_UTTERANCE_ID, utteranceId);
                nativeTts.speak(text, mode, params, utteranceId);
                call.resolve();
            } catch (Exception e) {
                call.reject("TTS speak failed: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void stopTts(PluginCall call) {
        if (nativeTts != null) {
            try {
                nativeTts.stop();
            } catch (Exception ignored) {}
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        keepListening = false;
        cancelPendingRestart();
        cancelDownloadFlag.set(true);
        for (AtomicBoolean flag : aiPackCancelled.values()) {
            flag.set(true);
        }
        for (AtomicBoolean flag : audioDownloadCancelled.values()) {
            flag.set(true);
        }
        releaseOfflineMediaPlayer();
        if (nativeTts != null) {
            try {
                nativeTts.stop();
                nativeTts.shutdown();
            } catch (Exception ignored) {}
            nativeTts = null;
            ttsReady = false;
        }
        downloadExecutor.shutdownNow();
        aiPackExecutor.shutdownNow();
        audioBibleExecutor.shutdownNow();
        if (getActivity() != null) {
            getActivity().runOnUiThread(() -> {
                try {
                    getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                } catch (Exception ignored) {}
                if (speechRecognizer != null) {
                    try {
                        speechRecognizer.destroy();
                    } catch (Exception ignored) {}
                    speechRecognizer = null;
                }
            });
        }
        super.handleOnDestroy();
    }
}
