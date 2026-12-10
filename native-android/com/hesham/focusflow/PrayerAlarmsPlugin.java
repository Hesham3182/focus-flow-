package com.hesham.focusflow;

import android.app.AlarmManager;
import android.app.PendingIntent;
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

/**
 * Owns the adhan alarms. The notification plugin cannot run code when its alarm
 * fires, so the adhan itself is started from here: exact AlarmManager alarms
 * that wake a receiver, which starts the adhan player in a foreground service.
 */
@CapacitorPlugin(name = "PrayerAlarms")
public class PrayerAlarmsPlugin extends Plugin {

    static final String PREFS = "ff_prayer_alarms";
    static final String KEY = "alarms";
    static final String ACTION = "com.hesham.focusflow.ADHAN";

    @PluginMethod
    public void version(PluginCall call) {
        JSObject r = new JSObject();
        r.put("version", "1.0");
        call.resolve(r);
    }

    @PluginMethod
    public void exactState(PluginCall call) {
        JSObject r = new JSObject();
        boolean allowed = true;
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                AlarmManager am = (AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
                allowed = am != null && am.canScheduleExactAlarms();
            }
        } catch (Exception e) {
            allowed = false;
        }
        r.put("allowed", allowed);
        r.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(r);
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

    @PluginMethod
    public void schedule(PluginCall call) {
        JSArray alarms = call.getArray("alarms");
        try {
            cancelAll(getContext());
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
                    setOne(getContext(), id, at, kind, prayer);
                    keep.put(o);
                }
            }
            save(getContext(), keep);
            JSObject r = new JSObject();
            r.put("scheduled", keep.length());
            call.resolve(r);
        } catch (Exception e) {
            call.reject("schedule: " + e.getMessage());
        }
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        try {
            cancelAll(getContext());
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

    // ---- scheduling helpers, also used by the boot receiver ----

    static void setOne(Context ctx, int id, long at, String kind, String prayer) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) {
            return;
        }
        PendingIntent pi = pending(ctx, id, kind, prayer);
        try {
            boolean exact = true;
            if (Build.VERSION.SDK_INT >= 31) {
                exact = am.canScheduleExactAlarms();
            }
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
        Intent i = new Intent(ctx, AdhanReceiver.class);
        i.setAction(ACTION);
        i.putExtra("id", id);
        i.putExtra("kind", kind);
        i.putExtra("prayer", prayer);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(ctx, id, i, flags);
    }

    static void cancelAll(Context ctx) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        JSONArray keep = load(ctx);
        for (int i = 0; i < keep.length(); i++) {
            try {
                JSONObject o = keep.getJSONObject(i);
                int id = o.optInt("id", 0);
                if (id != 0 && am != null) {
                    am.cancel(pending(ctx, id, "", ""));
                }
            } catch (Exception ignored) {
            }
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

    static void rearm(Context ctx) {
        JSONArray keep = load(ctx);
        long now = System.currentTimeMillis();
        for (int i = 0; i < keep.length(); i++) {
            try {
                JSONObject o = keep.getJSONObject(i);
                long at = o.optLong("at", 0L);
                if (at > now + 1000L) {
                    setOne(ctx, o.optInt("id", 2000 + i), at, o.optString("kind", "adhan"), o.optString("prayer", ""));
                }
            } catch (Exception ignored) {
            }
        }
    }
}
