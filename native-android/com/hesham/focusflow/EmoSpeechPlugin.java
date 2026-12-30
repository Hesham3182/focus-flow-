package com.hesham.focusflow;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.Locale;

// v152: أوامر إيمو بالصوت من غير نت.
//
// أندرويد 13+ فيه SpeechRecognizer أوفلاين على الجهاز (createOnDeviceSpeechRecognizer)،
// فبنستخدمه لو موجود. لو الجهاز مش داعمه (أو مش نازل عليه نموذج العربي)، بنرجع
// recognizer عادي، ولو ده كمان فشل، الصفحة بترجع للكتابة والأزرار — اللي شغالين
// أوفلاين 100% على أي حال.
@CapacitorPlugin(name = "FFEmoSpeech", permissions = {
        @Permission(alias = "mic", strings = { Manifest.permission.RECORD_AUDIO })
})
public class EmoSpeechPlugin extends Plugin {

    private SpeechRecognizer recognizer = null;
    private PluginCall pending = null;

    // v157: إيمو كان بيتكلم في أربع لحظات بس (أول تشغيل، بداية جلسة، مهمة اتضافت) وكل
    // باقي ردوده كانت فقاعة نص ساكتة. الميثود دي بتخلي أي سطر ينطق بصوت أندرويد العربي
    // وهو على الجهاز، من غير نت.
    private TextToSpeech tts = null;
    private boolean ttsReady = false;
    private String ttsPendingText = null;
    private PluginCall ttsPendingCall = null;

    private void ensureTts(final PluginCall call, final String text) {
        if (ttsReady && tts != null) { doSpeak(call, text); return; }
        if (tts != null) { ttsPendingText = text; ttsPendingCall = call; return; }
        ttsPendingText = text;
        ttsPendingCall = call;
        try {
            tts = new TextToSpeech(getContext(), new TextToSpeech.OnInitListener() {
                @Override public void onInit(int status) {
                    ttsReady = status == TextToSpeech.SUCCESS;
                    PluginCall c = ttsPendingCall;
                    String t = ttsPendingText;
                    ttsPendingCall = null;
                    ttsPendingText = null;
                    if (c == null) return;
                    if (ttsReady) doSpeak(c, t); else c.reject("no-tts");
                }
            });
        } catch (Throwable t) {
            tts = null;
            ttsReady = false;
            PluginCall c = ttsPendingCall;
            ttsPendingCall = null;
            ttsPendingText = null;
            if (c != null) c.reject("no-tts");
        }
    }

    private void doSpeak(PluginCall call, String text) {
        try {
            int avail = tts.setLanguage(new Locale("ar", "EG"));
            if (avail == TextToSpeech.LANG_MISSING_DATA || avail == TextToSpeech.LANG_NOT_SUPPORTED) {
                avail = tts.setLanguage(new Locale("ar"));
            }
            if (avail == TextToSpeech.LANG_MISSING_DATA || avail == TextToSpeech.LANG_NOT_SUPPORTED) {
                call.reject("no-arabic");
                return;
            }
            tts.setSpeechRate(0.96f);
            int r = tts.speak(String.valueOf(text == null ? "" : text), TextToSpeech.QUEUE_FLUSH, null, "ff-emo");
            if (r != TextToSpeech.SUCCESS) { call.reject("speak-failed"); return; }
            JSObject out = new JSObject();
            out.put("spoken", true);
            out.put("lang", tts.getLanguage() == null ? "" : tts.getLanguage().toLanguageTag());
            call.resolve(out);
        } catch (Throwable t) {
            call.reject("speak-error");
        }
    }

    @PluginMethod
    public void speak(PluginCall call) {
        ensureTts(call, call.getString("text", ""));
    }

    @PluginMethod
    public void stopSpeak(PluginCall call) {
        try { if (tts != null) tts.stop(); } catch (Throwable t) {}
        JSObject out = new JSObject();
        out.put("stopped", true);
        call.resolve(out);
    }

    @PluginMethod
    public void ttsState(PluginCall call) {
        JSObject out = new JSObject();
        out.put("ready", ttsReady);
        out.put("hasEngine", tts != null);
        call.resolve(out);
    }

    private boolean hasMic() {
        try {
            return getPermissionState("mic") == PermissionState.GRANTED;
        } catch (Throwable t) {
            return false;
        }
    }

    private boolean onDeviceAvailable() {
        if (Build.VERSION.SDK_INT < 33) return false;
        try {
            return SpeechRecognizer.isOnDeviceRecognitionAvailable(getContext());
        } catch (Throwable t) {
            return false;
        }
    }

    // الصفحة بتسأل الأول: في تعرّف أوفلاين على الجهاز ده ولا لأ؟
    @PluginMethod
    public void available(PluginCall call) {
        JSObject out = new JSObject();
        boolean any = false;
        try {
            any = SpeechRecognizer.isRecognitionAvailable(getContext());
        } catch (Throwable t) {
            any = false;
        }
        out.put("onDevice", onDeviceAvailable());
        out.put("recognizer", any);
        out.put("mic", hasMic());
        call.resolve(out);
    }

    @PluginMethod
    public void listen(PluginCall call) {
        if (!hasMic()) {
            requestPermissionForAlias("mic", call, "micCallback");
            return;
        }
        start(call);
    }

    @PermissionCallback
    private void micCallback(PluginCall call) {
        if (hasMic()) start(call);
        else call.reject("no-mic");
    }

    private void start(final PluginCall call) {
        boolean any;
        try {
            any = SpeechRecognizer.isRecognitionAvailable(getContext());
        } catch (Throwable t) {
            any = false;
        }
        if (!any) {
            call.reject("unavailable");
            return;
        }
        if (getActivity() == null) {
            call.reject("no-activity");
            return;
        }
        getActivity().runOnUiThread(new Runnable() {
            @Override
            public void run() {
                try {
                    release();
                    final boolean offline = onDeviceAvailable();
                    if (offline) {
                        recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(getContext());
                    } else {
                        recognizer = SpeechRecognizer.createSpeechRecognizer(getContext());
                    }
                    pending = call;
                    recognizer.setRecognitionListener(new RecognitionListener() {
                        @Override public void onReadyForSpeech(Bundle params) {}
                        @Override public void onBeginningOfSpeech() {}
                        @Override public void onRmsChanged(float rmsdB) {}
                        @Override public void onBufferReceived(byte[] buffer) {}
                        @Override public void onEndOfSpeech() {}
                        @Override public void onEvent(int eventType, Bundle params) {}
                        @Override public void onPartialResults(Bundle partialResults) {}
                        @Override public void onError(int error) { finish("", error); }
                        @Override public void onResults(Bundle results) {
                            String text = "";
                            try {
                                ArrayList<String> list = results != null
                                        ? results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                                        : null;
                                if (list != null && !list.isEmpty() && list.get(0) != null) text = list.get(0);
                            } catch (Throwable t) {
                                text = "";
                            }
                            finish(text, 0);
                        }
                    });
                    Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-EG");
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "ar-EG");
                    intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, offline);
                    intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                    intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
                    recognizer.startListening(intent);
                } catch (Throwable t) {
                    PluginCall c = pending;
                    pending = null;
                    release();
                    if (c != null) c.reject("start-failed");
                }
            }
        });
    }

    private void finish(String text, int error) {
        PluginCall c = pending;
        pending = null;
        release();
        if (c == null) return;
        if (error != 0) {
            c.reject("error-" + error);
            return;
        }
        JSObject out = new JSObject();
        out.put("text", text == null ? "" : text);
        c.resolve(out);
    }

    private void release() {
        if (recognizer == null) return;
        try { recognizer.cancel(); } catch (Throwable t) {}
        try { recognizer.destroy(); } catch (Throwable t) {}
        recognizer = null;
    }

    @Override
    protected void handleOnDestroy() {
        release();
        try { if (tts != null) { tts.stop(); tts.shutdown(); } } catch (Throwable t) {}
        tts = null;
        ttsReady = false;
        super.handleOnDestroy();
    }
}
