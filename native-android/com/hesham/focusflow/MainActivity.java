package com.hesham.focusflow;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FloatingTimerPlugin.class);
        registerPlugin(PrayerAlarmsPlugin.class);
        super.onCreate(savedInstanceState);
        // A stale WebView cache can keep serving an old index.html; the assets are
        // local, so clearing it on every launch costs nothing and ends the guessing.
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().clearCache(true);
            }
        } catch (Exception e) {
            // ignore
        }
    }
}
