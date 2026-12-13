package com.hesham.focusflow;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.security.MessageDigest;

/**
 * Turns a sound the user picked into the sound of a notification that fires while
 * the app is closed.
 *
 * Android fixes a channel's sound the moment the channel is created, so a new sound
 * can only be applied by using a new channel id. This plugin keeps one channel per
 * kind of sound, named after a hash of the file, and remembers which one is current.
 * The bridge (native.js) asks for the current id and schedules the notifications on
 * that channel, so changing the sound again just moves everything to the next id.
 */
@CapacitorPlugin(name = "SoundChannel")
public class SoundChannelPlugin extends Plugin {

    static final String[] KINDS = new String[] { "focusStart", "focusEnd", "longBreak", "adhan", "salawat" };

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("ff-sound", Context.MODE_PRIVATE);
    }

    static File dir(Context c) {
        File d = new File(c.getFilesDir(), "sounds");
        if (!d.exists()) d.mkdirs();
        return d;
    }

    static String hashOf(byte[] bytes) {
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] out = md.digest(bytes);
            StringBuilder sb = new StringBuilder();
            for (int i = 0; i < 8; i++) sb.append(String.format("%02x", out[i]));
            return sb.toString();
        } catch (Exception e) {
            return String.valueOf(bytes.length);
        }
    }

    static String labelFor(String kind) {
        if ("focusEnd".equals(kind)) return "انتهاء جلسة التركيز";
        if ("focusStart".equals(kind)) return "بداية التركيز";
        if ("longBreak".equals(kind)) return "الاستراحة";
        if ("adhan".equals(kind)) return "الأذان";
        if ("salawat".equals(kind)) return "الصلاة على النبي";
        return "تنبيه";
    }

    static String currentChannel(Context c, String kind) {
        return prefs(c).getString(kind, "");
    }

    @PluginMethod
    public void channels(PluginCall call) {
        JSObject out = new JSObject();
        for (String kind : KINDS) out.put(kind, currentChannel(getContext(), kind));
        call.resolve(out);
    }

    @PluginMethod
    public void setSound(PluginCall call) {
        String kind = call.getString("kind", "focusEnd");
        String name = call.getString("name", "sound.mp3");
        String data = call.getString("data", "");
        if (data == null || data.isEmpty()) {
            call.reject("setSound: no audio data");
            return;
        }
        try {
            int comma = data.indexOf(',');
            if (data.startsWith("data:") && comma > 0) data = data.substring(comma + 1);
            byte[] bytes = Base64.decode(data, Base64.DEFAULT);
            if (bytes.length < 64) {
                call.reject("setSound: audio is empty");
                return;
            }
            String ext = "mp3";
            int dot = name == null ? -1 : name.lastIndexOf('.');
            if (dot > 0 && dot < name.length() - 1) ext = name.substring(dot + 1).toLowerCase();
            String hash = hashOf(bytes);
            File dir = dir(getContext());
            File file = new File(dir, kind + "-" + hash + "." + ext);
            if (!file.exists()) {
                FileOutputStream out = new FileOutputStream(file);
                out.write(bytes);
                out.close();
            }
            // Only the newest file for this kind is kept, so the app does not grow
            // every time he changes the sound.
            File[] all = dir.listFiles();
            if (all != null) {
                for (File old : all) {
                    if (old.getName().startsWith(kind + "-") && !old.equals(file)) {
                        try { old.delete(); } catch (Exception ignored) {}
                    }
                }
            }
            String channelId = "ff-" + kind + "-s" + hash;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null && nm.getNotificationChannel(channelId) == null) {
                    NotificationChannel ch = new NotificationChannel(channelId, labelFor(kind), NotificationManager.IMPORTANCE_HIGH);
                    ch.setDescription("صوت من جهازك");
                    ch.enableVibration(true);
                    Uri uri = Uri.parse("content://" + getContext().getPackageName() + ".sounds/" + file.getName());
                    AudioAttributes attrs = new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build();
                    ch.setSound(uri, attrs);
                    nm.createNotificationChannel(ch);
                }
            }
            prefs(getContext()).edit()
                .putString(kind, channelId)
                .putString(kind + ".file", file.getName())
                .putString(kind + ".name", name == null ? "" : name)
                .apply();
            JSObject r = new JSObject();
            r.put("channelId", channelId);
            r.put("file", file.getName());
            r.put("bytes", bytes.length);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("setSound: " + e.getMessage());
        }
    }

    @PluginMethod
    public void clearSound(PluginCall call) {
        String kind = call.getString("kind", "focusEnd");
        try {
            SharedPreferences p = prefs(getContext());
            String channelId = p.getString(kind, "");
            if (channelId != null && !channelId.isEmpty() && Build.VERSION.SDK_INT >= 26) {
                NotificationManager nm = (NotificationManager) getContext().getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) {
                    try { nm.deleteNotificationChannel(channelId); } catch (Exception ignored) {}
                }
            }
            String fileName = p.getString(kind + ".file", "");
            if (fileName != null && !fileName.isEmpty()) {
                try { new File(dir(getContext()), fileName).delete(); } catch (Exception ignored) {}
            }
            p.edit().remove(kind).remove(kind + ".file").remove(kind + ".name").apply();
            JSObject r = new JSObject();
            r.put("channelId", "");
            call.resolve(r);
        } catch (Exception e) {
            call.reject("clearSound: " + e.getMessage());
        }
    }
}
