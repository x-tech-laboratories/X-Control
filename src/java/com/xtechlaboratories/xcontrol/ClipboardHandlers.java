package com.xtechlaboratories.xcontrol;

// The phone's clipboard for X-Control's daemon: clipboard.write puts text on it, and clipboard.read reads it, which Android allows only while X-Control is in front.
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
        bridge.handle("clipboard.read", (context, args) -> read(context));
    }

    // Its text, or null where it holds none; Android answers an app not in front as if it were empty.
    private static String read(Context context) {
        ClipData held = context.getSystemService(ClipboardManager.class).getPrimaryClip();
        CharSequence text = held == null || held.getItemCount() == 0 ? null : held.getItemAt(0).coerceToText(context);
        return text == null ? null : text.toString();
    }

    static void write(Context context, String text) throws Exception {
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
