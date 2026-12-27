package org.example.phonehelper;

// Posts one chat notification with a button and a reply field, and plays a pretend song whose controls are logged as they are pressed.
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.RemoteInput;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.media.MediaMetadata;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Bundle;
import android.util.Log;

public final class HelperActivity extends Activity {
    static final String TAG = "PhoneHelper";
    private MediaSession session;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        post_chat();
        session = new MediaSession(this, "helper");
        session.setCallback(new MediaSession.Callback() {
            @Override
            public void onPlay() {
                play(true, "Helper Song", 5000);
            }

            @Override
            public void onPause() {
                play(false, "Helper Song", 5000);
            }

            @Override
            public void onSkipToNext() {
                play(true, "Next Helper Song", 0);
            }

            @Override
            public void onSeekTo(long position) {
                play(true, "Helper Song", position);
            }
        });
        play(true, "Helper Song", 5000);
        session.setActive(true);
    }

    @Override
    protected void onDestroy() {
        session.release();
        super.onDestroy();
    }

    private void play(boolean is_playing, String title, long position) {
        Log.i(TAG, (is_playing ? "playing " : "paused ") + title + " at " + position);
        session.setMetadata(new MediaMetadata.Builder()
            .putString(MediaMetadata.METADATA_KEY_TITLE, title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST, "Helper Artist")
            .putLong(MediaMetadata.METADATA_KEY_DURATION, 3_600_000)
            .build());
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SEEK_TO)
            .setState(is_playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, position, 1)
            .build());
    }

    private void post_chat() {
        NotificationManager manager = getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel("chat", "Chat", NotificationManager.IMPORTANCE_DEFAULT));
        PendingIntent read = PendingIntent.getBroadcast(this, 1, new Intent(this, HelperReceiver.class).setAction("read"), PendingIntent.FLAG_IMMUTABLE);
        // A reply is filled in by whoever sends it, so its intent may change.
        PendingIntent reply = PendingIntent.getBroadcast(this, 2, new Intent(this, HelperReceiver.class).setAction("reply"), PendingIntent.FLAG_MUTABLE);
        manager.notify(1, new Notification.Builder(this, "chat")
            .setSmallIcon(android.R.drawable.ic_dialog_email)
            .setContentTitle("Lunch today")
            .setContentText("At noon by the river")
            .addAction(new Notification.Action.Builder((Icon) null, "Mark as read", read).build())
            .addAction(new Notification.Action.Builder((Icon) null, "Reply", reply).addRemoteInput(new RemoteInput.Builder("text").setLabel("Reply").build()).build())
            .build());
    }
}
