package com.xtechlaboratories.xcontrol;

// The phone's network for X-Control's daemon: connectivity.read gives whether it is online, the kind of network and the Wi-Fi network's name where Android
// gives it without the location permission; connectivity.watch sends connectivity.changed whenever that changes. Both need ACCESS_NETWORK_STATE.
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.TransportInfo;
import android.net.wifi.WifiInfo;
import android.os.Build;

import com.xtechlaboratories.xlibs.DaemonBridge;

import org.json.JSONException;
import org.json.JSONObject;

public final class ConnectivityHandlers implements DaemonBridge.Handlers {
    private static final String UNKNOWN_SSID = "<unknown ssid>";
    private ConnectivityManager.NetworkCallback watcher;
    private String last = "";

    @Override
    public void register(DaemonBridge bridge) {
        bridge.handle("connectivity.read", (context, args) -> read(context));
        bridge.handle("connectivity.watch", (context, args) -> watch(bridge, context));
    }

    static JSONObject read(Context context) throws JSONException {
        ConnectivityManager manager = context.getSystemService(ConnectivityManager.class);
        Network network = manager == null ? null : manager.getActiveNetwork();
        NetworkCapabilities capabilities = network == null ? null : manager.getNetworkCapabilities(network);
        JSONObject reading = new JSONObject().put("online", false).put("network", JSONObject.NULL).put("wifi_network", JSONObject.NULL);
        if (capabilities == null) return reading;
        boolean online = capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
        return reading.put("online", online).put("network", kind(capabilities)).put("wifi_network", wifi_name(capabilities));
    }

    private static String kind(NetworkCapabilities capabilities) {
        if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return "vpn";
        if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) return "wifi";
        if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) return "cellular";
        if (capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) return "ethernet";
        return "other";
    }

    // Android hides the name as <unknown ssid> from an app without the location permission, which X-Control does not ask for.
    private static Object wifi_name(NetworkCapabilities capabilities) {
        if (Build.VERSION.SDK_INT < 31) return JSONObject.NULL;
        TransportInfo info = capabilities.getTransportInfo();
        if (!(info instanceof WifiInfo)) return JSONObject.NULL;
        String name = ((WifiInfo) info).getSSID();
        if (name == null || name.isEmpty() || name.equals(UNKNOWN_SSID)) return JSONObject.NULL;
        if (name.length() >= 2 && name.startsWith("\"") && name.endsWith("\"")) name = name.substring(1, name.length() - 1);
        return name.isEmpty() ? JSONObject.NULL : name;
    }

    private synchronized boolean watch(DaemonBridge bridge, Context context) {
        if (watcher != null) return true;
        ConnectivityManager manager = context.getSystemService(ConnectivityManager.class);
        if (manager == null) throw new IllegalStateException("the phone has no connectivity service");
        watcher = new ConnectivityManager.NetworkCallback() {
            @Override
            public void onCapabilitiesChanged(Network network, NetworkCapabilities capabilities) {
                tell(bridge, context);
            }

            @Override
            public void onLost(Network network) {
                tell(bridge, context);
            }
        };
        manager.registerDefaultNetworkCallback(watcher);
        return true;
    }

    private void tell(DaemonBridge bridge, Context context) {
        try {
            JSONObject now = read(context);
            synchronized (this) {
                if (now.toString().equals(last)) return;
                last = now.toString();
            }
            bridge.emit("connectivity.changed", now);
        } catch (Exception ignored) {
            // The next change or the minute's read tells it.
        }
    }
}
