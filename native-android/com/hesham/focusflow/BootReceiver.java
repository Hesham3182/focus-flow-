package com.hesham.focusflow;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Alarms do not survive a reboot, and a clock or timezone change moves the wall
 * clock the prayer times were computed against. Put the saved set back in both
 * cases.
 */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        try {
            PrayerAlarmsPlugin.rearm(context);
        } catch (Exception ignored) {
        }
    }
}
