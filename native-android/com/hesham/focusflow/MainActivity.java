package com.hesham.focusflow;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebSettings;
import android.webkit.WebView;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

import java.util.ArrayList;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(FloatingTimerPlugin.class);
        registerPlugin(PrayerAlarmsPlugin.class);
        registerPlugin(MediaPlugin.class);
        registerPlugin(UpdatePlugin.class);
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
        // v123: the phone library is streamed from a server on 127.0.0.1 over plain
        // http, and the page itself is https, so the WebView refuses the media by
        // default. Nothing else in the app uses http.
        try {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            }
        } catch (Exception e) {
            // ignore
        }
        deliverShare(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        try { setIntent(intent); } catch (Exception e) {}
        deliverShare(intent);
    }

    // v120: the app accepts a share from other apps (a YouTube link, an audio link,
    // plain text). The page decides what to do with it; here we only carry it over.
    private void deliverShare(Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (action == null) return;
        boolean single = action.equals(Intent.ACTION_SEND);
        boolean multi = action.equals(Intent.ACTION_SEND_MULTIPLE);
        if (!single && !multi) return;
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        String title = intent.getStringExtra(Intent.EXTRA_TITLE);
        if (title == null) title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        String stream = "";
        ArrayList<String> streams = new ArrayList<String>();
        try {
            if (single) {
                Uri u = intent.getParcelableExtra(Intent.EXTRA_STREAM);
                if (u != null) stream = u.toString();
            } else {
                ArrayList<Uri> list = intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
                if (list != null) for (Uri u : list) { if (u != null && streams.size() < 20) streams.add(u.toString()); }
            }
        } catch (Exception e) {}
        String mime = intent.getType();
        if (text == null && title == null && stream.isEmpty() && streams.isEmpty()) return;
        String json;
        try {
            JSONObject o = new JSONObject();
            if (text != null) o.put("text", text);
            if (title != null) o.put("title", title);
            if (mime != null) o.put("mime", mime);
            if (!stream.isEmpty()) o.put("streamUri", stream);
            if (!streams.isEmpty()) {
                org.json.JSONArray arr = new org.json.JSONArray();
                for (String one : streams) arr.put(one);
                o.put("streamUris", arr);
            }
            json = o.toString();
        } catch (Exception e) {
            return;
        }
        push(json, 0);
        push(json, 1800);
    }

    private void push(final String json, long delay) {
        final WebView view;
        try {
            view = getBridge() != null ? getBridge().getWebView() : null;
        } catch (Exception e) {
            return;
        }
        if (view == null) return;
        final String js = "(function(){try{var d=" + json + ";"
                + "if(window.__ffShare){window.__ffShare(d);}else{window.__ffPendingShare=d;}}catch(e){}})()";
        view.postDelayed(new Runnable() {
            @Override
            public void run() {
                try { view.evaluateJavascript(js, null); } catch (Exception e) {}
            }
        }, delay);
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
