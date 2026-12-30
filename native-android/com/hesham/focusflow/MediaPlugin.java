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
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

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
    // v156: the type the loopback server answers with has to be one the WebView can
    // actually decode. The provider's own type is not always it (WhatsApp voice notes
    // come back as audio/opus, which the media pipeline will not open), so the type is
    // decided once, from the file name, and reused for every request of that file.
    private static final Map<String, String> servedType = new HashMap<String, String>();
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
                long rowId = c.getLong(idCol);
                // v156: a row without a usable id can never be opened, so it never
                // reaches the page. Showing it was what put dead play buttons on screen.
                if (rowId <= 0) continue;
                String rowName = nameCol >= 0 ? String.valueOf(c.getString(nameCol)) : "";
                if ("null".equals(rowName)) rowName = "";
                JSObject item = new JSObject();
                item.put("id", rowId);
                item.put("kind", audio ? "audio" : "video");
                item.put("name", rowName);
                item.put("artist", artCol >= 0 ? String.valueOf(c.getString(artCol)) : "");
                item.put("duration", durCol >= 0 ? c.getLong(durCol) : 0);
                item.put("mime", mimeCol >= 0 ? String.valueOf(c.getString(mimeCol)) : "");
                // v132: IS_MUSIC tells songs apart from recordings, so the card can
                // show them in two sections instead of one mixed list.
                item.put("music", musCol >= 0 && c.getInt(musCol) == 1);
                // v156: say up front whether this file can play at all, and with which
                // type it will be served. A .opus is fine as audio/ogg; a .wma is not
                // something the WebView decodes, and listing it as playable is a lie.
                item.put("playable", playableName(rowName, !audio));
                item.put("playMime", mimeFor(rowName, !audio));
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
            // v156: a shared .opus was served as octet-stream (the cached copy is a
            // plain file with no type), so the WebView would not open it either.
            String t = null;
            try { t = getContext().getContentResolver().getType(Uri.parse(raw)); } catch (Exception e) {}
            if (t != null && t.length() > 0) servedType.put(key, mapType(t));
            JSObject ret = new JSObject();
            ret.put("url", "http://127.0.0.1:" + port + "/m/" + key);
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("serve failed: " + e.getMessage());
        }
    }

    // v156: the page used to hand over one thing - a numeric MediaStore id - and a row
    // whose id was missing or stale could never play: the id arrived empty, the page
    // sent it as null, and this method answered "missing id" while the row sat there
    // looking playable. The name is the thing the row always has, so the name is what
    // the lookup falls back to, and every failure now says which failure it was.
    @PluginMethod
    public void open(PluginCall call) {
        String kind = call.getString("kind", "audio");
        boolean video = "video".equals(kind);
        String name = call.getString("name", "");
        if (name == null) name = "";
        Long id = null;
        String raw = call.getString("id");
        if (raw != null) {
            try { id = Long.valueOf(raw.trim()); } catch (Exception e) { id = null; }
        }
        if (id == null) { try { id = call.getLong("id"); } catch (Exception e) { id = null; } }
        Uri uri = null;
        if (id != null && id > 0) {
            Uri byId = Uri.withAppendedPath(video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI
                    : MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, String.valueOf(id));
            if (readable(byId)) uri = byId;
        }
        if (uri == null && name.length() > 0) {
            Uri byName = findByDisplayName(name, video);
            if (byName != null && readable(byName)) uri = byName;
        }
        if (uri == null) {
            call.reject(id == null && name.length() == 0 ? "missing id" : "gone");
            return;
        }
        try {
            startServer();
            if (port == 0) { call.reject("no server"); return; }
            String key = video ? "video-" : "audio-";
            key = key + (id != null ? String.valueOf(id) : "n" + Math.abs(name.hashCode()));
            served.put(key, uri);
            servedType.put(key, mimeFor(name, video));
            JSObject ret = new JSObject();
            ret.put("url", "http://127.0.0.1:" + port + "/m/" + key);
            ret.put("mime", mimeFor(name, video));
            ret.put("playable", playableName(name, video));
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("open failed: " + e.getMessage());
        }
    }

    private boolean readable(Uri uri) {
        try {
            android.content.res.AssetFileDescriptor fd = getContext().getContentResolver().openAssetFileDescriptor(uri, "r");
            if (fd == null) return false;
            long len = fd.getLength();
            fd.close();
            return len != 0;
        } catch (Exception e) {
            return false;
        }
    }

    // A row can lose its id (an older scan, a provider that renumbered the file) but it
    // never loses its name. Same name, same kind, same file.
    private Uri findByDisplayName(String name, boolean video) {
        ContentResolver cr = getContext().getContentResolver();
        Uri base = video ? MediaStore.Video.Media.EXTERNAL_CONTENT_URI : MediaStore.Audio.Media.EXTERNAL_CONTENT_URI;
        String idCol = video ? MediaStore.Video.Media._ID : MediaStore.Audio.Media._ID;
        Cursor c = null;
        try {
            c = cr.query(base, new String[]{idCol}, MediaStore.MediaColumns.DISPLAY_NAME + " = ?", new String[]{name}, null);
            if (c != null && c.moveToFirst()) {
                return Uri.withAppendedPath(base, String.valueOf(c.getLong(0)));
            }
        } catch (Exception e) {
            lastErr = "lookup: " + e.getClass().getSimpleName();
        } finally {
            if (c != null) { try { c.close(); } catch (Exception e) {} }
        }
        return null;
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
            String ctype = servedType.get(key);
            if (ctype == null) ctype = guessType(uri);
            h.append("Content-Type: ").append(ctype).append("\r\n");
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
            if (t != null && !t.isEmpty()) return mapType(t);
        } catch (Exception e) {}
        return "application/octet-stream";
    }

    // v156: what the provider calls a file and what the WebView can open are not the
    // same thing. audio/opus is a codec name, not a container, and the media pipeline
    // refuses it; the same bytes as audio/ogg play.
    private String mapType(String t) {
        String m = t.toLowerCase(Locale.US);
        if (m.equals("audio/opus") || m.equals("audio/x-opus+ogg") || m.equals("application/ogg")
                || m.equals("audio/x-ogg") || m.equals("audio/vorbis")) return "audio/ogg";
        if (m.equals("audio/x-m4a") || m.equals("audio/m4a") || m.equals("audio/aac")) return "audio/mp4";
        if (m.equals("audio/x-wav") || m.equals("audio/wave")) return "audio/wav";
        if (m.equals("audio/x-flac")) return "audio/flac";
        return m;
    }

    private String extOf(String name) {
        if (name == null) return "";
        int dot = name.lastIndexOf('.');
        if (dot < 0 || dot == name.length() - 1) return "";
        return name.substring(dot + 1).toLowerCase(Locale.US);
    }

    private static final Set<String> AUDIO_OK = new HashSet<String>(java.util.Arrays.asList(
            "mp3", "m4a", "m4b", "aac", "wav", "flac", "ogg", "oga", "opus", "weba", "webm", "mp4", "m4v", "3gp"));
    private static final Set<String> VIDEO_OK = new HashSet<String>(java.util.Arrays.asList(
            "mp4", "m4v", "webm", "ogv"));

    private boolean playableName(String name, boolean video) {
        String e = extOf(name);
        if (e.length() == 0) return true;
        return video ? VIDEO_OK.contains(e) : AUDIO_OK.contains(e);
    }

    private String mimeFor(String name, boolean video) {
        String e = extOf(name);
        if (e.equals("mp3")) return "audio/mpeg";
        if (e.equals("m4a") || e.equals("m4b") || e.equals("aac") || e.equals("m4v")) return "audio/mp4";
        if (e.equals("wav")) return "audio/wav";
        if (e.equals("flac")) return "audio/flac";
        if (e.equals("opus") || e.equals("ogg") || e.equals("oga")) return "audio/ogg";
        if (e.equals("weba")) return "audio/webm";
        if (e.equals("webm")) return video ? "video/webm" : "audio/webm";
        if (e.equals("ogv")) return "video/ogg";
        if (e.equals("mp4")) return video ? "video/mp4" : "audio/mp4";
        if (e.equals("3gp")) return "video/3gpp";
        return video ? "video/mp4" : "audio/mpeg";
    }
}
