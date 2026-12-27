package com.xtechlaboratories.xcontrol;

// The phone's text messages (SMS) for X-Control's daemon: messages.list and messages.changed after messages.watch with READ_SMS, and messages.send with SEND_SMS.
import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.database.Cursor;
import android.os.Build;
import android.provider.Telephony.Sms;
import android.provider.Telephony.TextBasedSmsColumns;
import android.telephony.SmsManager;

import com.xtechlaboratories.xlibs.DaemonBridge;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

public final class MessageHandlers implements DaemonBridge.Handlers {
    private static final String SENT = "com.xtechlaboratories.xcontrol.MESSAGE_SENT";
    // How far back the messages are looked through for the conversations asked for.
    private static final int MOST_READ = 5000;
    private static final long SEND_WAIT_SECONDS = 60;
    private static final AtomicInteger sendings = new AtomicInteger();

    @Override
    public void register(DaemonBridge bridge) {
        ProviderWatch watch = new ProviderWatch(bridge, android.net.Uri.parse("content://mms-sms/"), "messages.changed");
        bridge.handle("messages.list", (context, args) -> list(context, args.getInt("conversations"), args.getInt("messages"), args.getInt("length")));
        bridge.handle("messages.watch", (context, args) -> watch.start(context));
        bridge.handle("messages.send", (context, args) -> send(context, args.getString("number"), args.getString("text")));
    }

    // The newest messages of the newest conversations, newest first, each {id, thread, number, body, at, sent, read}.
    private static JSONArray list(Context context, int conversations, int messages, int length) throws JSONException {
        JSONArray listed = new JSONArray();
        Map<Long, Integer> kept = new HashMap<>();
        String[] columns = {Sms._ID, Sms.THREAD_ID, Sms.ADDRESS, Sms.BODY, Sms.DATE, Sms.TYPE, Sms.READ};
        String received_or_sent = Sms.TYPE + " IN (" + TextBasedSmsColumns.MESSAGE_TYPE_INBOX + ", " + TextBasedSmsColumns.MESSAGE_TYPE_SENT + ")";
        try (Cursor rows = context.getContentResolver().query(Sms.CONTENT_URI, columns, received_or_sent, null, Sms.DATE + " DESC")) {
            for (int read = 0; rows != null && read < MOST_READ && rows.moveToNext(); read++) {
                long thread = rows.getLong(1);
                int before = kept.getOrDefault(thread, 0);
                if (before >= messages || (before == 0 && kept.size() >= conversations)) continue;
                kept.put(thread, before + 1);
                String body = rows.getString(3) == null ? "" : rows.getString(3);
                listed.put(new JSONObject()
                    .put("id", rows.getLong(0))
                    .put("thread", thread)
                    .put("number", rows.getString(2) == null ? "" : rows.getString(2))
                    .put("body", body.length() > length ? body.substring(0, length) : body)
                    .put("at", rows.getLong(4))
                    .put("sent", rows.getInt(5) == TextBasedSmsColumns.MESSAGE_TYPE_SENT)
                    .put("read", rows.getInt(6) != 0));
            }
        }
        return listed;
    }

    // Sends a message and waits until the phone's radio took every part of it; Android itself keeps it among the sent ones.
    private static boolean send(Context context, String number, String text) throws Exception {
        SmsManager sms = Build.VERSION.SDK_INT >= 31 ? context.getSystemService(SmsManager.class) : SmsManager.getDefault();
        if (sms == null) throw new IllegalStateException("this phone sends no text messages");
        ArrayList<String> parts = sms.divideMessage(text);
        CountDownLatch answered = new CountDownLatch(parts.size());
        AtomicInteger failure = new AtomicInteger(Activity.RESULT_OK);
        String action = SENT + "." + sendings.incrementAndGet();
        BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context received, Intent intent) {
                if (getResultCode() != Activity.RESULT_OK) failure.set(getResultCode());
                answered.countDown();
            }
        };
        IntentFilter filter = new IntentFilter(action);
        if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
        else context.registerReceiver(receiver, filter);
        try {
            ArrayList<PendingIntent> sent = new ArrayList<>();
            for (int part = 0; part < parts.size(); part++) sent.add(PendingIntent.getBroadcast(context, part, new Intent(action).setPackage(context.getPackageName()), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_ONE_SHOT));
            sms.sendMultipartTextMessage(number, null, parts, sent, null);
            if (!answered.await(SEND_WAIT_SECONDS, TimeUnit.SECONDS)) throw new IllegalStateException("the phone has not said yet whether it sent the message");
        } finally {
            context.unregisterReceiver(receiver);
        }
        if (failure.get() != Activity.RESULT_OK) throw new IllegalStateException(reason(failure.get()));
        return true;
    }

    private static String reason(int code) {
        if (code == SmsManager.RESULT_ERROR_NO_SERVICE) return "the message was not sent: the phone has no mobile service";
        if (code == SmsManager.RESULT_ERROR_RADIO_OFF) return "the message was not sent: the phone's mobile radio is off";
        return "the message was not sent (Android's error " + code + ")";
    }
}
