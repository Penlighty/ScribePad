package com.scribepad.app;

import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ScribePadNativePlugin.class);
        super.onCreate(savedInstanceState);

        // Apply safe-area system bar insets so content never crashes into status bar or nav bar
        View root = findViewById(android.R.id.content);
        if (root != null) {
            ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
                Insets bars = insets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout()
                );
                v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
            ViewCompat.requestApplyInsets(root);
        }

        // Clean dark icons on warm alabaster status bar
        WindowInsetsControllerCompat controller =
            new WindowInsetsControllerCompat(getWindow(), getWindow().getDecorView());
        controller.setAppearanceLightStatusBars(true);
        controller.setAppearanceLightNavigationBars(true);

        // Intercept Android back button/gesture and delegate to in-app navigation first
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (bridge != null && bridge.getWebView() != null) {
                    bridge.getWebView().evaluateJavascript(
                        "(function(){ return Boolean(window.__scribepadHandleBack && window.__scribepadHandleBack()); })()",
                        value -> {
                            if (!"true".equals(value)) {
                                runOnUiThread(() -> {
                                    setEnabled(false);
                                    getOnBackPressedDispatcher().onBackPressed();
                                    setEnabled(true);
                                });
                            }
                        }
                    );
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
        // Forward initial launch deep link if opened from widget/bubble
        handleDeepLink(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleDeepLink(intent);
    }

    private void handleDeepLink(Intent intent) {
        if (intent == null || intent.getData() == null) return;
        String action = intent.getData().getQueryParameter("action");
        if (action == null || action.isEmpty()) return;
        final String safeAction = action.replaceAll("[^a-zA-Z0-9_-]", "");
        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().postDelayed(() ->
                bridge.getWebView().evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('scribepad-deeplink', { detail: '" + safeAction + "' }));",
                    null
                ),
                120
            );
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        // Auto-start floating bubble once user returns from Android Settings after granting permission
        SharedPreferences prefs = getSharedPreferences("scribepad_prefs", MODE_PRIVATE);
        boolean wantsBubble = prefs.getBoolean("bubble_enabled", false);
        if (wantsBubble && (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this))) {
            Intent svc = new Intent(this, FloatingBubbleService.class);
            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    startForegroundService(svc);
                } else {
                    startService(svc);
                }
            } catch (Exception ignored) {}
        }
    }
}
