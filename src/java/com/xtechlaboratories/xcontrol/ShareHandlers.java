package com.xtechlaboratories.xcontrol;

// Text and links another device shares with the phone, for X-Control's daemon: share.show makes a notification that opens the link or copies the text, as Android lets no app in the background open anything.
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.util.Log;

import com.xtechlaboratories.xlibs.DaemonBridge;

import org.json.JSONObject;

public final class ShareHandlers implements DaemonBridge.Handlers {
    private static final String CHANNEL = "x-control-share";
    private static final String COPY = "com.xtechlaboratories.xcontrol.COPY_SHARED";
    private BroadcastReceiver copier;

    @Override
    public void register(DaemonBridge bridge) {
        bridge.handle("share.show", (context, args) -> show(context, args));
    }

    // Shows {key, title, text, link}: a tap opens the link, or copies the text where there is none; Copy copies either.
    private boolean show(Context context, JSONObject args) throws Exception {
        listen_for_copy(context);
        String key = args.getString("key");
        String text = args.getString("text");
        PendingIntent copy = PendingIntent.getBroadcast(context, key.hashCode(), new Intent(COPY).setPackage(context.getPackageName()).putExtra("key", key).putExtra("text", text), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        boolean is_link = args.optBoolean("link");
        PendingIntent tap = is_link ? PendingIntent.getActivity(context, key.hashCode(), new Intent(Intent.ACTION_VIEW, Uri.parse(text)).addCategory(Intent.CATEGORY_BROWSABLE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT) : copy;
        Notification.Builder notice = builder(context)
            .setSmallIcon(context.getApplicationInfo().icon)
            .setContentTitle(args.getString("title"))
            .setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .setContentIntent(tap);
        if (is_link) notice.addAction(new Notification.Action.Builder((Icon) null, "Open", tap).build());
        notice.addAction(new Notification.Action.Builder((Icon) null, "Copy", copy).build());
        manager(context).notify(key, 0, notice.build());
        return manager(context).areNotificationsEnabled();
    }

    private static NotificationManager manager(Context context) {
        return context.getSystemService(NotificationManager.class);
    }

    @SuppressWarnings("deprecation")
    private static Notification.Builder builder(Context context) {
        if (Build.VERSION.SDK_INT < 26) return new Notification.Builder(context);
        manager(context).createNotificationChannel(new NotificationChannel(CHANNEL, "Links and text received", NotificationManager.IMPORTANCE_HIGH));
        return new Notification.Builder(context, CHANNEL);
    }

    // The notification's Copy comes back as a broadcast to this process only.
    private synchronized void listen_for_copy(Context context) {
        if (copier != null) return;
        copier = new BroadcastReceiver() {
            @Override
            public void onReceive(Context received, Intent intent) {
                new Thread(() -> {
                    try {
                        ClipboardHandlers.write(context, intent.getStringExtra("text"));
                        manager(context).cancel(intent.getStringExtra("key"), 0);
                    } catch (Exception error) {
                        Log.w("XControlShare", "shared text could not be copied", error);
                    }
                }, "x-control-copy").start();
            }
        };
        IntentFilter filter = new IntentFilter(COPY);
        if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(copier, filter, Context.RECEIVER_NOT_EXPORTED);
        else context.registerReceiver(copier, filter);
    }
}
