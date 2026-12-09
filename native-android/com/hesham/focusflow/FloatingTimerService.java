package com.hesham.focusflow;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.widget.LinearLayout;
import android.widget.TextView;

public class FloatingTimerService extends Service {

    public static final String ACTION_START = "ff.start";
    public static final String ACTION_STOP = "ff.stop";

    private static final String CHANNEL_ID = "ff-overlay";
    private static final int NOTIFICATION_ID = 41;

    private WindowManager windowManager;
    private LinearLayout box;
    private TextView timeView;
    private TextView playView;
    private Handler handler;
    private Runnable ticker;

    private long endAt = 0L;
    private long totalMs = 0L;
    private long pausedRemain = -1L;
    private String mode = "focus";

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        handler = new Handler(Looper.getMainLooper());
        createChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (intent != null) {
            endAt = intent.getLongExtra("endAt", 0L);
            totalMs = intent.getLongExtra("totalMs", 0L);
            String m = intent.getStringExtra("mode");
            if (m != null) mode = m;
        }
        startForeground(NOTIFICATION_ID, buildNotification());
        if (box == null) addOverlay();
        if (endAt <= 0L && totalMs > 0L) endAt = System.currentTimeMillis() + totalMs;
        pausedRemain = -1L;
        if (playView != null) playView.setText("\u23F8");
        startTicking();
        return START_NOT_STICKY;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "FOCUS FLOW overlay", NotificationManager.IMPORTANCE_LOW);
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
        }
    }

    private Notification buildNotification() {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            b = new Notification.Builder(this, CHANNEL_ID);
        } else {
            b = new Notification.Builder(this);
        }
        b.setContentTitle("FOCUS FLOW");
        b.setContentText("المؤقت العائم شغال");
        b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm);
        b.setOngoing(true);
        try {
            Intent open = new Intent(this, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pi = PendingIntent.getActivity(this, 0, open, flags);
            b.setContentIntent(pi);
        } catch (Exception e) {
            // no content intent is fine
        }
        return b.build();
    }

    private int dp(int value) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics());
    }

    private TextView chip(String text, int size) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextSize(size);
        t.setTextColor(Color.parseColor("#F1EEE5"));
        t.setGravity(Gravity.CENTER);
        t.setPadding(dp(10), dp(6), dp(10), dp(6));
        return t;
    }

    private void addOverlay() {
        try {
            windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
            if (windowManager == null) {
                stopSelf();
                return;
            }
            box = new LinearLayout(this);
            box.setOrientation(LinearLayout.HORIZONTAL);
            box.setGravity(Gravity.CENTER_VERTICAL);
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(Color.parseColor("#EE0C120F"));
            bg.setCornerRadius(dp(26));
            bg.setStroke(dp(1), Color.parseColor("#66E0C06A"));
            box.setBackground(bg);
            box.setPadding(dp(12), dp(4), dp(4), dp(4));

            timeView = chip("00:00", 18);
            box.addView(timeView);

            playView = chip("\u23F8", 16);
            playView.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    togglePause();
                }
            });
            box.addView(playView);

            TextView reset = chip("\u21BA", 16);
            reset.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    resetTimer();
                }
            });
            box.addView(reset);

            TextView close = chip("\u2715", 16);
            close.setOnClickListener(new View.OnClickListener() {
                @Override
                public void onClick(View v) {
                    stopSelf();
                }
            });
            box.addView(close);

            int type = Build.VERSION.SDK_INT >= 26
                ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                : WindowManager.LayoutParams.TYPE_PHONE;
            WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.WRAP_CONTENT,
                WindowManager.LayoutParams.WRAP_CONTENT,
                type,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                PixelFormat.TRANSLUCENT);
            params.gravity = Gravity.TOP | Gravity.START;
            params.x = dp(12);
            params.y = dp(96);

            windowManager.addView(box, params);
            updateTime();
        } catch (Exception e) {
            stopSelf();
        }
    }

    private void startTicking() {
        stopTicking();
        ticker = new Runnable() {
            @Override
            public void run() {
                updateTime();
                if (handler != null) handler.postDelayed(this, 500);
            }
        };
        if (handler != null) handler.post(ticker);
    }

    private void stopTicking() {
        if (handler != null && ticker != null) handler.removeCallbacks(ticker);
        ticker = null;
    }

    private void updateTime() {
        long remain = pausedRemain >= 0L ? pausedRemain : (endAt - System.currentTimeMillis());
        if (remain < 0L) remain = 0L;
        if (timeView != null) timeView.setText(remain <= 0L && pausedRemain < 0L ? "خلصت" : fmt(remain));
        if (remain <= 0L && pausedRemain < 0L) stopTicking();
    }

    private String fmt(long ms) {
        long total = ms / 1000L;
        long m = total / 60L;
        long s = total % 60L;
        return (m < 10L ? "0" : "") + m + ":" + (s < 10L ? "0" : "") + s;
    }

    private void togglePause() {
        if (pausedRemain >= 0L) {
            endAt = System.currentTimeMillis() + pausedRemain;
            pausedRemain = -1L;
            if (playView != null) playView.setText("\u23F8");
            startTicking();
        } else {
            pausedRemain = Math.max(0L, endAt - System.currentTimeMillis());
            if (playView != null) playView.setText("\u25B6");
            stopTicking();
            updateTime();
        }
    }

    private void resetTimer() {
        if (totalMs > 0L) endAt = System.currentTimeMillis() + totalMs;
        pausedRemain = -1L;
        if (playView != null) playView.setText("\u23F8");
        startTicking();
        updateTime();
    }

    @Override
    public void onDestroy() {
        stopTicking();
        try {
            if (windowManager != null && box != null) windowManager.removeView(box);
        } catch (Exception e) {
            // view already gone
        }
        box = null;
        super.onDestroy();
    }
}
