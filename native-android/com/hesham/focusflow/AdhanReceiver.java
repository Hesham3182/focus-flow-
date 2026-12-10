package com.hesham.focusflow;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** Woken by an exact alarm, starts the adhan player. */
public class AdhanReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        String kind = intent != null ? intent.getStringExtra("kind") : "adhan";
        String prayer = intent != null ? intent.getStringExtra("prayer") : "";
        if (kind == null || kind.isEmpty()) {
            kind = "adhan";
        }
        Intent svc = new Intent(context, AdhanService.class);
        svc.putExtra("kind", kind);
        svc.putExtra("prayer", prayer == null ? "" : prayer);
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                context.startForegroundService(svc);
            } else {
                context.startService(svc);
            }
        } catch (Exception e) {
            // Android can refuse a background start; the channel notification is
            // the fallback so the adhan still reaches him.
            AdhanService.postFallback(context, kind, prayer == null ? "" : prayer);
        }
    }
}
