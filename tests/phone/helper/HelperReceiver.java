package org.example.phonehelper;

// Logs the notification's button and reply as they come in, for the check to read in logcat.
import android.app.RemoteInput;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;

public final class HelperReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Bundle answers = RemoteInput.getResultsFromIntent(intent);
        Log.i(HelperActivity.TAG, answers == null ? "pressed " + intent.getAction() : "replied " + answers.getCharSequence("text"));
    }
}
