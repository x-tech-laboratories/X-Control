package com.xtechlaboratories.xcontrol;

// The device admin that lets X-Control lock the phone, its one policy in res/xml/x_control_lock.xml; it runs in the daemon's process and tells it when the user allows it or takes it away.
import android.app.admin.DeviceAdminReceiver;
import android.content.Context;
import android.content.Intent;

public final class LockAdmin extends DeviceAdminReceiver {
    @Override
    public void onEnabled(Context context, Intent intent) {
        LockHandlers.tell();
    }

    @Override
    public void onDisabled(Context context, Intent intent) {
        LockHandlers.tell();
    }
}
