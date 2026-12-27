package com.hesham.focusflow;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Calendar;

/**
 * Owns the adhan alarms. Android holds them: exact AlarmManager alarms that wake
 * a receiver, which posts the notification and starts the adhan player itself.
 * Nothing in the page is in the loop when one fires.
 */
@CapacitorPlugin(name = "PrayerAlarms")
public class PrayerAlarmsPlugin extends Plugin {

    static final String PREFS = "ff_prayer_alarms";
    static final String KEY = "alarms";
    static final String ACTION = "com.hesham.focusflow.ADHAN";

    // Every id this app can have armed. Cancelling the whole range means an alarm
    // can never survive because the stored list was lost or rewritten.
    static final int ID_MIN = 2000;
    static final int ID_MAX = 2099;
    static final int TEST_ID = 2999;

    @PluginMethod
    public void version(PluginCall call) {
        JSObject r = new JSObject();
        r.put("version", "2.1");
        call.resolve(r);
    }

    @PluginMethod
    public void exactState(PluginCall call) {
        JSObject r = new JSObject();
        r.put("allowed", canExact(getContext()));
        r.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(r);
    }

    static boolean canExact(Context ctx) {
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
                return am != null && am.canScheduleExactAlarms();
            }
        } catch (Exception ignored) {
        }
        return true;
    }

    @PluginMethod
    public void batteryState(PluginCall call) {
        JSObject r = new JSObject();
        boolean exempt = true;
        try {
            if (Build.VERSION.SDK_INT >= 23) {
                PowerManager pm = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
                exempt = pm != null && pm.isIgnoringBatteryOptimizations(getContext().getPackageName());
            }
        } catch (Exception e) {
            exempt = false;
        }
        r.put("exempt", exempt);
        call.resolve(r);
    }

    @PluginMethod
    public void requestBatteryExemption(PluginCall call) {
        try {
            Intent i;
            if (Build.VERSION.SDK_INT >= 23) {
                i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                        Uri.parse("package:" + getContext().getPackageName()));
            } else {
                i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getContext().getPackageName()));
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("battery: " + e.getMessage());
        }
    }

    static boolean batteryExempt(Context ctx) {
        try {
            if (Build.VERSION.SDK_INT >= 23) {
                PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
                return pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
            }
        } catch (Exception ignored) {
        }
        return true;
    }

    /**
     * Ask for the exact-alarm permission instead of only reporting it. Without
     * it every alarm is inexact and the system is free to hold it back for
     * minutes, which is what makes a prayer "sometimes" not ring.
     */
    @PluginMethod
    public void requestExact(PluginCall call) {
        JSObject r = new JSObject();
        boolean allowed = canExact(getContext());
        if (!allowed && Build.VERSION.SDK_INT >= 31) {
            try {
                Intent i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:" + getContext().getPackageName()));
                i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i);
            } catch (Exception e) {
                try {
                    Intent i2 = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                    i2.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(i2);
                } catch (Exception ignored) {
                }
            }
        }
        r.put("allowed", allowed);
        r.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(r);
    }

    /** Everything the page needs to tell him which single setting is missing. */
    @PluginMethod
    public void deviceInfo(PluginCall call) {
        JSObject r = new JSObject();
        Context ctx = getContext();
        r.put("manufacturer", String.valueOf(Build.MANUFACTURER));
        r.put("brand", String.valueOf(Build.BRAND));
        r.put("model", String.valueOf(Build.MODEL));
        r.put("sdk", Build.VERSION.SDK_INT);
        r.put("exact", canExact(ctx));
        r.put("battery", batteryExempt(ctx));
        r.put("armed", countArmed(ctx, load(ctx)));
        r.put("stored", load(ctx).length());
        r.put("lastArmed", prefs(ctx).getLong("lastArmed", 0L));
        r.put("now", System.currentTimeMillis());
        call.resolve(r);
    }

    /**
     * The vendor screen that decides whether a killed app is allowed to come
     * back. Xiaomi, Huawei, Oppo, vivo, Samsung and Transsion phones each hide
     * it somewhere different, and without it the alarm set is dropped silently.
     */
    @PluginMethod
    public void openOemSettings(PluginCall call) {
        String m = String.valueOf(Build.MANUFACTURER).toLowerCase();
        String[][] map = {
            {"xiaomi", "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
            {"redmi", "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
            {"poco", "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
            {"huawei", "com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
            {"honor", "com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
            {"oppo", "com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
            {"realme", "com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
            {"oneplus", "com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"},
            {"vivo", "com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
            {"iqoo", "com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
            {"samsung", "com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"},
            {"infinix", "com.transsion.phonemaster", "com.transsion.phonemaster.ui.autostart.AutoStartActivity"},
            {"tecno", "com.transsion.phonemaster", "com.transsion.phonemaster.ui.autostart.AutoStartActivity"},
            {"itel", "com.transsion.phonemaster", "com.transsion.phonemaster.ui.autostart.AutoStartActivity"}
        };
        boolean opened = false;
        for (int i = 0; i < map.length; i++) {
            if (m.contains(map[i][0])) {
                try {
                    Intent i2 = new Intent();
                    i2.setComponent(new ComponentName(map[i][1], map[i][2]));
                    i2.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    getContext().startActivity(i2);
                    opened = true;
                } catch (Exception ignored) {
                }
                break;
            }
        }
        if (!opened) {
            try {
                Intent i3 = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getContext().getPackageName()));
                i3.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(i3);
                opened = true;
            } catch (Exception ignored) {
            }
        }
        JSObject r = new JSObject();
        r.put("opened", opened);
        r.put("manufacturer", String.valueOf(Build.MANUFACTURER));
        call.resolve(r);
    }

    /** Put the whole stored set back now and say what is armed afterwards. */
    @PluginMethod
    public void rearmNow(PluginCall call) {
        rearm(getContext());
        JSObject r = new JSObject();
        r.put("armed", countArmed(getContext(), load(getContext())));
        r.put("exact", canExact(getContext()));
        r.put("battery", batteryExempt(getContext()));
        r.put("lastArmed", prefs(getContext()).getLong("lastArmed", 0L));
        call.resolve(r);
    }

    /**
     * A six-hour heartbeat inside AlarmManager. Even if the phone kills the app
     * and drops the set, this one alarm wakes the receiver and the whole set is
     * put back without him opening anything.
     */
    static final int WATCHDOG_ID = 2998;

    static void ensureWatchdog(Context ctx) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) {
                return;
            }
            Intent i = new Intent(ctx, AdhanReceiver.class);
            i.setAction(ACTION);
            i.putExtra("kind", "watchdog");
            int flags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pi = PendingIntent.getBroadcast(ctx, WATCHDOG_ID, i, flags);
            long at = System.currentTimeMillis() + 6L * 3600L * 1000L;
            if (Build.VERSION.SDK_INT >= 23) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (Exception ignored) {
        }
    }

    /**
     * Replace the whole alarm set. Each alarm may carry the local wall clock
     * (y/mo/d/hh/mm) next to the epoch, so a timezone or clock change can put it
     * back on the same wall-clock time instead of the same absolute instant.
     */
    @PluginMethod
    public void schedule(PluginCall call) {
        JSArray alarms = call.getArray("alarms");
        try {
            cancelAllKnown(getContext());
            JSONArray keep = new JSONArray();
            long now = System.currentTimeMillis();
            if (alarms != null) {
                for (int i = 0; i < alarms.length(); i++) {
                    JSONObject o = alarms.getJSONObject(i);
                    long at = o.optLong("at", 0L);
                    if (at <= now + 1000L) {
                        continue;
                    }
                    int id = o.optInt("id", 2000 + i);
                    String kind = o.optString("kind", "adhan");
                    String prayer = o.optString("prayer", "");
                    String place = o.optString("place", "");
                    setOne(getContext(), id, at, kind, prayer, null, place);
                    keep.put(o);
                }
            }
            save(getContext(), keep);
            prefs(getContext()).edit().putLong("lastArmed", System.currentTimeMillis()).apply();
            ensureWatchdog(getContext());
            int armed = countArmed(getContext(), keep);
            // v142: if Android did not keep a single one of them, the exact call was
            // refused silently. Put the set back with the plain call so at least a real
            // alarm exists, and report the number Android actually holds.
            if (armed == 0 && keep.length() > 0) {
                for (int i = 0; i < keep.length(); i++) {
                    try {
                        JSONObject o = keep.getJSONObject(i);
                        long at = o.optLong("at", 0L);
                        if (at <= System.currentTimeMillis() + 1000L) continue;
                        setPlain(getContext(), o.optInt("id", 2000 + i), at, o.optString("kind", "adhan"), o.optString("prayer", ""), o.optString("place", ""));
                    } catch (Exception ignored) {
                    }
                }
                armed = countArmed(getContext(), keep);
            }
            JSObject r = new JSObject();
            r.put("scheduled", keep.length());
            r.put("armed", armed);
            r.put("exact", canExact(getContext()));
            call.resolve(r);
        } catch (Exception e) {
            call.reject("schedule: " + e.getMessage());
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        try {
            cancelAllKnown(getContext());
            save(getContext(), new JSONArray());
            JSObject r = new JSObject();
            r.put("cancelled", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("cancel: " + e.getMessage());
        }
    }

    @PluginMethod
    public void list(PluginCall call) {
        JSObject r = new JSObject();
        try {
            JSONArray keep = load(getContext());
            JSArray out = new JSArray();
            long now = System.currentTimeMillis();
            for (int i = 0; i < keep.length(); i++) {
                JSONObject o = keep.getJSONObject(i);
                if (o.optLong("at", 0L) > now) {
                    out.put(o);
                }
            }
            r.put("alarms", out);
            r.put("count", out.length());
        } catch (Exception e) {
            r.put("alarms", new JSArray());
            r.put("count", 0);
        }
        call.resolve(r);
    }

    /**
     * The honest numbers, read back from AlarmManager itself: how many of our
     * alarms are actually registered right now, and when the next one fires.
     */
    @PluginMethod
    public void alarmState(PluginCall call) {
        JSObject r = new JSObject();
        try {
            JSONArray keep = load(getContext());
            long now = System.currentTimeMillis();
            int upcoming = 0;
            long next = 0;
            for (int i = 0; i < keep.length(); i++) {
                JSONObject o = keep.getJSONObject(i);
                long at = o.optLong("at", 0L);
                if (at > now) {
                    upcoming++;
                    if (next == 0 || at < next) {
                        next = at;
                    }
                }
            }
            r.put("armed", countArmed(getContext(), keep));
            r.put("upcoming", upcoming);
            r.put("next", next);
            r.put("exact", canExact(getContext()));
            r.put("sdk", Build.VERSION.SDK_INT);
            r.put("now", now);
        } catch (Exception e) {
            r.put("armed", 0);
            r.put("upcoming", 0);
            r.put("next", 0);
        }
        call.resolve(r);
    }

    /** Fire the real alarm path in N seconds, so the test proves the closed-app case. */
    @PluginMethod
    public void testAlarm(PluginCall call) {
        try {
            Integer secs = call.getInt("seconds", 15);
            String kind = call.getString("kind", "adhan");
            String prayer = call.getString("prayer", "تجربة");
            String soundPath = call.getString("soundPath", "");
            long at = System.currentTimeMillis() + Math.max(5, secs == null ? 15 : secs) * 1000L;
            setOne(getContext(), TEST_ID, at, kind, prayer, soundPath);
            JSObject r = new JSObject();
            r.put("at", at);
            r.put("id", TEST_ID);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("testAlarm: " + e.getMessage());
        }
    }

    // ---- scheduling helpers, also used by the boot receiver ----

    /**
     * Copy a recording the app holds in its own storage into a real file, so the
     * alarm service can play it with the screen off. Used for the salawat test:
     * his own recording if he set one, otherwise the sound bundled in the APK.
     */
    @PluginMethod
    public void putSound(PluginCall call) {
        try {
            String name = call.getString("name", "sound.mp3");
            String b64 = call.getString("base64", "");
            if (b64 == null || b64.isEmpty()) {
                call.reject("empty sound");
                return;
            }
            byte[] bytes = android.util.Base64.decode(b64, android.util.Base64.DEFAULT);
            java.io.File dir = new java.io.File(getContext().getFilesDir(), "sounds");
            if (!dir.exists() && !dir.mkdirs()) {
                call.reject("cannot create the sounds folder");
                return;
            }
            String safe = String.valueOf(name).replaceAll("[^A-Za-z0-9._-]", "_");
            java.io.File f = new java.io.File(dir, safe);
            java.io.FileOutputStream out = new java.io.FileOutputStream(f);
            try {
                out.write(bytes);
                out.flush();
            } finally {
                out.close();
            }
            JSObject r = new JSObject();
            r.put("path", f.getAbsolutePath());
            r.put("bytes", bytes.length);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("putSound: " + e.getMessage());
        }
    }

    static void setOne(Context ctx, int id, long at, String kind, String prayer) {
        setOne(ctx, id, at, kind, prayer, null);
    }

    static void setOne(Context ctx, int id, long at, String kind, String prayer, String sound) {
        setOne(ctx, id, at, kind, prayer, sound, null);
    }

    static void setOne(Context ctx, int id, long at, String kind, String prayer, String sound, String place) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) {
            return;
        }
        PendingIntent pi = pending(ctx, id, kind, prayer, sound, place);
        boolean exact = canExact(ctx);
        try {
            if (exact && Build.VERSION.SDK_INT >= 23) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else if (exact) {
                am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
            } else if (Build.VERSION.SDK_INT >= 23) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, at, pi);
            }
        } catch (SecurityException se) {
            // the exact-alarm permission can be revoked at any time; the inexact
            // alarm still fires, just not to the second
            try {
                if (Build.VERSION.SDK_INT >= 23) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, at, pi);
                }
            } catch (Exception ignored) {
            }
        } catch (Exception ignored) {
        }
    }

    static PendingIntent pending(Context ctx, int id, String kind, String prayer) {
        return pending(ctx, id, kind, prayer, null);
    }

    static PendingIntent pending(Context ctx, int id, String kind, String prayer, String sound) {
        return pending(ctx, id, kind, prayer, sound, null);
    }

    static PendingIntent pending(Context ctx, int id, String kind, String prayer, String sound, String place) {
        Intent i = new Intent(ctx, AdhanReceiver.class);
        i.setAction(ACTION);
        i.putExtra("id", id);
        i.putExtra("kind", kind);
        i.putExtra("prayer", prayer);
        if (sound != null && !sound.isEmpty()) {
            i.putExtra("sound", sound);
        }
        if (place != null && !place.isEmpty()) {
            i.putExtra("place", place);
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(ctx, id, i, flags);
    }

    /** Probe: does AlarmManager still hold the alarm for this id? */
    static boolean isArmed(Context ctx, int id) {
        try {
            Intent probe = new Intent(ctx, AdhanReceiver.class);
            probe.setAction(ACTION);
            int flags = PendingIntent.FLAG_NO_CREATE;
            if (Build.VERSION.SDK_INT >= 23) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            return PendingIntent.getBroadcast(ctx, id, probe, flags) != null;
        } catch (Exception e) {
            return false;
        }
    }

    static int countArmed(Context ctx, JSONArray keep) {
        int n = 0;
        long now = System.currentTimeMillis();
        for (int i = 0; i < keep.length(); i++) {
            try {
                JSONObject o = keep.getJSONObject(i);
                if (o.optLong("at", 0L) <= now) {
                    continue;
                }
                if (isArmed(ctx, o.optInt("id", 0))) {
                    n++;
                }
            } catch (Exception ignored) {
            }
        }
        return n;
    }

    static void cancelAllKnown(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) {
            return;
        }
        for (int id = ID_MIN; id <= ID_MAX; id++) {
            try {
                am.cancel(pending(ctx, id, "", ""));
            } catch (Exception ignored) {
            }
        }
        try {
            am.cancel(pending(ctx, TEST_ID, "", ""));
        } catch (Exception ignored) {
        }
    }

    static SharedPreferences prefs(Context ctx) {
        return ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static void save(Context ctx, JSONArray alarms) {
        try {
            prefs(ctx).edit().putString(KEY, alarms.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    static JSONArray load(Context ctx) {
        try {
            String s = prefs(ctx).getString(KEY, "[]");
            return new JSONArray(s == null ? "[]" : s);
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    /** Epoch for a local wall clock, in whatever timezone the phone is in now. */
    static long localEpoch(int y, int mo, int d, int hh, int mm) {
        Calendar c = Calendar.getInstance();
        c.clear();
        c.set(y, mo - 1, d, hh, mm, 0);
        return c.getTimeInMillis();
    }

    /**
     * Put the stored alarms back into AlarmManager. Called after a reboot, a
     * clock change, a timezone change and a package update. When the stored alarm
     * carries the local wall clock it is recomputed, so a phone that moved
     * timezone still rings at the prayer time on the clock he is reading.
     */
    static void rearm(Context ctx) {
        JSONArray keep = load(ctx);
        try {
            prefs(ctx).edit().putLong("lastArmed", System.currentTimeMillis()).apply();
        } catch (Exception ignored) {
        }
        ensureWatchdog(ctx);
        long now = System.currentTimeMillis();
        for (int i = 0; i < keep.length(); i++) {
            try {
                JSONObject o = keep.getJSONObject(i);
                long at = o.optLong("at", 0L);
                if (o.has("y") && o.has("mo") && o.has("d") && o.has("hh") && o.has("mm")) {
                    long recomputed = localEpoch(o.optInt("y"), o.optInt("mo"), o.optInt("d"),
                            o.optInt("hh"), o.optInt("mm"));
                    if (recomputed > now + 1000L) {
                        at = recomputed;
                        o.put("at", at);
                    }
                }
                if (at > now + 1000L) {
                    setOne(ctx, o.optInt("id", 2000 + i), at, o.optString("kind", "adhan"), o.optString("prayer", ""));
                }
            } catch (Exception ignored) {
            }
        }
        save(ctx, keep);
    }
    // v138: what the page needs to answer "why did it not ring": whether the two
    // permissions are really on, and the last alarms that actually fired.
    @PluginMethod
    public void notifState(PluginCall call) {
        JSObject r = new JSObject();
        boolean granted = true;
        try {
            if (Build.VERSION.SDK_INT >= 24) {
                granted = androidx.core.app.NotificationManagerCompat.from(getContext()).areNotificationsEnabled();
            }
        } catch (Exception e) {
            granted = true;
        }
        r.put("granted", granted);
        r.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(r);
    }

    @PluginMethod
    public void openNotifSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
            i.putExtra(Settings.EXTRA_APP_PACKAGE, getContext().getPackageName());
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve(new JSObject().put("opened", true));
        } catch (Exception e) {
            call.reject("openNotifSettings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void history(PluginCall call) {
        JSObject r = new JSObject();
        JSArray out = new JSArray();
        try {
            JSONArray arr = new JSONArray(prefs(getContext()).getString("history", "[]"));
            for (int i = 0; i < arr.length(); i++) out.put(arr.getJSONObject(i));
        } catch (Exception ignored) {
        }
        r.put("history", out);
        r.put("lastArmed", prefs(getContext()).getLong("lastArmed", 0L));
        call.resolve(r);
    }

    // Called from the receiver itself, so a firing is recorded even when the page
    // never opens again.
    static void logFire(Context ctx, String prayer, String kind) {
        try {
            JSONArray arr = new JSONArray(prefs(ctx).getString("history", "[]"));
            JSONObject o = new JSONObject();
            o.put("at", System.currentTimeMillis());
            o.put("prayer", prayer == null ? "" : prayer);
            o.put("kind", kind == null ? "" : kind);
            JSONArray next = new JSONArray();
            next.put(o);
            for (int i = 0; i < arr.length() && i < 7; i++) next.put(arr.getJSONObject(i));
            prefs(ctx).edit().putString("history", next.toString()).apply();
        } catch (Exception ignored) {
        }
    }
    /** The last resort: a plain alarm. It is not to the second, but it exists. */
    static void setPlain(Context ctx, int id, long at, String kind, String prayer, String place) {
        try {
            AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            am.set(AlarmManager.RTC_WAKEUP, at, pending(ctx, id, kind, prayer, null, place));
        } catch (Exception ignored) {
        }
    }
    // v146: breaking through Do Not Disturb needs the notification-policy access, which
    // only the user can grant from a system screen.
    @PluginMethod
    public void dndState(PluginCall call) {
        JSObject r = new JSObject();
        boolean granted = true;
        try {
            android.app.NotificationManager nm = (android.app.NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
            granted = nm != null && nm.isNotificationPolicyAccessGranted();
        } catch (Exception e) {
            granted = false;
        }
        r.put("granted", granted);
        call.resolve(r);
    }

    @PluginMethod
    public void openDndSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve(new JSObject().put("opened", true));
        } catch (Exception e) {
            call.reject("dnd: " + e.getMessage());
        }
    }
}
