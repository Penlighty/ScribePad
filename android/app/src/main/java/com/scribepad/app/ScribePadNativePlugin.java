package com.scribepad.app;

import android.Manifest;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioManager;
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
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Locale;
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
    private boolean chimeMutedByPlugin = false;
    private Runnable unmuteChimeRunnable = null;
    private final ExecutorService downloadExecutor = Executors.newSingleThreadExecutor();
    private final AtomicBoolean cancelDownloadFlag = new AtomicBoolean(false);
    private final AtomicBoolean isDownloadingFlag = new AtomicBoolean(false);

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
        // Longer silence tolerances reduce mid-sentence splits and restarts
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 4500L);
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 4000L);
        intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 3000L);
        if (Build.VERSION.SDK_INT >= 33 && !speechBiasingStrings.isEmpty()) {
            intent.putStringArrayListExtra(
                "android.speech.extra.BIASING_STRINGS",
                new ArrayList<>(speechBiasingStrings)
            );
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && preferOfflineSpeech) {
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        }
        return intent;
    }

    private void cancelUnmuteTimer() {
        if (unmuteChimeRunnable != null) {
            mainHandler.removeCallbacks(unmuteChimeRunnable);
            unmuteChimeRunnable = null;
        }
    }

    private void applyStreamMute(boolean mute) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            AudioManager am = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
            if (am == null) return;
            int action = mute ? AudioManager.ADJUST_MUTE : AudioManager.ADJUST_UNMUTE;
            int[] streams = new int[] {
                AudioManager.STREAM_MUSIC,
                AudioManager.STREAM_NOTIFICATION,
                AudioManager.STREAM_SYSTEM
            };
            for (int stream : streams) {
                try {
                    am.adjustStreamVolume(stream, action, 0);
                } catch (Exception ignored) {
                    // Some devices/DND states restrict muting specific streams
                }
            }
        } catch (Exception ignored) {}
    }

    private void muteRestartChimes() {
        cancelUnmuteTimer();
        if (!chimeMutedByPlugin) {
            applyStreamMute(true);
            chimeMutedByPlugin = true;
        }
        // Safety unmute so device is never left muted if a callback doesn't fire
        unmuteChimeRunnable = () -> {
            if (chimeMutedByPlugin) {
                applyStreamMute(false);
                chimeMutedByPlugin = false;
            }
            unmuteChimeRunnable = null;
        };
        mainHandler.postDelayed(unmuteChimeRunnable, 900);
    }

    private void unmuteRestartChimes(long delayMs) {
        cancelUnmuteTimer();
        if (!chimeMutedByPlugin) return;
        if (delayMs <= 0) {
            applyStreamMute(false);
            chimeMutedByPlugin = false;
            return;
        }
        unmuteChimeRunnable = () -> {
            if (chimeMutedByPlugin) {
                applyStreamMute(false);
                chimeMutedByPlugin = false;
            }
            unmuteChimeRunnable = null;
        };
        mainHandler.postDelayed(unmuteChimeRunnable, delayMs);
    }

    private void cancelPendingRestart() {
        if (restartRunnable != null) {
            mainHandler.removeCallbacks(restartRunnable);
            restartRunnable = null;
        }
    }

    private void scheduleRestart(long delayMs) {
        cancelPendingRestart();
        if (!keepListening) return;
        muteRestartChimes();
        restartRunnable = () -> {
            if (!keepListening || getActivity() == null) {
                unmuteRestartChimes(0);
                return;
            }
            try {
                if (speechRecognizer != null) {
                    muteRestartChimes();
                    speechRecognizer.startListening(createRecognizerIntent());
                    isListening = true;
                }
            } catch (Exception e) {
                if (keepListening) {
                    scheduleRestart(450);
                } else {
                    unmuteRestartChimes(0);
                }
            }
        };
        mainHandler.postDelayed(restartRunnable, delayMs);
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
                    unmuteRestartChimes(0);
                    emitSpeechState("idle");
                    call.reject("Speech recognition is not available on this device.");
                    return;
                }
                cancelPendingRestart();
                // Keep chimes unmuted for the initial user-triggered start sound
                unmuteRestartChimes(0);
                if (speechRecognizer != null) {
                    try {
                        speechRecognizer.destroy();
                    } catch (Exception ignored) {}
                    speechRecognizer = null;
                }

                keepListening = true;
                speechRecognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                speechRecognizer.setRecognitionListener(new RecognitionListener() {
                    @Override
                    public void onReadyForSpeech(Bundle params) {
                        isListening = true;
                        emitSpeechState("listening");
                        // Unmute shortly after silent restart finishes playing its start chime
                        if (chimeMutedByPlugin) {
                            unmuteRestartChimes(250);
                        }
                    }

                    @Override
                    public void onBeginningOfSpeech() {
                        emitSpeechState("listening");
                    }

                    @Override
                    public void onRmsChanged(float rmsdB) {}

                    @Override
                    public void onBufferReceived(byte[] buffer) {}

                    @Override
                    public void onEndOfSpeech() {
                        if (keepListening) {
                            // Silence the end-of-phrase boop during continuous 90s capture
                            muteRestartChimes();
                        } else {
                            emitSpeechState("processing");
                        }
                    }

                    @Override
                    public void onError(int error) {
                        isListening = false;
                        boolean recoverable =
                            error == SpeechRecognizer.ERROR_NO_MATCH ||
                            error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT ||
                            error == SpeechRecognizer.ERROR_CLIENT ||
                            error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY;

                        if (recoverable && error != SpeechRecognizer.ERROR_RECOGNIZER_BUSY && !latestPartialText.isEmpty()) {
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

                        if (keepListening && recoverable) {
                            scheduleRestart(error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY ? 350 : 200);
                            return;
                        }

                        keepListening = false;
                        cancelPendingRestart();
                        unmuteRestartChimes(0);
                        JSObject err = new JSObject();
                        err.put("code", error);
                        err.put("message", mapSpeechError(error));
                        notifyListeners("speechError", err);
                        emitSpeechState("idle");
                    }

                    @Override
                    public void onResults(Bundle results) {
                        isListening = false;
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
                            scheduleRestart(180);
                        } else {
                            unmuteRestartChimes(0);
                            emitSpeechState("idle");
                        }
                    }

                    @Override
                    public void onPartialResults(Bundle partialResults) {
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

                speechRecognizer.startListening(createRecognizerIntent());
                isListening = true;
                emitSpeechState("listening");

                JSObject ret = new JSObject();
                ret.put("started", true);
                call.resolve(ret);
            } catch (Exception e) {
                keepListening = false;
                isListening = false;
                unmuteRestartChimes(0);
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
                // Restore audio so the final user-requested stop chime plays normally
                unmuteRestartChimes(0);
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
            unmuteRestartChimes(0);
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

    @Override
    protected void handleOnDestroy() {
        keepListening = false;
        cancelPendingRestart();
        unmuteRestartChimes(0);
        cancelDownloadFlag.set(true);
        for (AtomicBoolean flag : aiPackCancelled.values()) {
            flag.set(true);
        }
        downloadExecutor.shutdownNow();
        aiPackExecutor.shutdownNow();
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
