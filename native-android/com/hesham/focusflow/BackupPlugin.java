package com.hesham.focusflow;

import android.content.ContentResolver;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Inside a WebView a blob download does nothing: there is no download handler, so
 * the backup button in the app never wrote a file. This plugin writes the backup
 * JSON into the phone's Downloads folder for real, and reads the newest one back.
 */
@CapacitorPlugin(name = "Backup")
public class BackupPlugin extends Plugin {

    private static final String PREFIX = "focus-flow-backup-";
    private static final String FOLDER = "FOCUS FLOW";

    @PluginMethod
    public void saveBackup(PluginCall call) {
        String name = call.getString("name", PREFIX + "export.json");
        String json = call.getString("json", "");
        if (json == null || json.length() == 0) {
            call.reject("the backup is empty");
            return;
        }
        try {
            byte[] bytes = json.getBytes("UTF-8");
            String where;
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver cr = getContext().getContentResolver();
                ContentValues values = new ContentValues();
                values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                values.put(MediaStore.MediaColumns.MIME_TYPE, "application/json");
                values.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER);
                Uri uri = cr.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) {
                    call.reject("could not create the file in Downloads");
                    return;
                }
                OutputStream out = cr.openOutputStream(uri);
                if (out == null) {
                    call.reject("could not open the file in Downloads");
                    return;
                }
                try {
                    out.write(bytes);
                    out.flush();
                } finally {
                    out.close();
                }
                where = Environment.DIRECTORY_DOWNLOADS + "/" + FOLDER + "/" + name;
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER);
                if (!dir.exists() && !dir.mkdirs()) {
                    call.reject("could not create the Downloads folder");
                    return;
                }
                File file = new File(dir, name);
                FileOutputStream out = new FileOutputStream(file);
                try {
                    out.write(bytes);
                    out.flush();
                } finally {
                    out.close();
                }
                where = file.getAbsolutePath();
            }
            JSObject ret = new JSObject();
            ret.put("path", where);
            ret.put("bytes", bytes.length);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("save failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void latestBackup(PluginCall call) {
        String json = null;
        String name = null;
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                ContentResolver cr = getContext().getContentResolver();
                Cursor c = cr.query(
                        MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                        new String[]{MediaStore.MediaColumns._ID, MediaStore.MediaColumns.DISPLAY_NAME},
                        MediaStore.MediaColumns.DISPLAY_NAME + " LIKE ?",
                        new String[]{PREFIX + "%"},
                        MediaStore.MediaColumns.DATE_ADDED + " DESC");
                if (c != null) {
                    try {
                        if (c.moveToFirst()) {
                            long id = c.getLong(0);
                            name = c.getString(1);
                            Uri uri = Uri.withAppendedPath(MediaStore.Downloads.EXTERNAL_CONTENT_URI, String.valueOf(id));
                            json = readAll(cr.openInputStream(uri));
                        }
                    } finally {
                        c.close();
                    }
                }
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS), FOLDER);
                File[] files = dir.listFiles();
                File best = null;
                if (files != null) {
                    for (File f : files) {
                        String n = f.getName();
                        if (!n.startsWith(PREFIX) || !n.endsWith(".json")) continue;
                        if (best == null || f.lastModified() > best.lastModified()) best = f;
                    }
                }
                if (best != null) {
                    name = best.getName();
                    json = readAll(new FileInputStream(best));
                }
            }
        } catch (Exception e) {
            call.reject("read failed: " + e.getMessage());
            return;
        }
        JSObject ret = new JSObject();
        ret.put("found", json != null && json.length() > 0);
        if (name != null) ret.put("name", name);
        if (json != null) ret.put("json", json);
        call.resolve(ret);
    }

    /**
     * A plain JSON POST that goes out from Android instead of the WebView. The
     * study assistant calls his worker with it: the page's own fetch would arrive
     * with Origin https://localhost, and it lives here because this plugin is the
     * one native plugin always loaded, so there is no extra registration to break.
     */
    @PluginMethod
    public void postJson(PluginCall call) {
        final String url = call.getString("url");
        final String body = call.getString("body", "{}");
        if (url == null || url.length() == 0) {
            call.reject("missing url");
            return;
        }
        getBridge().execute(new Runnable() {
            @Override
            public void run() {
                HttpURLConnection conn = null;
                try {
                    conn = (HttpURLConnection) new URL(url).openConnection();
                    conn.setRequestMethod("POST");
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(60000);
                    conn.setDoOutput(true);
                    conn.setRequestProperty("Content-Type", "application/json");
                    conn.setRequestProperty("Accept", "application/json");
                    byte[] out = body.getBytes("UTF-8");
                    conn.setFixedLengthStreamingMode(out.length);
                    conn.connect();
                    OutputStream os = conn.getOutputStream();
                    try {
                        os.write(out);
                        os.flush();
                    } finally {
                        os.close();
                    }
                    int code = conn.getResponseCode();
                    InputStream in = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
                    String text = readAll(in);
                    JSObject ret = new JSObject();
                    ret.put("status", code);
                    ret.put("text", text == null ? "" : text);
                    call.resolve(ret);
                } catch (Exception e) {
                    call.reject("http failed: " + e.getMessage());
                } finally {
                    if (conn != null) conn.disconnect();
                }
            }
        });
    }

    private static String readAll(InputStream in) throws Exception {
        if (in == null) return null;
        try {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
            return new String(bos.toByteArray(), "UTF-8");
        } finally {
            in.close();
        }
    }
}
