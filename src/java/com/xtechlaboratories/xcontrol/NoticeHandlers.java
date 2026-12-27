package com.xtechlaboratories.xcontrol;

// The phone's notifications as X-Control's daemon asks for them: whether notification access is allowed, the notifications shown now, dismissing one, pressing its button, replying, and opening Android's settings for the access.
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.xtechlaboratories.xlibs.DaemonBridge;

public final class NoticeHandlers implements DaemonBridge.Handlers {
    @Override
    public void register(DaemonBridge bridge) {
        bridge.handle("notices.access", (context, args) -> NoticeListener.is_allowed(context));
        bridge.handle("notices.list", (context, args) -> NoticeListener.list(context));
        bridge.handle("notices.dismiss", (context, args) -> NoticeListener.dismiss(context, args.getString("key")));
        bridge.handle("notices.act", (context, args) -> NoticeListener.act(context, args.getString("key"), args.getString("action")));
        bridge.handle("notices.reply", (context, args) -> NoticeListener.reply(context, args.getString("key"), args.getString("text")));
        bridge.handle("notices.open_access", (context, args) -> open_access(context));
        bridge.handle("notices.open_app_info", (context, args) -> open(context, new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", context.getPackageName(), null))));
    }

    // X-Control's own switch from Android 11, or the list of apps with the access.
    private static boolean open_access(Context context) {
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                return open(context, new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS).putExtra(Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME, NoticeListener.component(context).flattenToString()));
            } catch (ActivityNotFoundException missing) {
                // Some phones have only the list.
            }
        }
        return open(context, new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));
    }

    private static boolean open(Context context, Intent setting) {
        context.startActivity(setting.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        return true;
    }
}
