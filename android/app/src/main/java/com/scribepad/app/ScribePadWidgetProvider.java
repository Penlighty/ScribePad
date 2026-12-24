package com.scribepad.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.widget.RemoteViews;

/**
 * ScribePad Home Screen Widget with 3 interactive slides:
 *   0 — Read Bible      (scribepad://app?action=bible)
 *   1 — Take Notes      (scribepad://app?action=quick)
 *   2 — Daily Thoughts  (scribepad://app?action=daily)
 *
 * Arrows cycle slides via broadcast intents so it works reliably across all Android launchers.
 */
public class ScribePadWidgetProvider extends AppWidgetProvider {

    public static final String ACTION_NEXT_SLIDE = "com.scribepad.app.WIDGET_NEXT_SLIDE";
    public static final String ACTION_PREV_SLIDE = "com.scribepad.app.WIDGET_PREV_SLIDE";
    private static final String PREFS_NAME = "scribepad_prefs";
    private static final String KEY_SLIDE_INDEX = "widget_slide_index";

    private static final String[] TITLES = {
        "Read Bible",
        "Take Notes",
        "Daily Thoughts"
    };
    private static final String[] SUBTITLES = {
        "Jump right back into scripture",
        "Capture a quick note anytime",
        "Reflect on today's Scribera thought"
    };
    private static final String[] CTAS = {
        "Read →",
        "Write →",
        "Reflect →"
    };
    private static final String[] ACTIONS = {
        "bible",
        "quick",
        "daily"
    };
    private static final String[] DOTS = {
        "●  ○  ○",
        "○  ●  ○",
        "○  ○  ●"
    };

    private static int getSlideIndex(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        int idx = prefs.getInt(KEY_SLIDE_INDEX, 0);
        if (idx < 0 || idx >= TITLES.length) return 0;
        return idx;
    }

    private static void setSlideIndex(Context context, int idx) {
        int wrapped = ((idx % TITLES.length) + TITLES.length) % TITLES.length;
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putInt(KEY_SLIDE_INDEX, wrapped)
            .apply();
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_NEXT_SLIDE.equals(action) || ACTION_PREV_SLIDE.equals(action)) {
            int current = getSlideIndex(context);
            int next = ACTION_NEXT_SLIDE.equals(action) ? current + 1 : current - 1;
            setSlideIndex(context, next);

            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            ComponentName provider = new ComponentName(context, ScribePadWidgetProvider.class);
            int[] ids = manager.getAppWidgetIds(provider);
            updateAllWidgets(context, manager, ids);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        updateAllWidgets(context, appWidgetManager, appWidgetIds);
    }

    private static void updateAllWidgets(Context context, AppWidgetManager manager, int[] appWidgetIds) {
        int slide = getSlideIndex(context);

        Intent prevBroadcast = new Intent(context, ScribePadWidgetProvider.class);
        prevBroadcast.setAction(ACTION_PREV_SLIDE);
        PendingIntent prevPI = PendingIntent.getBroadcast(
            context,
            101,
            prevBroadcast,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent nextBroadcast = new Intent(context, ScribePadWidgetProvider.class);
        nextBroadcast.setAction(ACTION_NEXT_SLIDE);
        PendingIntent nextPI = PendingIntent.getBroadcast(
            context,
            102,
            nextBroadcast,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_note);

            views.setTextViewText(R.id.widget_title, TITLES[slide]);
            views.setTextViewText(R.id.widget_subtitle, SUBTITLES[slide]);
            views.setTextViewText(R.id.widget_cta, CTAS[slide]);
            views.setTextViewText(R.id.widget_dots, DOTS[slide]);

            Intent openIntent = new Intent(context, MainActivity.class);
            openIntent.setAction(Intent.ACTION_VIEW);
            openIntent.setData(Uri.parse("scribepad://app?action=" + ACTIONS[slide]));
            openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);

            PendingIntent openPI = PendingIntent.getActivity(
                context,
                appWidgetId * 10 + slide,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
            );

            views.setOnClickPendingIntent(R.id.widget_root, openPI);
            views.setOnClickPendingIntent(R.id.widget_content, openPI);
            views.setOnClickPendingIntent(R.id.widget_cta, openPI);
            views.setOnClickPendingIntent(R.id.widget_prev_btn, prevPI);
            views.setOnClickPendingIntent(R.id.widget_next_btn, nextPI);

            manager.updateAppWidget(appWidgetId, views);
        }
    }
}
