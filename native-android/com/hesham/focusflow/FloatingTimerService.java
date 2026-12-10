package com.hesham.focusflow;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.RectF;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * The floating timer. Three looks, chosen in settings and remembered here:
 * bubble (ring + time), capsule (bar + time, the default) and card (ring beside
 * the time, two buttons). Same session as the in-app timer, draggable, Arabic RTL.
 */
public class FloatingTimerService extends Service {

    public static final String ACTION_START = "ff.start";
    public static final String ACTION_STOP = "ff.stop";
    public static final String ACTION_RESTYLE = "ff.restyle";

    private static final String CHANNEL_ID = "ff-overlay";
    private static final int NOTIFICATION_ID = 41;
    static final String PREFS = "ff_overlay";
    static final String KEY_STYLE = "style";
    static final String STYLE_CAPSULE = "capsule";
    static final String STYLE_BUBBLE = "bubble";
    static final String STYLE_CARD = "card";

    private static final int GOLD = 0xFFD9C88C;
    private static final int TEXT = 0xFFF1EEE5;
    private static final int MUTED = 0xFF8E9A90;

    private WindowManager windowManager;
    private View overlay;
    private WindowManager.LayoutParams params;
    private RingView ring;
    private BarView bar;
    private TextView timeView;
    private TextView pauseGlyph;
    private TextView pauseLabel;
    private Handler handler;
    private Runnable ticker;

    static volatile boolean running = false;

    private String style = STYLE_CAPSULE;
    private boolean paused = false;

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

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static String styleOf(Context ctx) {
        String s = prefs(ctx).getString(KEY_STYLE, STYLE_CAPSULE);
        if (STYLE_BUBBLE.equals(s) || STYLE_CARD.equals(s) || STYLE_CAPSULE.equals(s)) {
            return s;
        }
        return STYLE_CAPSULE;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_STOP.equals(action)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        style = styleOf(this);
        if (ACTION_RESTYLE.equals(action)) {
            rebuild();
            startForeground(NOTIFICATION_ID, buildNotification());
            startTicking();
            return START_NOT_STICKY;
        }
        if (intent != null) {
            endAt = intent.getLongExtra("endAt", 0L);
            totalMs = intent.getLongExtra("totalMs", 0L);
            String m = intent.getStringExtra("mode");
            if (m != null) {
                mode = m;
            }
        }
        startForeground(NOTIFICATION_ID, buildNotification());
        running = true;
        if (overlay == null) {
            addOverlay();
        } else if (!style.equals(String.valueOf(overlay.getTag()))) {
            rebuild();
        }
        if (endAt <= 0L && totalMs > 0L) {
            endAt = System.currentTimeMillis() + totalMs;
        }
        pausedRemain = -1L;
        paused = false;
        setPauseVisual();
        startTicking();
        return START_NOT_STICKY;
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CHANNEL_ID) == null) {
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
            if (Build.VERSION.SDK_INT >= 23) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            b.setContentIntent(PendingIntent.getActivity(this, 0, open, flags));
        } catch (Exception ignored) {
        }
        return b.build();
    }

    private int dp(int value) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, value, getResources().getDisplayMetrics());
    }

    private GradientDrawable rounded(int color, int radiusDp, int strokeColor, int strokeDp) {
        GradientDrawable d = new GradientDrawable();
        d.setColor(color);
        d.setCornerRadius(dp(radiusDp));
        if (strokeDp > 0) {
            d.setStroke(dp(strokeDp), strokeColor);
        }
        return d;
    }

    private GradientDrawable panel() {
        GradientDrawable d = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{0xF20A0E0B, 0xF216211C});
        d.setCornerRadius(dp(26));
        d.setStroke(dp(1), 0x66D9C88C);
        return d;
    }

    private TextView label(String text, int sizeSp, int color, boolean bold) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setTextSize(sizeSp);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER);
        if (bold) {
            t.setTypeface(t.getTypeface(), android.graphics.Typeface.BOLD);
        }
        return t;
    }

    // ---- the three looks ----

    private void rebuild() {
        removeOverlay();
        style = styleOf(this);
        addOverlay();
        updateTime();
    }

    private void removeOverlay() {
        try {
            if (windowManager != null && overlay != null) {
                windowManager.removeView(overlay);
            }
        } catch (Exception ignored) {
        }
        overlay = null;
        ring = null;
        bar = null;
        timeView = null;
        pauseGlyph = null;
        pauseLabel = null;
    }

    private void addOverlay() {
        try {
            windowManager = (WindowManager) getSystemService(Context.WINDOW_SERVICE);
            if (windowManager == null) {
                stopSelf();
                return;
            }
            if (STYLE_BUBBLE.equals(style)) {
                overlay = buildBubble();
            } else if (STYLE_CARD.equals(style)) {
                overlay = buildCard();
            } else {
                overlay = buildCapsule();
            }
            overlay.setTag(style);
            overlay.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);

            int type = Build.VERSION.SDK_INT >= 26
                    ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                    : WindowManager.LayoutParams.TYPE_PHONE;
            params = new WindowManager.LayoutParams(
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    type,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                    PixelFormat.TRANSLUCENT);
            params.gravity = Gravity.TOP | Gravity.START;
            params.x = dp(12);
            params.y = dp(96);

            attachDrag(overlay);
            windowManager.addView(overlay, params);
            updateTime();
        } catch (Exception e) {
            stopSelf();
        }
    }

    private View buildBubble() {
        FrameLayout wrap = new FrameLayout(this);
        FrameLayout.LayoutParams wl = new FrameLayout.LayoutParams(dp(112), dp(112));
        wrap.setLayoutParams(wl);

        ring = new RingView(this);
        ring.setTextInside(true);
        FrameLayout.LayoutParams rl = new FrameLayout.LayoutParams(dp(112), dp(112));
        wrap.addView(ring, rl);

        timeView = label("00:00", 20, TEXT, true);
        FrameLayout.LayoutParams tl = new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER);
        wrap.addView(timeView, tl);

        TextView pause = label("\u23F8", 16, 0xFF12180F, true);
        pause.setBackground(rounded(GOLD, 22, 0, 0));
        FrameLayout.LayoutParams pl = new FrameLayout.LayoutParams(dp(34), dp(34),
                Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        pl.bottomMargin = -dp(4);
        pause.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                togglePause();
            }
        });
        wrap.addView(pause, pl);
        pauseGlyph = pause;
        return wrap;
    }

    private View buildCapsule() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.HORIZONTAL);
        box.setGravity(Gravity.CENTER_VERTICAL);
        box.setBackground(panel());
        box.setPadding(dp(10), dp(8), dp(10), dp(8));

        // RTL: first child sits on the right, which is where the render puts pause
        pauseGlyph = label("\u23F8", 20, 0xFF12180F, true);
        pauseGlyph.setBackground(rounded(GOLD, 24, 0, 0));
        LinearLayout.LayoutParams pl = new LinearLayout.LayoutParams(dp(48), dp(48));
        pauseGlyph.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                togglePause();
            }
        });
        box.addView(pauseGlyph, pl);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER);
        timeView = label("00:00", 22, TEXT, true);
        col.addView(timeView);
        pauseLabel = label(modeLabel(), 11, MUTED, false);
        col.addView(pauseLabel);
        LinearLayout.LayoutParams cl = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        cl.setMargins(dp(12), 0, dp(12), 0);
        box.addView(col, cl);

        bar = new BarView(this);
        LinearLayout.LayoutParams bl = new LinearLayout.LayoutParams(dp(64), dp(6));
        box.addView(bar, bl);

        final TextView more = label("\u22EF", 18, MUTED, true);
        more.setBackground(rounded(0x14FFFFFF, 18, 0x33D9C88C, 1));
        LinearLayout.LayoutParams ml = new LinearLayout.LayoutParams(dp(36), dp(36));
        ml.setMargins(dp(10), 0, 0, 0);
        box.addView(more, ml);
        more.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                showMenu(more);
            }
        });
        return box;
    }

    private View buildCard() {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(panel());
        card.setPadding(dp(14), dp(14), dp(14), dp(14));

        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        ring = new RingView(this);
        LinearLayout.LayoutParams rl = new LinearLayout.LayoutParams(dp(56), dp(56));
        row.addView(ring, rl);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setGravity(Gravity.CENTER);
        timeView = label("00:00", 24, TEXT, true);
        col.addView(timeView);
        pauseLabel = label(modeLabel(), 11, MUTED, false);
        col.addView(pauseLabel);
        LinearLayout.LayoutParams cl = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        cl.setMargins(dp(14), 0, 0, 0);
        row.addView(col, cl);
        card.addView(row);

        LinearLayout buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        LinearLayout.LayoutParams bw = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(44));
        bw.setMargins(0, dp(12), 0, 0);

        pauseGlyph = label("إيقاف مؤقت", 13, 0xFF12180F, true);
        pauseGlyph.setBackground(rounded(GOLD, 22, 0, 0));
        pauseGlyph.setPadding(dp(18), 0, dp(18), 0);
        pauseGlyph.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                togglePause();
            }
        });
        buttons.addView(pauseGlyph, bw);

        TextView zoom = label("تكبير", 13, TEXT, true);
        zoom.setBackground(rounded(0x1AFFFFFF, 22, 0x40D9C88C, 1));
        zoom.setPadding(dp(18), 0, dp(18), 0);
        zoom.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                openApp();
            }
        });
        LinearLayout.LayoutParams zw = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(44));
        zw.setMargins(0, dp(12), dp(10), 0);
        buttons.addView(zoom, zw);
        card.addView(buttons);
        return card;
    }

    private String modeLabel() {
        return "focus".equals(mode) ? "جلسة تركيز" : "استراحة";
    }

    private void showMenu(View anchor) {
        try {
            LinearLayout menu = new LinearLayout(this);
            menu.setOrientation(LinearLayout.VERTICAL);
            menu.setBackground(panel());
            menu.setPadding(dp(10), dp(6), dp(10), dp(6));
            menu.setLayoutDirection(View.LAYOUT_DIRECTION_RTL);
            String[] items = new String[]{"إعادة", "تكبير", "إغلاق"};
            for (int i = 0; i < items.length; i++) {
                final int which = i;
                TextView t = label(items[i], 13, i == 2 ? MUTED : TEXT, false);
                t.setPadding(dp(14), dp(10), dp(14), dp(10));
                t.setOnClickListener(new View.OnClickListener() {
                    @Override
                    public void onClick(View v) {
                        if (which == 0) {
                            resetTimer();
                        } else if (which == 1) {
                            openApp();
                        } else {
                            stopSelf();
                        }
                    }
                });
                menu.addView(t);
            }
            // a second overlay window is the least surprising way to place a menu
            WindowManager.LayoutParams mp = new WindowManager.LayoutParams(
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    WindowManager.LayoutParams.WRAP_CONTENT,
                    Build.VERSION.SDK_INT >= 26 ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY : WindowManager.LayoutParams.TYPE_PHONE,
                    WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
                    PixelFormat.TRANSLUCENT);
            mp.gravity = Gravity.TOP | Gravity.START;
            mp.x = params.x + dp(8);
            mp.y = params.y + dp(64);
            final View m = menu;
            windowManager.addView(m, mp);
            handler.postDelayed(new Runnable() {
                @Override
                public void run() {
                    try {
                        windowManager.removeView(m);
                    } catch (Exception ignored) {
                    }
                }
            }, 4000);
        } catch (Exception ignored) {
        }
    }

    private void openApp() {
        try {
            Intent open = new Intent(this, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(open);
        } catch (Exception ignored) {
        }
    }

    private void attachDrag(final View root) {
        root.setOnTouchListener(new View.OnTouchListener() {
            float downX, downY;
            int startX, startY;
            boolean moved;

            @Override
            public boolean onTouch(View v, MotionEvent e) {
                if (params == null) {
                    return false;
                }
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        downX = e.getRawX();
                        downY = e.getRawY();
                        startX = params.x;
                        startY = params.y;
                        moved = false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        float dx = e.getRawX() - downX;
                        float dy = e.getRawY() - downY;
                        if (Math.abs(dx) > dp(4) || Math.abs(dy) > dp(4)) {
                            moved = true;
                        }
                        params.x = startX + (int) dx;
                        params.y = startY + (int) dy;
                        try {
                            windowManager.updateViewLayout(root, params);
                        } catch (Exception ignored) {
                        }
                        return true;
                    case MotionEvent.ACTION_UP:
                        if (!moved) {
                            // a tap on the body opens the app; the buttons take their own taps
                            openApp();
                        }
                        return true;
                }
                return false;
            }
        });
        root.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                stopSelf();
                return true;
            }
        });
    }

    private void startTicking() {
        stopTicking();
        ticker = new Runnable() {
            @Override
            public void run() {
                updateTime();
                if (handler != null) {
                    handler.postDelayed(this, 500);
                }
            }
        };
        if (handler != null) {
            handler.post(ticker);
        }
    }

    private void stopTicking() {
        if (handler != null && ticker != null) {
            handler.removeCallbacks(ticker);
        }
        ticker = null;
    }

    private long remain() {
        long remain = pausedRemain >= 0L ? pausedRemain : (endAt - System.currentTimeMillis());
        return remain < 0L ? 0L : remain;
    }

    private float fraction() {
        if (totalMs <= 0L) {
            return 0f;
        }
        float done = 1f - ((float) remain() / (float) totalMs);
        if (done < 0f) {
            done = 0f;
        }
        if (done > 1f) {
            done = 1f;
        }
        return done;
    }

    private void updateTime() {
        long remain = remain();
        String text = (remain <= 0L && pausedRemain < 0L) ? "خلصت" : fmt(remain);
        if (timeView != null) {
            timeView.setText(text);
        }
        if (ring != null) {
            ring.setProgress(fraction());
            ring.setText(text);
        }
        if (bar != null) {
            bar.setProgress(fraction());
        }
        if (remain <= 0L && pausedRemain < 0L) {
            stopTicking();
        }
    }

    private String fmt(long ms) {
        long total = ms / 1000L;
        long m = total / 60L;
        long s = total % 60L;
        return (m < 10L ? "0" : "") + m + ":" + (s < 10L ? "0" : "") + s;
    }

    private void setPauseVisual() {
        String glyph = paused ? "\u25B6" : "\u23F8";
        if (pauseGlyph != null) {
            pauseGlyph.setText(STYLE_CARD.equals(style) ? (paused ? "استكمال" : "إيقاف مؤقت") : glyph);
        }
        if (pauseLabel != null) {
            pauseLabel.setText(modeLabel());
        }
    }

    private void togglePause() {
        if (pausedRemain >= 0L) {
            endAt = System.currentTimeMillis() + pausedRemain;
            pausedRemain = -1L;
            paused = false;
            setPauseVisual();
            startTicking();
        } else {
            pausedRemain = Math.max(0L, endAt - System.currentTimeMillis());
            paused = true;
            setPauseVisual();
            stopTicking();
            updateTime();
        }
    }

    private void resetTimer() {
        if (totalMs > 0L) {
            endAt = System.currentTimeMillis() + totalMs;
        }
        pausedRemain = -1L;
        paused = false;
        setPauseVisual();
        startTicking();
        updateTime();
    }

    @Override
    public void onDestroy() {
        running = false;
        stopTicking();
        removeOverlay();
        super.onDestroy();
    }

    // ---- drawing: the gold ring and the thin progress bar ----

    static class RingView extends View {
        private final Paint track = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint arc = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF box = new RectF();
        private float progress = 0f;
        private String inside = "";
        private boolean textInside = false;

        RingView(Context ctx) {
            super(ctx);
            track.setStyle(Paint.Style.STROKE);
            track.setStrokeWidth(ctx.getResources().getDisplayMetrics().density * 3f);
            track.setColor(0xFF1C2A22);
            arc.setStyle(Paint.Style.STROKE);
            arc.setStrokeWidth(ctx.getResources().getDisplayMetrics().density * 3f);
            arc.setColor(GOLD);
            arc.setStrokeCap(Paint.Cap.ROUND);
            text.setColor(TEXT);
            text.setTextAlign(Paint.Align.CENTER);
            text.setTextSize(ctx.getResources().getDisplayMetrics().scaledDensity * 18f);
            text.setFakeBoldText(true);
        }

        void setTextInside(boolean v) {
            textInside = v;
        }

        void setText(String s) {
            inside = s == null ? "" : s;
            invalidate();
        }

        void setProgress(float p) {
            progress = p;
            invalidate();
        }

        @Override
        protected void onDraw(Canvas canvas) {
            float inset = getWidth() * 0.06f + 2f;
            box.set(inset, inset, getWidth() - inset, getHeight() - inset);
            canvas.drawArc(box, 0f, 360f, false, track);
            canvas.drawArc(box, -90f, 360f * progress, false, arc);
            if (textInside) {
                float cy = getHeight() / 2f - (text.descent() + text.ascent()) / 2f;
                canvas.drawText(inside, getWidth() / 2f, cy, text);
            }
        }
    }

    static class BarView extends View {
        private final Paint track = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Paint fill = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final RectF box = new RectF();
        private float progress = 0f;

        BarView(Context ctx) {
            super(ctx);
            track.setColor(0xFF1C2A22);
            fill.setColor(GOLD);
        }

        void setProgress(float p) {
            progress = p;
            invalidate();
        }

        @Override
        protected void onDraw(Canvas canvas) {
            float h = getHeight();
            float r = h / 2f;
            box.set(0f, 0f, getWidth(), h);
            canvas.drawRoundRect(box, r, r, track);
            float w = getWidth() * progress;
            if (w < h && progress > 0f) {
                w = h;
            }
            box.set(0f, 0f, w, h);
            canvas.drawRoundRect(box, r, r, fill);
        }
    }
}
