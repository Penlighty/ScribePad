package com.scribepad.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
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

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {
        Context ctx = getContext();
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
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(ctx)) {
            ctx.startService(new Intent(ctx, FloatingBubbleService.class));
        }
        call.resolve();
    }

    @PluginMethod
    public void stopBubbleService(PluginCall call) {
        Context ctx = getContext();
        ctx.stopService(new Intent(ctx, FloatingBubbleService.class));
        call.resolve();
    }
}
