package com.scribepad.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.provider.Settings;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.ImageView;

/**
 * Floating draw-over bubble service for ScribePad.
 * Displays a draggable honey-amber quick-note bubble on top of other apps
 * once the user grants SYSTEM_ALERT_WINDOW ("Display over other apps").
 * Tapping opens ScribePad directly to the Quick Note overlay.
 */
public class FloatingBubbleService extends Service {
    private static final String CHANNEL_ID = "scribepad_bubble_channel";
    private static final int NOTIFICATION_ID = 4102;

    private WindowManager windowManager;
    private View bubbleView;
    private WindowManager.LayoutParams params;

    @Override
    public void onCreate() {
        super.onCreate();
        startForegroundNotification();
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this)) {
            setupFloatingBubble();
        } else {
            stopSelf();
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (bubbleView == null && (Build.VERSION.SDK_INT < Build.VERSION_CODES.M || Settings.canDrawOverlays(this))) {
            setupFloatingBubble();
        }
        return START_STICKY;
    }

    private void startForegroundNotification() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID,
                "ScribePad Quick Note Bubble",
                NotificationManager.IMPORTANCE_LOW
            );
            NotificationManager manager = getSystemService(NotificationManager.class);
            if (manager != null) manager.createNotificationChannel(channel);

            Notification notification = new Notification.Builder(this, CHANNEL_ID)
                .setContentTitle("ScribePad Quick Note active")
                .setContentText("Tap the floating icon anytime to capture a note.")
                .setSmallIcon(R.drawable.ic_stat_scribepad)
                .setColor(Color.parseColor("#FBC341"))
                .setOngoing(true)
                .build();

            try {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    startForeground(
                        NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
                    );
                } else {
                    startForeground(NOTIFICATION_ID, notification);
                }
            } catch (Exception ignored) {
                try {
                    startForeground(NOTIFICATION_ID, notification);
                } catch (Exception ignored2) {}
            }
        }
    }

    private void setupFloatingBubble() {
        if (bubbleView != null) return;
        windowManager = (WindowManager) getSystemService(WINDOW_SERVICE);
        if (windowManager == null) return;

        int sizePx = Math.round(56 * getResources().getDisplayMetrics().density);
        int padPx = Math.round(12 * getResources().getDisplayMetrics().density);

        ImageView icon = new ImageView(this);
        icon.setImageResource(R.drawable.ic_scribe_book_s);
        icon.setColorFilter(Color.parseColor("#3F3328"));
        icon.setPadding(padPx, padPx, padPx, padPx);
        icon.setElevation(12f);

        GradientDrawable circle = new GradientDrawable();
        circle.setShape(GradientDrawable.OVAL);
        circle.setColor(Color.parseColor("#FBC341"));
        circle.setStroke(Math.round(2.5f * getResources().getDisplayMetrics().density), Color.parseColor("#3F3328"));
        icon.setBackground(circle);

        bubbleView = icon;

        int layoutFlag = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;

        params = new WindowManager.LayoutParams(
            sizePx,
            sizePx,
            layoutFlag,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT
        );
        params.gravity = Gravity.TOP | Gravity.END;
        params.x = Math.round(16 * getResources().getDisplayMetrics().density);
        params.y = Math.round(180 * getResources().getDisplayMetrics().density);

        bubbleView.setOnTouchListener(new View.OnTouchListener() {
            private int initialX, initialY;
            private float initialTouchX, initialTouchY;
            private boolean moved;

            @Override
            public boolean onTouch(View v, MotionEvent event) {
                switch (event.getAction()) {
                    case MotionEvent.ACTION_DOWN:
                        initialX = params.x;
                        initialY = params.y;
                        initialTouchX = event.getRawX();
                        initialTouchY = event.getRawY();
                        moved = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        int dx = Math.round(initialTouchX - event.getRawX());
                        int dy = Math.round(event.getRawY() - initialTouchY);
                        if (Math.abs(dx) > 10 || Math.abs(dy) > 10) moved = true;
                        params.x = initialX + dx;
                        params.y = initialY + dy;
                        try {
                            windowManager.updateViewLayout(bubbleView, params);
                        } catch (Exception ignored) {}
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (!moved) {
                            Intent launch = new Intent(FloatingBubbleService.this, MainActivity.class);
                            launch.setAction(Intent.ACTION_VIEW);
                            launch.setData(Uri.parse("scribepad://app?action=quick"));
                            launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
                            startActivity(launch);
                        }
                        return true;
                }
                return false;
            }
        });

        try {
            windowManager.addView(bubbleView, params);
        } catch (Exception ignored) {
            bubbleView = null;
        }
    }

    @Override
    public void onDestroy() {
        super.onDestroy();
        if (bubbleView != null && windowManager != null) {
            try {
                windowManager.removeView(bubbleView);
            } catch (Exception ignored) {}
            bubbleView = null;
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
