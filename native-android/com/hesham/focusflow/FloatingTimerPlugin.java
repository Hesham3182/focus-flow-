package com.hesham.focusflow;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "FloatingTimer")
public class FloatingTimerPlugin extends Plugin {

    @PluginMethod
    public void isAllowed(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("allowed", canDraw());
        call.resolve(ret);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        try {
            Context ctx = getContext();
            Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + ctx.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("settings: " + e.getMessage());
        }
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (!canDraw()) {
            call.reject("NEED_PERMISSION");
            return;
        }
        Long endAt = call.getLong("endAt", Long.valueOf(0L));
        Long totalMs = call.getLong("totalMs", Long.valueOf(0L));
        String mode = call.getString("mode", "focus");
        Intent i = new Intent(getContext(), FloatingTimerService.class);
        i.setAction(FloatingTimerService.ACTION_START);
        i.putExtra("endAt", endAt == null ? 0L : endAt.longValue());
        i.putExtra("totalMs", totalMs == null ? 0L : totalMs.longValue());
        i.putExtra("mode", mode == null ? "focus" : mode);
        try {
            if (Build.VERSION.SDK_INT >= 26) getContext().startForegroundService(i);
            else getContext().startService(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("start: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try {
            Intent i = new Intent(getContext(), FloatingTimerService.class);
            i.setAction(FloatingTimerService.ACTION_STOP);
            getContext().startService(i);
            call.resolve();
        } catch (Exception e) {
            call.resolve();
        }
    }


    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Context ctx = getContext();
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + ctx.getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("settings: " + e.getMessage());
        }
    }


    @PluginMethod
    public void httpPost(final PluginCall call) {
        final String url = call.getString("url", "");
        final String method = call.getString("method", "POST");
        final String body = call.getString("body", null);
        final JSObject headers = call.getObject("headers", new JSObject());
        if (url == null || url.isEmpty()) {
            call.reject("url required");
            return;
        }
        new Thread(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) new URL(url).openConnection();
                    conn.setRequestMethod(method == null || method.isEmpty() ? "POST" : method);
                    conn.setConnectTimeout(15000);
                    conn.setReadTimeout(20000);
                    if (headers != null) {
                        Iterator<String> it = headers.keys();
                        while (it.hasNext()) {
                            String k = it.next();
                            conn.setRequestProperty(k, headers.getString(k));
                        }
                    }
                    if (body != null) {
                        byte[] bytes = body.getBytes("UTF-8");
                        conn.setDoOutput(true);
                        conn.setFixedLengthStreamingMode(bytes.length);
                        OutputStream os = conn.getOutputStream();
                        os.write(bytes);
                        os.close();
                    }
                    int code = conn.getResponseCode();
                    InputStream in = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    ByteArrayOutputStream bos = new ByteArrayOutputStream();
                    if (in != null) {
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
                        in.close();
                    }
                    JSObject ret = new JSObject();
                    ret.put("status", code);
                    ret.put("body", bos.toString("UTF-8"));
                    call.resolve(ret);
                } catch (Exception e) {
                    call.reject("http: " + e.getMessage());
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
        }).start();
    }

    private boolean canDraw() {
        if (Build.VERSION.SDK_INT < 23) return true;
        try {
            return Settings.canDrawOverlays(getContext());
        } catch (Exception e) {
            return false;
        }
    }

    @PluginMethod
    public void getStyle(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("style", FloatingTimerService.styleOf(getContext()));
        call.resolve(ret);
    }

    @PluginMethod
    public void setStyle(PluginCall call) {
        String s = call.getString("style", FloatingTimerService.STYLE_CAPSULE);
        if (!(FloatingTimerService.STYLE_BUBBLE.equals(s) || FloatingTimerService.STYLE_CARD.equals(s)
                || FloatingTimerService.STYLE_CAPSULE.equals(s))) {
            s = FloatingTimerService.STYLE_CAPSULE;
        }
        FloatingTimerService.prefs(getContext()).edit().putString(FloatingTimerService.KEY_STYLE, s).apply();
        if (FloatingTimerService.running) {
            try {
                Intent i = new Intent(getContext(), FloatingTimerService.class);
                i.setAction(FloatingTimerService.ACTION_RESTYLE);
                getContext().startService(i);
            } catch (Exception ignored) {
            }
        }
        JSObject ret = new JSObject();
        ret.put("style", s);
        call.resolve(ret);
    }

    @PluginMethod
    public void version(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("version", "3.6");
        call.resolve(ret);
    }

    // Android 12+ denies exact alarms by default. The JS side asks this before
    // scheduling so the panel can say the truth instead of guessing.
    @PluginMethod
    public void exactAlarmState(PluginCall call) {
        JSObject ret = new JSObject();
        boolean allowed = true;
        try {
            if (Build.VERSION.SDK_INT >= 31) {
                android.app.AlarmManager am = (android.app.AlarmManager) getContext().getSystemService(Context.ALARM_SERVICE);
                allowed = am != null && am.canScheduleExactAlarms();
            }
        } catch (Exception e) {
            allowed = false;
        }
        ret.put("allowed", allowed);
        ret.put("sdk", Build.VERSION.SDK_INT);
        call.resolve(ret);
    }

    @PluginMethod
    public void openExactAlarmSettings(PluginCall call) {
        try {
            Intent i;
            if (Build.VERSION.SDK_INT >= 31) {
                i = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, Uri.parse("package:" + getContext().getPackageName()));
            } else {
                i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("exact-alarm-settings: " + e.getMessage());
        }
    }
}
