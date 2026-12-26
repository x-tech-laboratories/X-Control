package com.xtechlaboratories.xcontrol;

// The phone's media volume for X-Control's daemon, as one speaker: volume.media reads it in the phone's own steps, volume.set_media sets it and
// volume.set_media_muted mutes or unmutes it; each answers with the volume as it is then.
import android.content.Context;
import android.media.AudioManager;

import com.xtechlaboratories.xlibs.DaemonBridge;

import org.json.JSONException;
import org.json.JSONObject;

public final class VolumeHandlers implements DaemonBridge.Handlers {
    @Override
    public void register(DaemonBridge bridge) {
        bridge.handle("volume.media", (context, args) -> read(context));
        bridge.handle("volume.set_media", (context, args) -> {
            AudioManager audio = audio(context);
            int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            int level = Math.max(0, Math.min(max, args.getInt("volume")));
            audio.setStreamVolume(AudioManager.STREAM_MUSIC, level, 0);
            return read(context);
        });
        bridge.handle("volume.set_media_muted", (context, args) -> {
            audio(context).adjustStreamVolume(AudioManager.STREAM_MUSIC, args.optBoolean("muted", true) ? AudioManager.ADJUST_MUTE : AudioManager.ADJUST_UNMUTE, 0);
            return read(context);
        });
    }

    private static AudioManager audio(Context context) {
        AudioManager audio = context.getSystemService(AudioManager.class);
        if (audio == null) throw new IllegalStateException("the phone has no audio service");
        return audio;
    }

    private static JSONObject read(Context context) throws JSONException {
        AudioManager audio = audio(context);
        return new JSONObject()
            .put("volume", audio.getStreamVolume(AudioManager.STREAM_MUSIC))
            .put("max_volume", audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC))
            .put("muted", audio.isStreamMute(AudioManager.STREAM_MUSIC));
    }
}
