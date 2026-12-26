package com.xtechlaboratories.xcontrol;

// X-Control's notices on the phone, such as a ping from another device: notice.show posts one by its key, replacing one with the same key, and
// notice.cancel takes it back. X-App's daemon shows its notices with notify-send, which Android does not have.
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import com.xtechlaboratories.xlibs.DaemonBridge;

import org.json.JSONObject;

public final class NoticeHandlers implements DaemonBridge.Handlers {
    static final String NOTICES = "x-control-notices";
    static final String URGENT = "x-control-urgent";
    // Every notice is posted as its key with this id, so ringing replaces the notice that announced it.
    static final int ID = 0;

    @Override
    public void register(DaemonBridge bridge) {
        bridge.handle("notice.show", (context, args) -> {
            String key = args.optString("key", "");
            if (key.isEmpty()) throw new IllegalArgumentException("a notice needs a key");
            boolean urgent = "critical".equals(args.optString("urgency", "normal"));
            Notification notice = builder(context, urgent ? URGENT : NOTICES)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(args.optString("title", ""))
                .setContentText(args.optString("body", ""))
                .setStyle(new Notification.BigTextStyle().bigText(args.optString("body", "")))
                .setContentIntent(open_app(context))
                .setAutoCancel(true)
                .build();
            manager(context).notify(key, ID, notice);
            return true;
        });
        bridge.handle("notice.cancel", (context, args) -> {
            manager(context).cancel(args.optString("key", ""), ID);
            return true;
        });
    }

    // The manager, once the user has let the app post notifications.
    static NotificationManager manager(Context context) {
        if (Build.VERSION.SDK_INT >= 33 && context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            throw new IllegalStateException("X-Control may not post notifications on this phone");
        }
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(new NotificationChannel(NOTICES, "Notices", NotificationManager.IMPORTANCE_DEFAULT));
            NotificationChannel urgent = new NotificationChannel(URGENT, "Ringing and urgent notices", NotificationManager.IMPORTANCE_HIGH);
            urgent.setSound(null, null);
            manager.createNotificationChannel(urgent);
        }
        return manager;
    }

    @SuppressWarnings("deprecation")
    static Notification.Builder builder(Context context, String channel) {
        return Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(context, channel) : new Notification.Builder(context);
    }

    private static PendingIntent open_app(Context context) {
        Intent launch = context.getPackageManager().getLaunchIntentForPackage(context.getPackageName());
        if (launch == null) return null;
        return PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
