package com.xtechlaboratories.xcontrol;

// The phone's media players for X-Control's daemon, through their media sessions, which Android shows only with notification access: media.list, media.act, media.set_position, media.set_volume, and media.changed after media.watch.
import android.content.Context;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

import com.xtechlaboratories.xlibs.DaemonBridge;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

public final class MediaHandlers implements DaemonBridge.Handlers {
    private static final String TAG = "XControlMedia";
    // How long several changes at once, such as a new track, are gathered into one event.
    private static final long GATHER_MS = 300;
    // How far a position may stray from where the last one predicts before it counts as a change.
    private static final long SLACK_MS = 2000;

    private static volatile MediaHandlers current;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final List<MediaController> followed = new ArrayList<>();
    private final MediaSessionManager.OnActiveSessionsChangedListener sessions_changed = controllers -> {
        follow_each(controllers);
        tell_soon();
    };
    private final MediaController.Callback player_changed = new MediaController.Callback() {
        @Override
        public void onPlaybackStateChanged(PlaybackState state) {
            tell_soon();
        }

        @Override
        public void onMetadataChanged(MediaMetadata metadata) {
            tell_soon();
        }

        @Override
        public void onAudioInfoChanged(MediaController.PlaybackInfo info) {
            tell_soon();
        }

        @Override
        public void onSessionDestroyed() {
            tell_soon();
        }
    };
    private DaemonBridge bridge;
    private Context context;
    private boolean is_watching;
    private boolean is_following;
    private boolean is_telling;
    private String last = "";
    private final Map<String, long[]> last_positions = new HashMap<>();

    @Override
    public void register(DaemonBridge bridge) {
        this.bridge = bridge;
        current = this;
        bridge.handle("media.list", (context, args) -> list(context));
        bridge.handle("media.watch", (context, args) -> {
            main.post(() -> {
                this.context = context;
                is_watching = true;
                follow();
            });
            return true;
        });
        bridge.handle("media.act", (context, args) -> act(player(context, args), args.getString("action")));
        bridge.handle("media.set_position", (context, args) -> {
            player(context, args).getTransportControls().seekTo(args.getLong("position"));
            return true;
        });
        bridge.handle("media.set_volume", (context, args) -> {
            MediaController player = player(context, args);
            MediaController.PlaybackInfo info = player.getPlaybackInfo();
            if (info == null) throw new IllegalStateException("The player has no volume.");
            player.setVolumeTo(Math.round(Math.max(0, Math.min(100, args.getInt("volume"))) / 100f * info.getMaxVolume()), 0);
            return true;
        });
    }

    // Notification access was allowed or taken away, on the main thread.
    static void access_changed(Context context) {
        MediaHandlers handlers = current;
        if (handlers == null) return;
        handlers.context = context.getApplicationContext();
        handlers.follow();
        handlers.tell_soon();
    }

    // ========================================================================
    // Players
    // ========================================================================

    private static MediaSessionManager manager(Context context) {
        return context.getSystemService(MediaSessionManager.class);
    }

    // The newest session of each app by the app's name, which two apps of one name share with their package added; none without access.
    private static Map<String, MediaController> players(Context context) {
        Map<String, MediaController> players = new LinkedHashMap<>();
        if (!NoticeListener.is_allowed(context)) return players;
        Set<String> packages = new HashSet<>();
        for (MediaController session : manager(context).getActiveSessions(NoticeListener.component(context))) {
            if (is_empty(session) || !packages.add(session.getPackageName())) continue;
            String name = NoticeListener.app_name(context, session.getPackageName());
            players.put(players.containsKey(name) ? name + " (" + session.getPackageName() + ")" : name, session);
        }
        return players;
    }

    // A session an app keeps open with nothing in it.
    private static boolean is_empty(MediaController session) {
        PlaybackState state = session.getPlaybackState();
        return state == null || state.getState() == PlaybackState.STATE_NONE || (state.getState() == PlaybackState.STATE_STOPPED && session.getMetadata() == null);
    }

    private static MediaController player(Context context, JSONObject args) throws JSONException {
        String name = args.getString("player");
        MediaController found = players(context).get(name);
        if (found == null) throw new IllegalArgumentException("This phone has no player " + name + " now.");
        return found;
    }

    private static JSONArray list(Context context) throws JSONException {
        JSONArray list = new JSONArray();
        for (Map.Entry<String, MediaController> player : players(context).entrySet()) list.put(describe(player.getKey(), player.getValue()));
        return list;
    }

    private static JSONObject describe(String name, MediaController player) throws JSONException {
        PlaybackState state = player.getPlaybackState();
        MediaMetadata metadata = player.getMetadata();
        MediaController.PlaybackInfo info = player.getPlaybackInfo();
        long actions = state == null ? 0 : state.getActions();
        boolean is_playing = state != null && state.getState() == PlaybackState.STATE_PLAYING;
        float rate = is_playing && state.getPlaybackSpeed() > 0 ? state.getPlaybackSpeed() : 1;
        long position = state == null ? 0 : Math.max(0, state.getPosition());
        // A playing session says where it was at a moment; it has moved on since.
        if (is_playing && state.getLastPositionUpdateTime() > 0) position += (long) ((SystemClock.elapsedRealtime() - state.getLastPositionUpdateTime()) * rate);
        return new JSONObject()
            .put("name", name)
            .put("title", text(metadata, MediaMetadata.METADATA_KEY_TITLE, MediaMetadata.METADATA_KEY_DISPLAY_TITLE))
            .put("artist", text(metadata, MediaMetadata.METADATA_KEY_ARTIST, MediaMetadata.METADATA_KEY_ALBUM_ARTIST, MediaMetadata.METADATA_KEY_DISPLAY_SUBTITLE))
            .put("album", text(metadata, MediaMetadata.METADATA_KEY_ALBUM))
            .put("is_playing", is_playing)
            .put("position", position)
            .put("rate", Math.round(rate * 100) / 100.0)
            .put("length", metadata == null ? 0 : Math.max(0, metadata.getLong(MediaMetadata.METADATA_KEY_DURATION)))
            .put("volume", info == null || info.getMaxVolume() <= 0 ? 0 : Math.round(info.getCurrentVolume() * 100f / info.getMaxVolume()))
            .put("can_play", (actions & (PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PLAY_PAUSE)) != 0)
            .put("can_pause", (actions & (PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE)) != 0)
            .put("can_go_next", (actions & PlaybackState.ACTION_SKIP_TO_NEXT) != 0)
            .put("can_go_previous", (actions & PlaybackState.ACTION_SKIP_TO_PREVIOUS) != 0)
            .put("can_seek", (actions & PlaybackState.ACTION_SEEK_TO) != 0);
    }

    // The first of the metadata's texts that says something.
    private static String text(MediaMetadata metadata, String... keys) {
        if (metadata == null) return "";
        for (String key : keys) {
            CharSequence text = metadata.getText(key);
            if (text != null && text.length() > 0) return text.toString();
        }
        return "";
    }

    private static boolean act(MediaController player, String action) {
        MediaController.TransportControls controls = player.getTransportControls();
        PlaybackState state = player.getPlaybackState();
        boolean is_playing = state != null && state.getState() == PlaybackState.STATE_PLAYING;
        switch (action) {
            case "Play":
                controls.play();
                break;
            case "Pause":
                controls.pause();
                break;
            case "PlayPause":
                if (is_playing) controls.pause();
                else controls.play();
                break;
            case "Stop":
                controls.stop();
                break;
            case "Next":
                controls.skipToNext();
                break;
            case "Previous":
                controls.skipToPrevious();
                break;
            default:
                throw new IllegalArgumentException("There is no media action " + action + ".");
        }
        return true;
    }

    // ========================================================================
    // Changes, all on the main thread
    // ========================================================================

    private void follow() {
        if (!is_watching) return;
        if (!NoticeListener.is_allowed(context)) {
            follow_each(null);
            if (is_following) manager(context).removeOnActiveSessionsChangedListener(sessions_changed);
            is_following = false;
            return;
        }
        if (is_following) return;
        try {
            manager(context).addOnActiveSessionsChangedListener(sessions_changed, NoticeListener.component(context), main);
            is_following = true;
            follow_each(manager(context).getActiveSessions(NoticeListener.component(context)));
        } catch (SecurityException refused) {
            // The listener says so again once Android lets it in.
            Log.w(TAG, "the media sessions are not to be seen yet", refused);
        }
    }

    private void follow_each(List<MediaController> controllers) {
        for (MediaController each : followed) each.unregisterCallback(player_changed);
        followed.clear();
        if (controllers == null) return;
        for (MediaController each : controllers) {
            each.registerCallback(player_changed, main);
            followed.add(each);
        }
    }

    private void tell_soon() {
        if (!is_watching || is_telling) return;
        is_telling = true;
        main.postDelayed(() -> {
            is_telling = false;
            tell();
        }, GATHER_MS);
    }

    // Tells the daemon only when something other than the time moved, as some players say where they are every second.
    private void tell() {
        try {
            JSONArray players = list(context);
            boolean moved = false;
            long now = SystemClock.elapsedRealtime();
            for (int index = 0; index < players.length(); index++) {
                JSONObject player = players.getJSONObject(index);
                long position = (Long) player.remove("position");
                long[] before = last_positions.get(player.getString("name"));
                long expected = before == null ? position : before[0] + (player.getBoolean("is_playing") ? (long) ((now - before[1]) * player.getDouble("rate")) : 0);
                if (before != null && Math.abs(expected - position) <= SLACK_MS) continue;
                moved = true;
                last_positions.put(player.getString("name"), new long[] { position, now });
            }
            if (!moved && players.toString().equals(last)) return;
            last = players.toString();
            bridge.emit("media.changed", null);
        } catch (Exception error) {
            Log.w(TAG, "the players could not be read", error);
        }
    }
}
