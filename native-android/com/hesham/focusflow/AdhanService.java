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
        try {
            createChannel();
            startForeground(NOTIF_ID, buildNotification(prayer == null ? "" : prayer));
        } catch (Exception e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        play(kind == null ? "adhan" : kind);
        return START_NOT_STICKY;
    }

    private void play(String kind) {
        try {
            int res = "fajr".equals(kind) ? R.raw.fajr : R.raw.adhan;
            stopPlayer();
            player = MediaPlayer.create(this, res);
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

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && nm.getNotificationChannel(CHANNEL) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "الأذان", NotificationManager.IMPORTANCE_LOW);
                ch.setSound(null, null);
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
        }
    }

    private Notification buildNotification(String prayer) {
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            b = new Notification.Builder(this, CHANNEL);
        } else {
            b = new Notification.Builder(this);
        }
        b.setContentTitle(prayer.isEmpty() ? "الأذان" : ("أذان " + prayer));
        b.setContentText("اضغط لإيقاف الأذان");
        b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm);
        b.setOngoing(true);
        try {
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            Intent stop = new Intent(this, AdhanService.class);
            stop.setAction(ACTION_STOP);
            b.addAction(new Notification.Action.Builder(
                    android.R.drawable.ic_media_pause, "إيقاف",
                    PendingIntent.getService(this, 4200, stop, flags)).build());
            Intent open = new Intent(this, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            b.setContentIntent(PendingIntent.getActivity(this, 4300, open, flags));
        } catch (Exception ignored) {
        }
        return b.build();
    }

    /** Used when the foreground start is refused: ring through the channel instead. */
    static void postFallback(Context ctx, String kind, String prayer) {
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) {
                return;
            }
            String chId = "ff-prayer-v2";
            if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(chId) == null) {
                NotificationChannel ch = new NotificationChannel(chId, "أوقات الصلاة", NotificationManager.IMPORTANCE_HIGH);
                String res = "fajr".equals(kind) ? "fajr" : "adhan";
                ch.setSound(Uri.parse("android.resource://" + ctx.getPackageName() + "/raw/" + res),
                        new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
                nm.createNotificationChannel(ch);
            }
            Notification.Builder b;
            if (Build.VERSION.SDK_INT >= 26) {
                b = new Notification.Builder(ctx, chId);
            } else {
                b = new Notification.Builder(ctx);
            }
            b.setContentTitle(prayer.isEmpty() ? "حان الآن موعد الصلاة 🕌" : ("حان الآن موعد صلاة " + prayer + " 🕌"));
            b.setContentText("اللهم صل وسلم على نبينا محمد");
            b.setSmallIcon(android.R.drawable.ic_lock_idle_alarm);
            b.setAutoCancel(true);
            nm.notify(4400, b.build());
        } catch (Exception ignored) {
        }
    }
}
