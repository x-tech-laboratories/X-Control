package com.xtechlaboratories.xcontrol;

// Tells X-Control's daemon when one of Android's own lists changes, such as its messages, several changes at once as one event.
import android.content.Context;
import android.database.ContentObserver;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;

import com.xtechlaboratories.xlibs.DaemonBridge;

final class ProviderWatch {
    private static final long GATHER_MS = 500;

    private final Handler main = new Handler(Looper.getMainLooper());
    private final Uri list;
    private final Runnable tell;
    private ContentObserver observer;

    ProviderWatch(DaemonBridge bridge, Uri list, String event) {
        this.list = list;
        this.tell = () -> new Thread(() -> bridge.emit(event, null), "x-control-watch").start();
    }

    // Android refuses it without the list's permission, so it is asked for again once that is granted.
    synchronized boolean start(Context context) {
        if (observer != null) return true;
        ContentObserver made = new ContentObserver(main) {
            @Override
            public void onChange(boolean own_change) {
                main.removeCallbacks(tell);
                main.postDelayed(tell, GATHER_MS);
            }
        };
        context.getContentResolver().registerContentObserver(list, true, made);
        observer = made;
        return true;
    }
}
