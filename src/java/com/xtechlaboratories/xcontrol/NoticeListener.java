package com.xtechlaboratories.xcontrol;

// The phone's notifications for X-Control's daemon, in whose process it runs: Android binds it once the user allows notification access, and it sends notice.shown, notice.closed and notices.access_changed.
import android.app.KeyguardManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import com.xtechlaboratories.xlibs.DaemonBridge;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

public final class NoticeListener extends NotificationListenerService {
    private static final String TAG = "XControlNotices";
    // Running, on this phone only or repeated by its own group: none is worth telling another device of.
    private static final int LEFT_OUT = Notification.FLAG_ONGOING_EVENT | Notification.FLAG_FOREGROUND_SERVICE | Notification.FLAG_LOCAL_ONLY | Notification.FLAG_GROUP_SUMMARY;
    // The daemon cuts texts itself; this only keeps a huge one off the bridge.
    private static final int LONGEST = 2000;

    private static volatile NoticeListener connected;

    // ========================================================================
    // Access
    // ========================================================================

    static ComponentName component(Context context) {
        return new ComponentName(context, NoticeListener.class);
    }

    static boolean is_allowed(Context context) {
        if (Build.VERSION.SDK_INT < 27) return connected != null;
        return context.getSystemService(NotificationManager.class).isNotificationListenerAccessGranted(component(context));
    }

    // The listener once Android has bound it, waiting a moment for it after a start; null without access.
    static NoticeListener connected(Context context, long wait_ms) throws InterruptedException {
        if (connected != null || !is_allowed(context)) return connected;
        requestRebind(component(context));
        long until = System.currentTimeMillis() + wait_ms;
        while (connected == null && System.currentTimeMillis() < until) Thread.sleep(50);
        return connected;
    }

    private static NoticeListener needed(Context context) throws InterruptedException {
        NoticeListener listener = connected(context, 3000);
        if (listener == null) throw new IllegalStateException("Notification access is not allowed on this phone.");
        return listener;
    }

    // ========================================================================
    // Android's calls
    // ========================================================================

    @Override
    public void onListenerConnected() {
        connected = this;
        tell("notices.access_changed", null);
        MediaHandlers.access_changed(this);
    }

    @Override
    public void onListenerDisconnected() {
        connected = null;
        tell("notices.access_changed", null);
        MediaHandlers.access_changed(this);
    }

    @Override
    public void onNotificationPosted(StatusBarNotification posted) {
        try {
            JSONObject notice = describe(this, posted);
            // One left out now may have been shown before, such as a finished download starting again.
            if (notice == null) tell("notice.closed", new JSONObject().put("key", posted.getKey()));
            else tell("notice.shown", notice);
        } catch (Exception error) {
            Log.w(TAG, "a notification could not be read", error);
        }
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification removed) {
        try {
            tell("notice.closed", new JSONObject().put("key", removed.getKey()));
        } catch (JSONException ignored) {
            // A JSONObject refuses only a null name.
        }
    }

    // Nothing hears it while the daemon is not running; it lists them all as it starts.
    private static void tell(String event, Object data) {
        DaemonBridge bridge = DaemonBridge.current();
        if (bridge != null) bridge.emit(event, data);
    }

    // ========================================================================
    // Reading
    // ========================================================================

    static JSONArray list(Context context) throws Exception {
        JSONArray notices = new JSONArray();
        NoticeListener listener = connected(context, 3000);
        if (listener == null) return notices;
        for (StatusBarNotification posted : listener.getActiveNotifications()) {
            JSONObject notice = describe(context, posted);
            if (notice != null) notices.put(notice);
        }
        return notices;
    }

    // One notification as {key, app, title, body, at, actions, can_reply}, or null for one left out: X-Control's own, one that keeps running or one showing progress.
    private static JSONObject describe(Context context, StatusBarNotification posted) throws JSONException {
        Notification notice = posted.getNotification();
        if (posted.getPackageName().equals(context.getPackageName()) || (notice.flags & LEFT_OUT) != 0) return null;
        Bundle extras = notice.extras;
        if (extras.getInt(Notification.EXTRA_PROGRESS_MAX) > 0 || extras.getBoolean(Notification.EXTRA_PROGRESS_INDETERMINATE)) return null;
        JSONArray actions = new JSONArray();
        boolean can_reply = false;
        if (notice.actions != null) {
            for (Notification.Action action : notice.actions) {
                if (is_button(action)) actions.put(action.title.toString());
                can_reply = can_reply || takes_text(action);
            }
        }
        return new JSONObject()
            .put("key", posted.getKey())
            .put("app", app_name(context, posted.getPackageName()))
            .put("title", text(extras.getCharSequence(Notification.EXTRA_TITLE)))
            .put("body", body(extras))
            .put("at", posted.getPostTime())
            .put("actions", actions)
            .put("can_reply", can_reply);
    }

    private static String text(CharSequence given) {
        if (given == null) return "";
        String text = given.toString().trim();
        return text.length() > LONGEST ? text.substring(0, LONGEST) : text;
    }

    // The whole text where the notification has one, an inbox's lines, or the short text.
    private static String body(Bundle extras) {
        String big = text(extras.getCharSequence(Notification.EXTRA_BIG_TEXT));
        if (!big.isEmpty()) return big;
        CharSequence[] lines = extras.getCharSequenceArray(Notification.EXTRA_TEXT_LINES);
        if (lines != null && lines.length > 0) return text(android.text.TextUtils.join("\n", lines));
        return text(extras.getCharSequence(Notification.EXTRA_TEXT));
    }

    // The app's name as the launcher shows it, or its package where Android hides it.
    static String app_name(Context context, String package_name) {
        try {
            PackageManager packages = context.getPackageManager();
            ApplicationInfo info = packages.getApplicationInfo(package_name, 0);
            return packages.getApplicationLabel(info).toString();
        } catch (PackageManager.NameNotFoundException hidden) {
            return package_name;
        }
    }

    // ========================================================================
    // Acting
    // ========================================================================

    static boolean dismiss(Context context, String key) throws Exception {
        needed(context).cancelNotification(key);
        return true;
    }

    // Presses the button with the label, as a tap on it would.
    static boolean act(Context context, String key, String label) throws Exception {
        for (Notification.Action action : actions(context, key)) {
            if (!is_button(action) || !action.title.toString().equals(label)) continue;
            check_unlocked(context, action);
            send(context, action, new Intent());
            return true;
        }
        throw new IllegalArgumentException("The notification has no button " + label + " now.");
    }

    // Answers with the text through the notification's own reply field.
    static boolean reply(Context context, String key, String text) throws Exception {
        for (Notification.Action action : actions(context, key)) {
            if (!takes_text(action)) continue;
            check_unlocked(context, action);
            Bundle answers = new Bundle();
            for (RemoteInput input : action.getRemoteInputs()) if (input.getAllowFreeFormInput()) answers.putCharSequence(input.getResultKey(), text);
            Intent filled = new Intent().addFlags(Intent.FLAG_RECEIVER_FOREGROUND);
            RemoteInput.addResultsToIntent(action.getRemoteInputs(), filled, answers);
            if (Build.VERSION.SDK_INT >= 28) RemoteInput.setResultsSource(filled, RemoteInput.SOURCE_FREE_FORM_INPUT);
            send(context, action, filled);
            return true;
        }
        throw new IllegalArgumentException("The notification takes no reply now.");
    }

    private static Notification.Action[] actions(Context context, String key) throws Exception {
        StatusBarNotification[] found = needed(context).getActiveNotifications(new String[] { key });
        if (found == null || found.length == 0) throw new IllegalArgumentException("The phone shows no such notification now.");
        Notification.Action[] actions = found[0].getNotification().actions;
        return actions == null ? new Notification.Action[0] : actions;
    }

    private static boolean takes_text(Notification.Action action) {
        if (action.actionIntent == null || action.getRemoteInputs() == null) return false;
        for (RemoteInput input : action.getRemoteInputs()) if (input.getAllowFreeFormInput()) return true;
        return false;
    }

    // A button that needs nothing but a press, and has words to press it by.
    private static boolean is_button(Notification.Action action) {
        return action.actionIntent != null && action.title != null && action.title.length() > 0 && (action.getRemoteInputs() == null || action.getRemoteInputs().length == 0);
    }

    // An app may ask that a button is pressed only by someone who can unlock the phone.
    private static void check_unlocked(Context context, Notification.Action action) {
        if (Build.VERSION.SDK_INT < 31 || !action.isAuthenticationRequired()) return;
        if (context.getSystemService(KeyguardManager.class).isDeviceLocked()) throw new IllegalStateException("The phone must be unlocked for this.");
    }

    private static void send(Context context, Notification.Action action, Intent filled) {
        try {
            action.actionIntent.send(context, 0, filled);
        } catch (PendingIntent.CanceledException gone) {
            throw new IllegalStateException("The app took that button back.");
        }
    }
}
