package com.xtechlaboratories.xcontrol;

// The phone's contacts for X-Control's daemon, their names and numbers only, with READ_CONTACTS: contacts.list, and contacts.changed after contacts.watch.
import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.provider.ContactsContract;
import android.provider.ContactsContract.CommonDataKinds.Phone;

import com.xtechlaboratories.xlibs.DaemonBridge;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

public final class ContactHandlers implements DaemonBridge.Handlers {
    @Override
    public void register(DaemonBridge bridge) {
        ProviderWatch watch = new ProviderWatch(bridge, ContactsContract.Contacts.CONTENT_URI, "contacts.changed");
        bridge.handle("contacts.list", (context, args) -> list(context, args.getInt("count")));
        bridge.handle("contacts.watch", (context, args) -> watch.start(context));
    }

    // The contacts with a number, by name, each {id, name, numbers}, at most as many as asked for.
    private static JSONArray list(Context context, int count) throws JSONException {
        Map<Long, JSONObject> contacts = new LinkedHashMap<>();
        String[] columns = {Phone.CONTACT_ID, Phone.DISPLAY_NAME, Phone.NUMBER};
        try (Cursor rows = context.getContentResolver().query(Phone.CONTENT_URI, columns, null, null, Phone.DISPLAY_NAME + " COLLATE NOCASE, " + Phone.CONTACT_ID)) {
            while (rows != null && rows.moveToNext()) {
                String number = rows.getString(2);
                if (number == null || number.isEmpty()) continue;
                JSONObject contact = contacts.get(rows.getLong(0));
                if (contact == null) {
                    if (contacts.size() >= count) break;
                    String name = rows.getString(1);
                    contact = new JSONObject().put("id", rows.getLong(0)).put("name", name == null ? number : name).put("numbers", new JSONArray());
                    contacts.put(rows.getLong(0), contact);
                }
                contact.getJSONArray("numbers").put(number);
            }
        }
        return new JSONArray(contacts.values());
    }

    // The contact's name for a number, or null where there is none or contacts are not allowed.
    static String name_for(Context context, String number) {
        if (number == null || number.isEmpty() || context.checkSelfPermission(Manifest.permission.READ_CONTACTS) != PackageManager.PERMISSION_GRANTED) return null;
        Uri lookup = Uri.withAppendedPath(ContactsContract.PhoneLookup.CONTENT_FILTER_URI, Uri.encode(number));
        try (Cursor rows = context.getContentResolver().query(lookup, new String[] {ContactsContract.PhoneLookup.DISPLAY_NAME}, null, null, null)) {
            return rows != null && rows.moveToFirst() ? rows.getString(0) : null;
        }
    }
}
