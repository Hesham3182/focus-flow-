package com.hesham.focusflow;

import android.Manifest;
import android.content.ContentResolver;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.MediaStore;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.PermissionState;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.util.HashMap;
import java.util.Map;

// v121: the phone's own music and video, read straight from MediaStore, plus a
// loopback server so the WebView can actually play a content:// file.
@CapacitorPlugin(name = "FFMedia", permissions = {
        @Permission(alias = "media", strings = {
                Manifest.permission.READ_MEDIA_AUDIO,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.READ_EXTERNAL_STORAGE
        })
})
public class MediaPlugin extends Plugin {

    private static ServerSocket server;
    private static int port = 0;
    private static final Map<String, Uri> served = new HashMap<String, Uri>();
    private String lastErr = "";

    // v127: each permission is checked on its own, by Android version. The alias
    // holds READ_EXTERNAL_STORAGE too, and on Android 13+ that permission can never
    // be granted to a targetSdk 33 app, so getPermissionState(alias) stayed DENIED
    // even after the user allowed music and videos - the page then stopped at
    // "permission needed" and never ran the query.
    private boolean granted(String permission) {
        try {
            return getContext().checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean audioOk() {
        return Build.VERSION.SDK_INT >= 33
                ? granted(Manifest.permission.READ_MEDIA_AUDIO)
                : granted(Manifest.permission.READ_EXTERNAL_STORAGE);
    }

    private boolean videoOk() {
        return Build.VERSION.SDK_INT >= 33
                ? granted(Manifest.permission.READ_MEDIA_VIDEO)
                : granted(Manifest.permission.READ_EXTERNAL_STORAGE);
    }

    private JSObject accessState() {
        JSObject ret = new JSObject();
        boolean a = audioOk(), v = videoOk();
        ret.put("granted", a || v);
        ret.put("audio", a);
        ret.put("video", v);
        ret.put("sdk", Build.VERSION.SDK_INT);
        return ret;
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        if (audioOk() || videoOk()) {
            call.resolve(accessState());
            return;
        }
        requestPermissionForAlias("media", call, "mediaPerms");
    }

    @PermissionCallback
    private void mediaPerms(PluginCall call) {
        call.resolve(accessState());
    }

    // v127: the query runs off the main thread. A big library on the main thread is
    // where an empty list or a frozen screen comes from.
    @PluginMethod
    public void list(final PluginCall call) {
        final ContentResolver cr = getContext().getContentResolver();
        Thread t = new Thread(new Runnable() {
            @Override
            public void run() {
                JSObject ret = new JSObject();
                try {
                    JSArray out = new JSArray();
                    lastErr = "";
                    collect(cr, out, MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, true);
                    collect(cr, out, MediaStore.Video.Media.EXTERNAL_CONTENT_URI, false);
                    ret.put("items", out);
                    ret.put("count", out.length());
                } catch (Exception e) {
                    ret.put("items", new JSArray());
                    ret.put("count", 0);
                    lastErr = e.getClass().getSimpleName() + " " + e.getMessage();
                }
                ret.put("err", lastErr);
                ret.put("audio", audioOk());
                ret.put("video", videoOk());
                ret.put("sdk", Build.VERSION.SDK_INT);
                call.resolve(ret);
            }
        });
        t.setDaemon(true);
        t.start();
    }

    private void collect(ContentResolver cr, JSArray out, Uri base, boolean audio) {
        String[] cols;
        if (audio) {
            cols = new String[]{MediaStore.Audio.Media._ID, MediaStore.Audio.Media.DISPLAY_NAME,
                    MediaStore.Audio.Media.ARTIST, MediaStore.Audio.Media.DURATION, MediaStore.Audio.Media.MIME_TYPE,
                    MediaStore.Audio.Media.IS_MUSIC};
        } else {
            cols = new String[]{MediaStore.Video.Media._ID, MediaStore.Video.Media.DISPLAY_NAME,
                    MediaStore.Video.Media.DURATION, MediaStore.Video.Media.MIME_TYPE};
        }
        Cursor c = null;
        try {
            c = cr.query(base, cols, null, null, null);
            if (c == null) return;
            int idCol = c.getColumnIndex(cols[0]);
            int nameCol = c.getColumnIndex(cols[1]);
            int artCol = audio ? c.getColumnIndex(cols[2]) : -1;
            int durCol = c.getColumnIndex(cols[audio ? 3 : 2]);
            int mimeCol = c.getColumnIndex(cols[audio ? 4 : 3]);
            int musCol = audio ? c.getColumnIndex(MediaStore.Audio.Media.IS_MUSIC) : -1;
            int n = 0;
            while (c.moveToNext() && n < 800) {
                JSObject item = new JSObject();
                item.put("id", c.getLong(idCol));
                item.put("kind", audio ? "audio" : "video");
                item.put("name", nameCol >= 0 ? String.valueOf(c.getString(nameCol)) : "");
                item.put("artist", artCol >= 0 ? String.valueOf(c.getString(artCol)) : "");
                item.put("duration", durCol >= 0 ? c.getLong(durCol) : 0);
                item.put("mime", mimeCol >= 0 ? String.valueOf(c.getString(mimeCol)) : "");
                // v132: IS_MUSIC tells songs apart from recordings, so the card can
                // show them in two sections instead of one mixed list.
                item.put("music", musCol >= 0 && c.getInt(musCol) == 1);
                out.put(item);
                n++;
            }
        } catch (Exception e) {
            // a provider that refuses the query must not break the whole list, but the
            // reason has to reach the page: an empty list with no reason is useless.
            lastErr = (audio ? "audio: " : "video: ") + e.getClass().getSimpleName() + " " + e.getMessage();
        } finally {
            if (c != null) { try { c.close(); } catch (Exception e) {} }
        }
    }

    // The WebView cannot load content:// URIs, so the file is streamed from a tiny
    // server on 127.0.0.1. Range is honoured, which is what lets a video seek.
    // A share hands us a content:// URI the app is allowed to read. The WebView cannot
    // open it, so it goes through the same loopback server.
    @PluginMethod
    public void serve(PluginCall call) {
        String raw = call.getString("uri");
        if (raw == null || !raw.startsWith("content://")) { call.reject("bad uri"); return; }
        try {
            startServer();
            if (port == 0) { call.reject("no server"); return; }
            // v132: a content:// URI handed over by another app stops being readable
            // once the grant goes away (a restart is enough). The bytes are copied into
            // the app's cache the first time and served from there after that, so a
            // shared song still plays tomorrow.
            String key = "share-" + Math.abs(raw.hashCode());
            Uri use = Uri.parse(raw);
            java.io.File cached = new java.io.File(getContext().getCacheDir(), key + ".bin");
            try {
                if (!cached.exists() || cached.length() == 0) {
                    InputStream src = getContext().getContentResolver().openInputStream(Uri.parse(raw));
                    if (src != null) {
                        OutputStream dst = new java.io.FileOutputStream(cached);
                        byte[] buf = new byte[64 * 1024];
                        int n;
                        while ((n = src.read(buf)) > 0) { dst.write(buf, 0, n); }
                        try { dst.close(); } catch (Exception e) {}
                        try { src.close(); } catch (Exception e) {}
                    }
                }
                if (cached.exists() && cached.length() > 0) use = Uri.fromFile(cached);
            } catch (Exception e) {
                lastErr = "share copy: " + e.getClass().getSimpleName();
            }
            served.put(key, use);
            JSObject ret = new JSObject();
            ret.put("url", "http://127.0.0.1:" + port + "/m/" + key);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("serve failed: " + e.getMessage());
        }
    }

    @PluginMethod
    public void open(PluginCall call) {
        Long id = call.getLong("id");
        String kind = call.getString("kind", "audio");
        if (id == null) { call.reject("missing id"); return; }
        Uri uri;
        if ("video".equals(kind)) {
            uri = Uri.withAppendedPath(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, String.valueOf(id));
        } else {
            uri = Uri.withAppendedPath(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, String.valueOf(id));
        }
        try {
            startServer();
            if (port == 0) { call.reject("no server"); return; }
            String key = kind + "-" + id;
            served.put(key, uri);
            JSObject ret = new JSObject();
            ret.put("url", "http://127.0.0.1:" + port + "/m/" + key);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("open failed: " + e.getMessage());
        }
    }

    private synchronized void startServer() throws Exception {
        if (server != null && !server.isClosed()) return;
        server = new ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"));
        port = server.getLocalPort();
        Thread t = new Thread(new Runnable() {
            @Override
            public void run() {
                while (server != null && !server.isClosed()) {
                    try {
                        final Socket s = server.accept();
                        Thread h = new Thread(new Runnable() {
                            @Override
                            public void run() { handle(s); }
                        });
                        h.setDaemon(true);
                        h.start();
                    } catch (Exception e) {
                        return;
                    }
                }
            }
        });
        t.setDaemon(true);
        t.start();
    }

    private void handle(Socket s) {
        try {
            InputStream in = s.getInputStream();
            StringBuilder head = new StringBuilder();
            int b, guard = 0;
            while ((b = in.read()) != -1 && guard++ < 4096) {
                head.append((char) b);
                if (head.length() >= 4 && head.substring(head.length() - 4).equals("\r\n\r\n")) break;
            }
            String req = head.toString();
            String line = req.split("\r\n")[0];
            String path = "";
            if (line.startsWith("GET ")) {
                String[] parts = line.split(" ");
                if (parts.length > 1) path = parts[1];
            }
            String range = "";
            for (String h : req.split("\r\n")) {
                if (h.toLowerCase().startsWith("range:")) range = h.substring(6).trim();
            }
            String key = path.startsWith("/m/") ? path.substring(3) : "";
            int q = key.indexOf('?');
            if (q >= 0) key = key.substring(0, q);
            Uri uri = served.get(key);
            OutputStream out = s.getOutputStream();
            if (uri == null) {
                out.write("HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n".getBytes());
                out.flush(); s.close(); return;
            }
            ContentResolver cr = getContext().getContentResolver();
            long total = -1;
            try {
                android.content.res.AssetFileDescriptor fd = cr.openAssetFileDescriptor(uri, "r");
                if (fd != null) { total = fd.getLength(); fd.close(); }
            } catch (Exception e) {}
            long start = 0, end = total > 0 ? total - 1 : -1;
            boolean partial = false;
            if (range.startsWith("bytes=")) {
                try {
                    String r = range.substring(6);
                    String a = r, bb = "";
                    int dash = r.indexOf('-');
                    if (dash >= 0) { a = r.substring(0, dash); bb = r.substring(dash + 1); }
                    if (!a.isEmpty()) start = Long.parseLong(a);
                    if (!bb.isEmpty()) end = Long.parseLong(bb);
                    partial = true;
                } catch (Exception e) {}
            }
            if (total > 0 && (end < 0 || end >= total)) end = total - 1;
            if (start < 0) start = 0;
            long len = (end >= 0 ? end - start + 1 : -1);
            StringBuilder h = new StringBuilder();
            if (partial && total > 0) {
                h.append("HTTP/1.1 206 Partial Content\r\n");
                h.append("Content-Range: bytes ").append(start).append('-').append(end).append('/').append(total).append("\r\n");
            } else {
                h.append("HTTP/1.1 200 OK\r\n");
            }
            h.append("Content-Type: ").append(guessType(uri)).append("\r\n");
            if (len >= 0) h.append("Content-Length: ").append(len).append("\r\n");
            h.append("Accept-Ranges: bytes\r\n");
            h.append("Access-Control-Allow-Origin: *\r\n");
            h.append("Connection: close\r\n\r\n");
            out.write(h.toString().getBytes());
            InputStream file = cr.openInputStream(uri);
            if (file != null) {
                if (start > 0) { try { file.skip(start); } catch (Exception e) {} }
                byte[] buf = new byte[64 * 1024];
                long left = len;
                int n;
                while ((n = file.read(buf)) > 0) {
                    if (left > 0 && n > left) n = (int) left;
                    out.write(buf, 0, n);
                    if (left > 0) { left -= n; if (left <= 0) break; }
                }
                try { file.close(); } catch (Exception e) {}
            }
            out.flush();
            s.close();
        } catch (Exception e) {
            try { s.close(); } catch (Exception x) {}
        }
    }

    private String guessType(Uri uri) {
        try {
            String t = getContext().getContentResolver().getType(uri);
            if (t != null && !t.isEmpty()) return t;
        } catch (Exception e) {}
        return "application/octet-stream";
    }
}
