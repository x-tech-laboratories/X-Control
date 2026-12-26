package com.xtechlaboratories.xcontrol;

// The phone's clipboard for X-Control's daemon: clipboard.write puts text on it, on the main thread as Android's clipboard needs. Reading it is not
// offered, since Android lets only the app in front read the clipboard.
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;

import com.xtechlaboratories.xlibs.DaemonBridge;

import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

public final class ClipboardHandlers implements DaemonBridge.Handlers {
    @Override
    public void register(DaemonBridge bridge) {
        bridge.handle("clipboard.write", (context, args) -> {
            write(context, args.optString("text", ""));
            return true;
        });
    }

    private static void write(Context context, String text) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<Exception> failed = new AtomicReference<>();
        new Handler(Looper.getMainLooper()).post(() -> {
            try {
                ClipboardManager clipboard = context.getSystemService(ClipboardManager.class);
                clipboard.setPrimaryClip(ClipData.newPlainText("X-Control", text));
            } catch (Exception error) {
                failed.set(error);
            } finally {
                done.countDown();
            }
        });
        if (!done.await(5, TimeUnit.SECONDS)) throw new IllegalStateException("the clipboard did not answer");
        if (failed.get() != null) throw failed.get();
    }
}
