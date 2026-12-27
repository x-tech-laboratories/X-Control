package com.xtechlaboratories.xcontrol;

// Locking the phone for X-Control's daemon, once its user made X-Control a device admin that may only lock: lock.read, lock.now, lock.allow, and lock.changed after lock.watch.
import android.app.KeyguardManager;
import android.app.admin.DevicePolicyManager;
import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;

import com.xtechlaboratories.xlibs.DaemonBridge;

import org.json.JSONException;
import org.json.JSONObject;

public final class LockHandlers implements DaemonBridge.Handlers {
    private BroadcastReceiver watcher;

    @Override
    public void register(DaemonBridge bridge) {
        bridge.handle("lock.read", (context, args) -> read(context));
        bridge.handle("lock.now", (context, args) -> lock(context));
        bridge.handle("lock.allow", (context, args) -> allow(context));
        bridge.handle("lock.watch", (context, args) -> watch(context));
    }

    static ComponentName admin(Context context) {
        return new ComponentName(context, LockAdmin.class);
    }

    private static DevicePolicyManager policies(Context context) {
        DevicePolicyManager policies = context.getSystemService(DevicePolicyManager.class);
        if (policies == null) throw new IllegalStateException("this phone has no device admins");
        return policies;
    }

    private static JSONObject read(Context context) throws JSONException {
        return new JSONObject().put("locked", context.getSystemService(KeyguardManager.class).isDeviceLocked()).put("allowed", policies(context).isAdminActive(admin(context)));
    }

    private static boolean lock(Context context) {
        if (!policies(context).isAdminActive(admin(context))) throw new IllegalStateException("Locking is not allowed on this phone.");
        policies(context).lockNow();
        return true;
    }

    // Android shows its question only from a window, never as a new task of its own.
    private static boolean allow(Context context) {
        context.startActivity(new Intent(context, LockConsentActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        return true;
    }

    private synchronized boolean watch(Context context) {
        if (watcher != null) return true;
        watcher = new BroadcastReceiver() {
            @Override
            public void onReceive(Context received, Intent intent) {
                tell();
            }
        };
        IntentFilter filter = new IntentFilter(Intent.ACTION_SCREEN_OFF);
        filter.addAction(Intent.ACTION_USER_PRESENT);
        context.registerReceiver(watcher, filter);
        return true;
    }

    // Nothing hears it while the daemon is not running; it reads the state as it starts.
    static void tell() {
        DaemonBridge bridge = DaemonBridge.current();
        if (bridge != null) new Thread(() -> bridge.emit("lock.changed", null), "x-control-lock").start();
    }
}
