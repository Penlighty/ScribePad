package com.scribepad.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "ScribePadNative")
public class ScribePadNativePlugin extends Plugin {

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
}
