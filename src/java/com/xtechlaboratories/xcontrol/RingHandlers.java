package com.xtechlaboratories.xcontrol;

// Find my device for X-Control's daemon: ring.start plays the alarm sound on the alarm stream, looping, until its notification's Stop (or swiping it
// away, or ring.stop) ends it. A silenced alarm stream is raised for the ring and set back after.
import android.app.Notification;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import com.xtechlaboratories.xlibs.DaemonBridge;

public final class RingHandlers implements DaemonBridge.Handlers {
    // The same key the findmyphone plugin's notice has, so this one replaces it.
    private static final String KEY = "find_my_device";
    private static final String STOP = "com.xtechlaboratories.xcontrol.STOP_RINGING";

    private MediaPlayer player;
    private int volume_before = -1;
    private BroadcastReceiver stopper;

    @Override
    public void register(DaemonBridge bridge) {
        bridge.handle("ring.start", (context, args) -> start(context));
        bridge.handle("ring.stop", (context, args) -> stop(context));
    }

    private synchronized boolean start(Context context) throws Exception {
        listen_for_stop(context);
        if (player == null) {
            AudioManager audio = context.getSystemService(AudioManager.class);
            if (audio.getStreamVolume(AudioManager.STREAM_ALARM) == 0) {
                volume_before = 0;
                audio.setStreamVolume(AudioManager.STREAM_ALARM, audio.getStreamMaxVolume(AudioManager.STREAM_ALARM), 0);
            }
            MediaPlayer playing = new MediaPlayer();
            playing.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
            playing.setDataSource(context, sound());
            playing.setLooping(true);
            playing.prepare();
            playing.start();
            player = playing;
        }
        PendingIntent stop = PendingIntent.getBroadcast(context, 0, new Intent(STOP).setPackage(context.getPackageName()), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification notice = NoticeHandlers.builder(context, NoticeHandlers.URGENT)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Here I am")
            .setContentText("Another of your devices is ringing this phone. Tap to stop.")
            .setCategory(Notification.CATEGORY_ALARM)
            .setOngoing(true)
            .setContentIntent(stop)
            .setDeleteIntent(stop)
            .addAction(new Notification.Action.Builder(null, "Stop", stop).build())
            .build();
        NoticeHandlers.manager(context).notify(KEY, NoticeHandlers.ID, notice);
        return true;
    }

    private synchronized boolean stop(Context context) {
        if (player != null) {
            player.stop();
            player.release();
            player = null;
        }
        if (volume_before >= 0) {
            context.getSystemService(AudioManager.class).setStreamVolume(AudioManager.STREAM_ALARM, volume_before, 0);
            volume_before = -1;
        }
        try {
            NoticeHandlers.manager(context).cancel(KEY, NoticeHandlers.ID);
        } catch (IllegalStateException ignored) {
            // Without leave to post notifications there is none to take back.
        }
        return true;
    }

    // The alarm sound the user chose, or the ringtone, or the notification sound.
    private static Uri sound() {
        Uri sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
        if (sound == null) sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        if (sound == null) sound = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        return sound;
    }

    // The notification's Stop comes back as a broadcast to this process only.
    private void listen_for_stop(Context context) {
        if (stopper != null) return;
        stopper = new BroadcastReceiver() {
            @Override
            public void onReceive(Context received, Intent intent) {
                stop(context);
            }
        };
        IntentFilter filter = new IntentFilter(STOP);
        if (Build.VERSION.SDK_INT >= 33) context.registerReceiver(stopper, filter, Context.RECEIVER_NOT_EXPORTED);
        else context.registerReceiver(stopper, filter);
    }
}
