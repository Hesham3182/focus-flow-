package com.hesham.focusflow;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;

/** Plays the adhan with the app closed, from a foreground service. */
public class AdhanService extends Service {

    static final String CHANNEL = "ff-adhan-play";
    static final String ALERT = "ff-adhan-alert-v3";
    static final int NOTIF_ID = 4100;
    static final String ACTION_STOP = "com.hesham.focusflow.ADHAN_STOP";
    private MediaPlayer player;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            stopPlayer();
            stopForeground(true);
            stopSelf();
            return START_NOT_STICKY;
        }
        String kind = intent != null ? intent.getStringExtra("kind") : "adhan";
        String prayer = intent != null ? intent.getStringExtra("prayer") : "";
        String sound = intent != null ? intent.getStringExtra("sound") : "";
        String place = intent != null ? intent.getStringExtra("place") : "";
        try {
            ensureAlertChannel(this);
            startForeground(NOTIF_ID, build(this, prayer == null ? "" : prayer, place == null ? "" : place));
        } catch (Exception e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        play(kind == null ? "adhan" : kind, sound);
        return START_NOT_STICKY;
    }

    private void play(String kind) {
        play(kind, "");
    }

    private void play(String kind, String soundPath) {
        try {
            stopPlayer();
            if (soundPath != null && !soundPath.isEmpty()) {
                // his own recording, copied out of the app's storage into a file
                player = new MediaPlayer();
                player.setDataSource(soundPath);
                player.prepare();
            } else {
                int res = "fajr".equals(kind) ? R.raw.fajr : "salawat".equals(kind) ? R.raw.salawat : R.raw.adhan;
                player = MediaPlayer.create(this, res);
            }
            if (player == null) {
                stopSelf();
                return;
            }
            player.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build());
            player.setOnCompletionListener(new MediaPlayer.OnCompletionListener() {
                @Override
                public void onCompletion(MediaPlayer mp) {
                    stopForeground(true);
                    stopSelf();
                }
            });
            player.start();
        } catch (Exception e) {
            stopSelf();
        }
    }

    private void stopPlayer() {
        try {
            if (player != null) {
                if (player.isPlaying()) {
                    player.stop();
                }
                player.release();
            }
        } catch (Exception ignored) {
        } finally {
            player = null;
        }
    }

    @Override
    public void onDestroy() {
        stopPlayer();
        super.onDestroy();
    }

    /**
     * One channel for the alarm itself: high importance so it reaches him as a
     * heads-up even with the phone idle, but with no sound of its own, because
     * the adhan is played by the service. Without this, a phone that muted the
     * old channel would swallow the alarm silently.
     */
    static void ensureAlertChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) {
            return;
        }
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null || nm.getNotificationChannel(ALERT) != null) {
                return;
            }
            NotificationChannel ch = new NotificationChannel(ALERT, "منبه الأذان", NotificationManager.IMPORTANCE_HIGH);
            ch.setSound(null, null);
            ch.enableVibration(true);
            ch.setVibrationPattern(new long[]{0, 400, 250, 400});
            ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            ch.setShowBadge(false);
            nm.createNotificationChannel(ch);
        } catch (Exception ignored) {
        }
    }

    static Notification build(Context ctx, String prayer) {
        return build(ctx, prayer, "");
    }

    static Notification build(Context ctx, String prayer, String place) {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            b = new Notification.Builder(ctx, ALERT);
        } else {
            b = new Notification.Builder(ctx);
        }
        b.setContentTitle(prayer.isEmpty() ? "حان الآن موعد الصلاة 🕌" : ("حان الآن موعد صلاة " + prayer + " 🕌"));
        b.setContentText(place == null || place.isEmpty() ? "اضغط لإيقاف الأذان" : (place + " · اضغط لإيقاف الأذان"));
        b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm);
        b.setOngoing(true);
        b.setAutoCancel(false);
        b.setCategory(Notification.CATEGORY_ALARM);
        b.setVisibility(Notification.VISIBILITY_PUBLIC);
        try {
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            Intent stop = new Intent(ctx, AdhanService.class);
            stop.setAction(ACTION_STOP);
            b.addAction(new Notification.Action.Builder(
                    android.R.drawable.ic_media_pause, "إيقاف",
                    PendingIntent.getService(ctx, 4200, stop, flags)).build());
            Intent open = new Intent(ctx, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            b.setContentIntent(PendingIntent.getActivity(ctx, 4300, open, flags));
        } catch (Exception ignored) {
        }
        return b.build();
    }

    /** Post the alarm notification from anywhere, including a receiver. */
    static boolean postAlarm(Context ctx, String kind, String prayer) {
        return postAlarm(ctx, kind, prayer, "");
    }

    static boolean postAlarm(Context ctx, String kind, String prayer, String place) {
        try {
            ensureAlertChannel(ctx);
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) {
                return false;
            }
            nm.notify(NOTIF_ID, build(ctx, prayer == null ? "" : prayer, place == null ? "" : place));
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    /** Used when the foreground start is refused: ring through the channel instead. */
    static void postFallback(Context ctx, String kind, String prayer) {
        postFallback(ctx, kind, prayer, "");
    }

    static void postFallback(Context ctx, String kind, String prayer, String place) {
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) {
                return;
            }
            // v146: the adhan and the "prayer is near" alert break through Do Not
            // Disturb; the salawat reminder does not - he asked for it the other way
            // round on purpose. A channel keeps the settings it was created with, so
            // these are new ids.
            boolean isSalawat = "salawat".equals(kind);
            String chId = "fajr".equals(kind) ? "ff-prayer-fajr-v3" : isSalawat ? "ff-salawat-alert-v2" : "ff-prayer-v3";
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(chId) == null) {
                NotificationChannel ch = new NotificationChannel(chId,
                        "fajr".equals(kind) ? "أذان الفجر" : isSalawat ? "الصلاة على النبي" : "أوقات الصلاة", NotificationManager.IMPORTANCE_HIGH);
                String res = "fajr".equals(kind) ? "fajr" : "salawat".equals(kind) ? "salawat" : "adhan";
                ch.setSound(Uri.parse("android.resource://" + ctx.getPackageName() + "/raw/" + res),
                        new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
                try { ch.setBypassDnd(!isSalawat); } catch (Exception ignored) {
                }
                nm.createNotificationChannel(ch);
            }
            Notification.Builder b;
            if (Build.VERSION.SDK_INT >= 26) {
                b = new Notification.Builder(ctx, chId);
            } else {
                b = new Notification.Builder(ctx);
            }
            b.setContentTitle(prayer.isEmpty() ? "حان الآن موعد الصلاة 🕌" : ("حان الآن موعد صلاة " + prayer + " 🕌"));
            String body = "salawat".equals(kind) ? "صلّوا على النبي ﷺ" : "اللهم صل وسلم على نبينا محمد";
            b.setContentText(place == null || place.isEmpty() ? body : (body + " · " + place));
            b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm);
            b.setAutoCancel(true);
            nm.notify(4400, b.build());
        } catch (Exception ignored) {
        }
    }
}
