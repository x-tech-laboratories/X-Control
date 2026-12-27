package com.xtechlaboratories.xcontrol;

// An unseen window that asks Android's question whether X-Control may lock the phone, and goes once it is answered.
import android.app.Activity;
import android.app.admin.DevicePolicyManager;
import android.content.Intent;
import android.os.Bundle;

public final class LockConsentActivity extends Activity {
    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) return;
        startActivityForResult(new Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN)
            .putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, LockHandlers.admin(this))
            .putExtra(DevicePolicyManager.EXTRA_ADD_EXPLANATION, "Lets your other X-Control devices lock this phone. X-Control may do nothing else with it. To uninstall X-Control, turn this off first."), 1);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        finish();
    }
}
