package com.hesham.focusflow;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Alarms do not survive a reboot; put the saved ones back. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            PrayerAlarmsPlugin.rearm(context);
        } catch (Exception ignored) {
        }
    }
}
