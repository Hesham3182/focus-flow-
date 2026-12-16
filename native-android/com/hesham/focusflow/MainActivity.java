package com.hesham.focusflow;

import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebView;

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

    // v118: the back button closed the app from any page, because this is a single
    // page and there is no history to go back to. The page decides: an open sheet or
    // an inner page answers "1" and returns to the timer page; on the timer page the
    // app closes exactly as before.
    private static final String BACK_JS =
        "(function(){try{return (window.__ffBack&&window.__ffBack())?'1':'0';}catch(e){return '0';}})()";

    @Override
    public void onBackPressed() {
        WebView view = null;
        try {
            if (getBridge() != null) view = getBridge().getWebView();
        } catch (Exception e) {
            view = null;
        }
        if (view == null) {
            backToExit();
            return;
        }
        try {
            view.evaluateJavascript(BACK_JS, new ValueCallback<String>() {
                @Override
                public void onReceiveValue(String value) {
                    if (!"\"1\"".equals(value)) backToExit();
                }
            });
        } catch (Exception e) {
            backToExit();
        }
    }

    private void backToExit() {
        MainActivity.super.onBackPressed();
    }
}
