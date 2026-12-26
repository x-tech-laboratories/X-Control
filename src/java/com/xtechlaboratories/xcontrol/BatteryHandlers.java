package com.xtechlaboratories.xcontrol;

// The phone's battery for X-Control's daemon: battery.read gives the charge and whether it charges, battery.watch sends battery.changed whenever either moves.
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;

import com.xtechlaboratories.xlibs.DaemonBridge;

import org.json.JSONException;
import org.json.JSONObject;

public final class BatteryHandlers implements DaemonBridge.Handlers {
    private BroadcastReceiver watcher;
    private String last = "";

    @Override
    public void register(DaemonBridge bridge) {
        bridge.handle("battery.read", (context, args) -> read(context.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED))));
        bridge.handle("battery.watch", (context, args) -> watch(bridge, context));
    }

    // The charge from 0 to 100, or -1 without a battery, and whether it is charging, from the sticky battery broadcast.
    static JSONObject read(Intent status) throws JSONException {
        JSONObject reading = new JSONObject().put("charge", -1).put("is_charging", false);
        if (status == null || !status.getBooleanExtra(BatteryManager.EXTRA_PRESENT, true)) return reading;
        int level = status.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = status.getIntExtra(BatteryManager.EXTRA_SCALE, -1);
        int state = status.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        boolean charging = state == BatteryManager.BATTERY_STATUS_CHARGING || state == BatteryManager.BATTERY_STATUS_FULL;
        return reading.put("charge", level >= 0 && scale > 0 ? Math.round(level * 100f / scale) : -1).put("is_charging", charging);
    }

    private synchronized boolean watch(DaemonBridge bridge, Context context) {
        if (watcher != null) return true;
        watcher = new BroadcastReceiver() {
            @Override
            public void onReceive(Context received, Intent intent) {
                try {
                    JSONObject now = read(intent);
                    synchronized (BatteryHandlers.this) {
                        if (now.toString().equals(last)) return;
                        last = now.toString();
                    }
                    bridge.emit("battery.changed", now);
                } catch (JSONException ignored) {
                    // A JSONObject refuses only a null name.
                }
            }
        };
        IntentFilter filter = new IntentFilter(Intent.ACTION_BATTERY_CHANGED);
        if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(watcher, filter, Context.RECEIVER_NOT_EXPORTED);
        else context.registerReceiver(watcher, filter);
        return true;
    }
}
