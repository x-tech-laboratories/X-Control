package com.xtechlaboratories.xcontrol;

// The phone's calls and SIMs for X-Control's daemon: calls.read, calls.silence and calls.changed after calls.watch, with READ_PHONE_STATE and READ_CALL_LOG, and sim.read, which names each SIM only with READ_PHONE_STATE.
import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.media.AudioManager;
import android.os.Build;
import android.provider.CallLog;
import android.telephony.SignalStrength;
import android.telephony.SubscriptionInfo;
import android.telephony.SubscriptionManager;
import android.telephony.TelephonyManager;

import com.xtechlaboratories.xlibs.DaemonBridge;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.List;

public final class CallHandlers implements DaemonBridge.Handlers {
    private DaemonBridge bridge;
    private ProviderWatch log_watch;
    private BroadcastReceiver receiver;
    // The call Android last told of: its state, its number where Android gave it, and since when.
    private String state = TelephonyManager.EXTRA_STATE_IDLE;
    private String number;
    private long since;
    private boolean is_silenced;

    @Override
    public void register(DaemonBridge bridge) {
        this.bridge = bridge;
        log_watch = new ProviderWatch(bridge, CallLog.Calls.CONTENT_URI, "calls.changed");
        bridge.handle("calls.read", (context, args) -> read(context, args.getInt("missed"), args.getLong("after")));
        bridge.handle("calls.watch", (context, args) -> watch(context));
        bridge.handle("calls.silence", (context, args) -> silence(context));
        bridge.handle("sim.read", (context, args) -> sims(context));
    }

    // ========================================================================
    // Calls
    // ========================================================================

    private synchronized boolean watch(Context context) {
        if (context.checkSelfPermission(Manifest.permission.READ_PHONE_STATE) != PackageManager.PERMISSION_GRANTED) throw new SecurityException("X-Control may not hear of calls on this phone.");
        if (receiver == null) {
            receiver = new BroadcastReceiver() {
                @Override
                public void onReceive(Context received, Intent intent) {
                    hear(context, intent.getStringExtra(TelephonyManager.EXTRA_STATE), intent.getStringExtra(TelephonyManager.EXTRA_INCOMING_NUMBER));
                }
            };
            // Only Android itself may send this broadcast.
            context.registerReceiver(receiver, new IntentFilter(TelephonyManager.ACTION_PHONE_STATE_CHANGED));
            // A call already under way as the daemon starts, whose number Android tells no more.
            int now = context.getSystemService(TelephonyManager.class).getCallState();
            if (now != TelephonyManager.CALL_STATE_IDLE) {
                state = now == TelephonyManager.CALL_STATE_RINGING ? TelephonyManager.EXTRA_STATE_RINGING : TelephonyManager.EXTRA_STATE_OFFHOOK;
                since = System.currentTimeMillis();
            }
        }
        return log_watch.start(context);
    }

    // Android tells each change twice, once without the number.
    private synchronized void hear(Context context, String now, String given) {
        if (now == null) return;
        if (!now.equals(state)) {
            if (now.equals(TelephonyManager.EXTRA_STATE_IDLE)) number = null;
            state = now;
            since = System.currentTimeMillis();
        }
        if (given != null && !given.isEmpty() && !now.equals(TelephonyManager.EXTRA_STATE_IDLE)) number = given;
        if (!now.equals(TelephonyManager.EXTRA_STATE_RINGING)) unsilence(context);
        new Thread(() -> bridge.emit("calls.changed", null), "x-control-calls").start();
    }

    // {call: {state, number, name, since} or null, missed: [{id, number, name, at}]}, the missed ones newest first, none older than asked.
    private JSONObject read(Context context, int most, long after) throws JSONException {
        JSONObject call = null;
        synchronized (this) {
            if (!state.equals(TelephonyManager.EXTRA_STATE_IDLE)) {
                call = new JSONObject().put("state", state.equals(TelephonyManager.EXTRA_STATE_RINGING) ? "ringing" : "talking").put("number", or_null(number)).put("since", since);
            }
        }
        if (call != null) call.put("name", or_null(ContactHandlers.name_for(context, call.isNull("number") ? null : call.getString("number"))));
        return new JSONObject().put("call", call == null ? JSONObject.NULL : call).put("missed", missed(context, most, after));
    }

    private static JSONArray missed(Context context, int most, long after) throws JSONException {
        JSONArray missed = new JSONArray();
        String[] columns = {CallLog.Calls._ID, CallLog.Calls.NUMBER, CallLog.Calls.DATE};
        String wanted = CallLog.Calls.TYPE + " = " + CallLog.Calls.MISSED_TYPE + " AND " + CallLog.Calls.DATE + " > ?";
        try (Cursor rows = context.getContentResolver().query(CallLog.Calls.CONTENT_URI, columns, wanted, new String[] {String.valueOf(after)}, CallLog.Calls.DATE + " DESC")) {
            while (rows != null && missed.length() < most && rows.moveToNext()) {
                String number = rows.getString(1);
                missed.put(new JSONObject().put("id", rows.getLong(0)).put("number", or_null(number)).put("name", or_null(ContactHandlers.name_for(context, number))).put("at", rows.getLong(2)));
            }
        }
        return missed;
    }

    private static Object or_null(String text) {
        return text == null || text.isEmpty() ? JSONObject.NULL : text;
    }

    // ========================================================================
    // Silence
    // ========================================================================

    // Mutes the ringtone until the call is answered or over, as only the phone app itself may silence the call alone.
    private synchronized boolean silence(Context context) {
        if (!state.equals(TelephonyManager.EXTRA_STATE_RINGING)) throw new IllegalStateException("the phone is not ringing");
        AudioManager audio = context.getSystemService(AudioManager.class);
        if (is_silenced || audio.isStreamMute(AudioManager.STREAM_RING)) return true;
        audio.adjustStreamVolume(AudioManager.STREAM_RING, AudioManager.ADJUST_MUTE, 0);
        is_silenced = true;
        return true;
    }

    private void unsilence(Context context) {
        if (!is_silenced) return;
        is_silenced = false;
        context.getSystemService(AudioManager.class).adjustStreamVolume(AudioManager.STREAM_RING, AudioManager.ADJUST_UNMUTE, 0);
    }

    // ========================================================================
    // SIMs
    // ========================================================================

    // Each SIM's {slot, carrier, signal}, the signal from 0 to 4 bars; without READ_PHONE_STATE only the one the phone uses by default.
    private static JSONArray sims(Context context) throws JSONException {
        JSONArray sims = new JSONArray();
        TelephonyManager phone = context.getSystemService(TelephonyManager.class);
        if (phone == null || !context.getPackageManager().hasSystemFeature(PackageManager.FEATURE_TELEPHONY)) return sims;
        if (context.checkSelfPermission(Manifest.permission.READ_PHONE_STATE) == PackageManager.PERMISSION_GRANTED) {
            List<SubscriptionInfo> active = context.getSystemService(SubscriptionManager.class).getActiveSubscriptionInfoList();
            if (active != null) {
                for (SubscriptionInfo sim : active) {
                    String carrier = sim.getCarrierName() == null ? "" : sim.getCarrierName().toString();
                    sims.put(describe(sim.getSimSlotIndex(), carrier, phone.createForSubscriptionId(sim.getSubscriptionId())));
                }
                return sims;
            }
        }
        if (phone.getSimState() == TelephonyManager.SIM_STATE_READY) sims.put(describe(0, phone.getNetworkOperatorName(), phone));
        return sims;
    }

    private static JSONObject describe(int slot, String carrier, TelephonyManager phone) throws JSONException {
        SignalStrength strength = Build.VERSION.SDK_INT >= 28 ? phone.getSignalStrength() : null;
        return new JSONObject().put("slot", slot).put("carrier", carrier == null ? "" : carrier).put("signal", strength == null ? JSONObject.NULL : strength.getLevel());
    }
}
