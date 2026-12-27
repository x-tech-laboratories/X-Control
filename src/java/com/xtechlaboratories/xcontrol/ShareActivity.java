package com.xtechlaboratories.xcontrol;

// X-Control in Android's share sheet: text or a link shared to it opens the page that asks which device it goes to.
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;

public final class ShareActivity extends Activity {
    // What still fits in a link; the rest of a longer text is left out.
    private static final int LONGEST = 20_000;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        CharSequence given = Intent.ACTION_SEND.equals(getIntent().getAction()) ? getIntent().getCharSequenceExtra(Intent.EXTRA_TEXT) : null;
        String text = given == null ? "" : given.toString().trim();
        if (!text.isEmpty()) {
            Uri page = Uri.parse("x-control://send/" + Uri.encode(whole(text)));
            startActivity(new Intent(Intent.ACTION_VIEW, page).setPackage(getPackageName()).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        }
        finish();
    }

    // Cut between characters, never inside one made of two parts.
    private static String whole(String text) {
        if (text.length() <= LONGEST) return text;
        return text.substring(0, Character.isHighSurrogate(text.charAt(LONGEST - 1)) ? LONGEST - 1 : LONGEST);
    }
}
