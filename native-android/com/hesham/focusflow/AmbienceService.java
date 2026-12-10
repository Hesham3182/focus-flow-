package com.hesham.focusflow;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.IBinder;
import android.webkit.WebView;

/**
 * Holds the ambience MediaSession. The sound is still made by the page (Web Audio
 * scenes), so this service keeps the app process alive, owns the session the
 * notification shade shows, names the track and forwards the card's buttons back
 * into the page. That is what turns "لا يتم التشغيل" into the scene's name.
 */
public class AmbienceService extends Service {

    static final String CHANNEL = "ff-ambience";
    static final int NOTIF_ID = 4500;
    static final String ACTION_START = "com.hesham.focusflow.AMBIENCE_START";
    static final String ACTION_UPDATE = "com.hesham.focusflow.AMBIENCE_UPDATE";
    static final String ACTION_TOGGLE = "com.hesham.focusflow.AMBIENCE_TOGGLE";
    static final String ACTION_STOP = "com.hesham.focusflow.AMBIENCE_STOP";

    private static MediaSession session;
    private static WebView web;

    static String lastTitle = "FOCUS FLOW";
    static String lastArtist = "أمواج";
    static boolean lastPlaying = false;
    static boolean running = false;

    static void setWebView(WebView v) {
        web = v;
    }

    static void command(final String cmd) {
        final WebView v = web;
        if (v == null) {
            return;
        }
        final String js = "window.__ffAmbienceCmd && window.__ffAmbienceCmd('" + cmd + "')";
        try {
            v.post(new Runnable() {
                @Override
                public void run() {
                    try {
                        v.evaluateJavascript(js, null);
                    } catch (Exception ignored) {
                    }
                }
            });
        } catch (Exception ignored) {
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_STOP.equals(action)) {
            endSession();
            return START_NOT_STICKY;
        }
        if (ACTION_TOGGLE.equals(action)) {
            command("toggle");
            return START_STICKY;
        }
        if (intent != null) {
            String t = intent.getStringExtra("title");
            String a = intent.getStringExtra("artist");
            if (t != null && t.length() > 0) {
                lastTitle = t;
            }
            if (a != null && a.length() > 0) {
                lastArtist = a;
            }
            if (intent.hasExtra("playing")) {
                lastPlaying = intent.getBooleanExtra("playing", lastPlaying);
            }
        }
        try {
            ensureSession(this);
            startForeground(NOTIF_ID, build(this));
            updateSession();
            running = true;
        } catch (Exception e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        return START_STICKY;
    }

    private static void ensureSession(Context ctx) {
        if (session != null) {
            return;
        }
        session = new MediaSession(ctx, "focusflow-ambience");
        session.setFlags(MediaSession.FLAG_HANDLES_MEDIA_BUTTONS | MediaSession.FLAG_HANDLES_TRANSPORT_CONTROLS);
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                command("play");
            }

            @Override
            public void onPause() {
                command("pause");
            }

            @Override
            public void onStop() {
                command("stop");
            }
        });
        session.setActive(true);
    }

    private static void updateSession() {
        if (session == null) {
            return;
        }
        try {
            MediaMetadata md = new MediaMetadata.Builder()
                    .putString(MediaMetadata.METADATA_KEY_TITLE, lastTitle)
                    .putString(MediaMetadata.METADATA_KEY_ARTIST, lastArtist)
                    .putString(MediaMetadata.METADATA_KEY_ALBUM, "FOCUS FLOW")
                    .build();
            session.setMetadata(md);
            long actions = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE
                    | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_STOP;
            session.setPlaybackState(new PlaybackState.Builder()
                    .setActions(actions)
                    .setState(lastPlaying ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED,
                            PlaybackState.PLAYBACK_POSITION_UNKNOWN, lastPlaying ? 1f : 0f)
                    .build());
        } catch (Exception ignored) {
        }
    }

    private void endSession() {
        try {
            if (session != null) {
                session.setActive(false);
                session.release();
            }
        } catch (Exception ignored) {
        }
        session = null;
        running = false;
        lastPlaying = false;
        try {
            stopForeground(true);
        } catch (Exception ignored) {
        }
        stopSelf();
    }

    @Override
    public void onDestroy() {
        try {
            if (session != null) {
                session.setActive(false);
                session.release();
            }
        } catch (Exception ignored) {
        }
        session = null;
        running = false;
        super.onDestroy();
    }

    private static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) {
            return;
        }
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null || nm.getNotificationChannel(CHANNEL) != null) {
                return;
            }
            NotificationChannel ch = new NotificationChannel(CHANNEL, "الأمواج", NotificationManager.IMPORTANCE_LOW);
            ch.setSound(null, null);
            ch.setShowBadge(false);
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(ch);
        } catch (Exception ignored) {
        }
    }

    static Notification build(Context ctx) {
        ensureChannel(ctx);
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            b = new Notification.Builder(ctx, CHANNEL);
        } else {
            b = new Notification.Builder(ctx);
        }
        b.setContentTitle(lastTitle);
        b.setContentText(lastPlaying ? lastArtist + " · شغال" : lastArtist + " · متوقف");
        b.setSmallIcon(android.R.drawable.ic_media_play);
        b.setOngoing(lastPlaying);
        b.setOnlyAlertOnce(true);
        b.setVisibility(Notification.VISIBILITY_PUBLIC);
        try {
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            Intent toggle = new Intent(ctx, AmbienceService.class);
            toggle.setAction(ACTION_TOGGLE);
            PendingIntent piToggle = PendingIntent.getService(ctx, 4501, toggle, flags);
            Intent stop = new Intent(ctx, AmbienceService.class);
            stop.setAction(ACTION_STOP);
            PendingIntent piStop = PendingIntent.getService(ctx, 4502, stop, flags);
            b.addAction(new Notification.Action.Builder(
                    lastPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play,
                    lastPlaying ? "إيقاف مؤقت" : "تشغيل", piToggle).build());
            b.addAction(new Notification.Action.Builder(
                    android.R.drawable.ic_menu_close_clear_cancel, "إغلاق", piStop).build());
            Intent open = new Intent(ctx, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            b.setContentIntent(PendingIntent.getActivity(ctx, 4503, open, flags));
            if (session != null && Build.VERSION.SDK_INT >= 21) {
                Notification.MediaStyle style = new Notification.MediaStyle()
                        .setMediaSession(session.getSessionToken())
                        .setShowActionsInCompactView(0, 1);
                b.setStyle(style);
            }
        } catch (Exception ignored) {
        }
        return b.build();
    }
}
