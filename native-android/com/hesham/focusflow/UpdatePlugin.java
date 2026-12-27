package com.hesham.focusflow;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

// v121: download the newer APK and hand it to the Android installer. Same signing
// key on every build, so it installs over the old one without uninstalling.
@CapacitorPlugin(name = "FFUpdate")
public class UpdatePlugin extends Plugin {

    // v135: the download reports how far it got - a line in the app and an ongoing
    // notification with the percentage - instead of a silent wait.
    private static final String CHANNEL = "ff-update";
    private static final int NOTE_ID = 7351;

    private void note(int pct, String text, boolean ongoing) {
        try {
            Context ctx = getContext();
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel ch = new NotificationChannel(CHANNEL, "Update", NotificationManager.IMPORTANCE_LOW);
                ch.setShowBadge(false);
                nm.createNotificationChannel(ch);
            }
            android.app.Notification.Builder b = Build.VERSION.SDK_INT >= 26
                    ? new android.app.Notification.Builder(ctx, CHANNEL)
                    : new android.app.Notification.Builder(ctx);
            b.setSmallIcon(android.R.drawable.stat_sys_download)
                    .setContentTitle("FOCUS FLOW")
                    .setContentText(text)
                    .setOnlyAlertOnce(true);
            if (pct >= 0) b.setProgress(100, pct, false);
            if (ongoing) b.setOngoing(true);
            nm.notify(NOTE_ID, b.build());
        } catch (Exception e) {
            // no permission for notifications: the in-app line still shows progress
        }
    }

    private void push(int pct, long done, long total) {
        JSObject o = new JSObject();
        o.put("pct", pct);
        o.put("done", done);
        o.put("total", total);
        notifyListeners("progress", o);
    }

    @PluginMethod
    public void install(final PluginCall call) {
        final String url = call.getString("url");
        if (url == null || !url.startsWith("https://")) {
            call.reject("bad url");
            return;
        }
        call.resolve(new JSObject().put("started", true));
        new Thread(new Runnable() {
            @Override
            public void run() {
                File out = new File(getContext().getCacheDir(), "focus-flow-update.apk");
                HttpURLConnection c = null;
                try {
                    c = (HttpURLConnection) new URL(url).openConnection();
                    c.setConnectTimeout(15000);
                    c.setReadTimeout(60000);
                    c.setInstanceFollowRedirects(true);
                    c.connect();
                    int code = c.getResponseCode();
                    if (code != 200) { push(-1, 0, 0); note(-1, "مش قادر ينزّل التحديث", false); return; }
                    long total = c.getContentLength();
                    InputStream in = c.getInputStream();
                    FileOutputStream fos = new FileOutputStream(out);
                    byte[] buf = new byte[64 * 1024];
                    int n;
                    long done = 0;
                    int last = -1;
                    while ((n = in.read(buf)) > 0) {
                        fos.write(buf, 0, n);
                        done += n;
                        int pct = total > 0 ? (int) Math.min(100, done * 100 / total) : -1;
                        if (pct != last && (pct < 0 || pct % 2 == 0 || pct == 100)) {
                            last = pct;
                            push(pct, done, total);
                            note(pct, pct >= 0 ? (pct + "% من التحديث") : "بنزّل التحديث", true);
                        }
                    }
                    fos.flush();
                    fos.close();
                    in.close();
                    if (out.length() < 1000000) { push(-1, out.length(), total); note(-1, "الملف ناقص، جرّب تاني", false); return; }
                    push(100, out.length(), total > 0 ? total : out.length());
                    note(100, "التحديث اتنزّل، بيفتح المثبّت", false);
                    fireInstaller(out);
                } catch (Exception e) {
                    push(-1, 0, 0);
                    note(-1, "التحميل وقف: " + e.getClass().getSimpleName(), false);
                } finally {
                    try { if (c != null) c.disconnect(); } catch (Exception e) {}
                }
            }
        }).start();
    }

    private void fireInstaller(final File apk) {
        final android.app.Activity act = getActivity();
        if (act == null) return;
        act.runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    Uri uri = FileProvider.getUriForFile(act, act.getPackageName() + ".fileprovider", apk);
                    Intent i = new Intent(Intent.ACTION_VIEW);
                    i.setDataAndType(uri, "application/vnd.android.package-archive");
                    i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    act.startActivity(i);
                } catch (Exception e) {
                    // the installer refused; the download is still in the cache
                }
            }
        });
    }
    // v140: the real version of the installed APK, read from the package manager. The
    // page used a hardcoded constant that had frozen at v112, so "check for updates"
    // compared 112 against 3.7.153 and called it up to date.
    @PluginMethod
    public void info(PluginCall call) {
        JSObject r = new JSObject();
        try {
            android.content.pm.PackageInfo pi = getContext().getPackageManager()
                    .getPackageInfo(getContext().getPackageName(), 0);
            r.put("versionName", String.valueOf(pi.versionName));
            if (Build.VERSION.SDK_INT >= 28) r.put("versionCode", pi.getLongVersionCode());
            else r.put("versionCode", pi.versionCode);
        } catch (Exception e) {
            call.reject("info: " + e.getMessage());
            return;
        }
        call.resolve(r);
    }
}
