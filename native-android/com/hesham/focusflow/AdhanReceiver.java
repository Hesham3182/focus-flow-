package com.hesham.focusflow;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.PowerManager;

/**
 * Woken by an exact alarm. Posts the notification here, in the receiver, so the
 * notification does not depend on a foreground service being allowed to start,
 * and only then asks the service to play the adhan. Nothing in the page runs.
 */
public class AdhanReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String kind = intent != null ? intent.getStringExtra("kind") : "adhan";
        String prayer = intent != null ? intent.getStringExtra("prayer") : "";
        String sound = intent != null ? intent.getStringExtra("sound") : "";
        String place = intent != null ? intent.getStringExtra("place") : "";
        if (place == null) {
            place = "";
        }
        if (kind == null || kind.isEmpty()) {
            kind = "adhan";
        }
        if (prayer == null) {
            prayer = "";
        }
        // the heartbeat: put the whole set back and re-arm the heartbeat
        if ("watchdog".equals(kind)) {
            try {
                PrayerAlarmsPlugin.rearm(context);
            } catch (Exception ignored) {
            }
            PrayerAlarmsPlugin.ensureWatchdog(context);
            return;
        }
        try {
            PrayerAlarmsPlugin.logFire(context, prayer, kind);
        } catch (Exception ignored) {
        }
        PowerManager.WakeLock wl = null;
        try {
            PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "focusflow:adhan");
                wl.acquire(20000L);
            }
        } catch (Exception ignored) {
        }
        // 1. the notification, always, before anything that can be refused
        boolean posted = AdhanService.postAlarm(context, kind, prayer, place);
        // 2. the sound, from the foreground service
        boolean wantSound = "adhan".equals(kind) || "fajr".equals(kind) || "salawat".equals(kind);
        if (wantSound) {
            try {
                Intent svc = new Intent(context, AdhanService.class);
                svc.putExtra("kind", kind);
                svc.putExtra("prayer", prayer);
                if (sound != null && !sound.isEmpty()) {
                    svc.putExtra("sound", sound);
                }
                if (!place.isEmpty()) {
                    svc.putExtra("place", place);
                }
                if (Build.VERSION.SDK_INT >= 26) {
                    context.startForegroundService(svc);
                } else {
                    context.startService(svc);
                }
            } catch (Exception e) {
                // Android refused the background service start: ring the sound
                // through the adhan notification channel instead.
                AdhanService.postFallback(context, kind, prayer, place);
            }
        } else if (!posted) {
            AdhanService.postFallback(context, kind, prayer, place);
        }
        if (wl != null) {
            try {
                wl.release();
            } catch (Exception ignored) {
            }
        }
    }
}
