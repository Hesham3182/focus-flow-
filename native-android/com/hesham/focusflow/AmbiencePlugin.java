package com.hesham.focusflow;

import android.content.Intent;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * The page tells this plugin what the ambience player is doing; the service owns
 * the MediaSession and the notification card, and sends the card's play/pause
 * back into the page.
 */
@CapacitorPlugin(name = "Ambience")
public class AmbiencePlugin extends Plugin {

    private Intent intent(String action) {
        Intent i = new Intent(getContext(), AmbienceService.class);
        i.setAction(action);
        return i;
    }

    private void start(Intent i) {
        if (Build.VERSION.SDK_INT >= 26) {
            getContext().startForegroundService(i);
        } else {
            getContext().startService(i);
        }
    }

    @PluginMethod
    public void start(PluginCall call) {
        try {
            AmbienceService.setWebView(getBridge().getWebView());
            Intent i = intent(AmbienceService.ACTION_START);
            i.putExtra("title", call.getString("title", "FOCUS FLOW"));
            i.putExtra("artist", call.getString("artist", "أمواج"));
            i.putExtra("playing", call.getBoolean("playing", true));
            start(i);
            JSObject r = new JSObject();
            r.put("ok", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("ambience: " + e.getMessage());
        }
    }

    @PluginMethod
    public void update(PluginCall call) {
        try {
            AmbienceService.setWebView(getBridge().getWebView());
            Intent i = intent(AmbienceService.ACTION_UPDATE);
            String t = call.getString("title", null);
            String a = call.getString("artist", null);
            if (t != null) {
                i.putExtra("title", t);
            }
            if (a != null) {
                i.putExtra("artist", a);
            }
            i.putExtra("playing", call.getBoolean("playing", false));
            start(i);
            JSObject r = new JSObject();
            r.put("ok", true);
            call.resolve(r);
        } catch (Exception e) {
            call.reject("ambience: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        try {
            getContext().startService(intent(AmbienceService.ACTION_STOP));
        } catch (Exception ignored) {
            // the service is not running, which is the state we wanted anyway
        }
        JSObject r = new JSObject();
        r.put("ok", true);
        call.resolve(r);
    }

    @PluginMethod
    public void state(PluginCall call) {
        JSObject r = new JSObject();
        r.put("title", AmbienceService.lastTitle);
        r.put("artist", AmbienceService.lastArtist);
        r.put("playing", AmbienceService.lastPlaying);
        r.put("running", AmbienceService.running);
        call.resolve(r);
    }
}
