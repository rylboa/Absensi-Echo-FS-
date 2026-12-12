package com.echofs.absensi;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.location.LocationManager;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.net.TransportInfo;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import androidx.annotation.NonNull;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "EchoWifi",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        )
    }
)
public class EchoWifiPlugin extends Plugin {

    @PluginMethod
    public void getWifiInfo(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            JSObject result = new JSObject();
            result.put("granted", false);
            result.put("isWifi", false);
            result.put("locationEnabled", isLocationEnabled(getContext()));
            result.put("ssid", (Object) null);
            result.put("reason", "PERMISSION_REQUIRED");
            call.resolve(result);
            return;
        }

        readWifiSsid(call);
    }

    @PluginMethod
    public void requestLocationPermission(PluginCall call) {
        if (getPermissionState("location") == PermissionState.GRANTED) {
            readWifiSsid(call);
            return;
        }
        requestPermissionForAlias("location", call, "locationPermissionCallback");
    }

    @PermissionCallback
    private void locationPermissionCallback(PluginCall call) {
        if (getPermissionState("location") == PermissionState.GRANTED) {
            readWifiSsid(call);
        } else {
            JSObject result = new JSObject();
            result.put("granted", false);
            result.put("isWifi", false);
            result.put("locationEnabled", isLocationEnabled(getContext()));
            result.put("ssid", (Object) null);
            result.put("reason", "PERMISSION_DENIED");
            call.resolve(result);
        }
    }

    @PluginMethod
    public void openLocationSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    private void readWifiSsid(PluginCall call) {
        Context context = getContext();
        boolean locationEnabled = isLocationEnabled(context);

        if (!locationEnabled) {
            JSObject result = new JSObject();
            result.put("granted", true);
            result.put("isWifi", false);
            result.put("locationEnabled", false);
            result.put("ssid", (Object) null);
            result.put("reason", "LOCATION_DISABLED");
            call.resolve(result);
            return;
        }

        ConnectivityManager cm = (ConnectivityManager) context.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) {
            resolveWithLegacyWifiManager(call, context, true);
            return;
        }

        Network activeNetwork = cm.getActiveNetwork();
        NetworkCapabilities activeCaps = activeNetwork != null ? cm.getNetworkCapabilities(activeNetwork) : null;
        if (activeCaps == null || !activeCaps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
            JSObject result = new JSObject();
            result.put("granted", true);
            result.put("isWifi", false);
            result.put("locationEnabled", true);
            result.put("ssid", (Object) null);
            result.put("reason", "NOT_WIFI");
            call.resolve(result);
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            final AtomicBoolean finished = new AtomicBoolean(false);
            final Handler handler = new Handler(Looper.getMainLooper());
            final ConnectivityManager.NetworkCallback[] callbackHolder = new ConnectivityManager.NetworkCallback[1];

            ConnectivityManager.NetworkCallback callback = new ConnectivityManager.NetworkCallback(
                ConnectivityManager.NetworkCallback.FLAG_INCLUDE_LOCATION_INFO
            ) {
                @Override
                public void onCapabilitiesChanged(@NonNull Network network, @NonNull NetworkCapabilities caps) {
                    if (!finished.compareAndSet(false, true)) return;
                    try {
                        cm.unregisterNetworkCallback(this);
                    } catch (Exception ignored) {}

                    String ssid = null;
                    TransportInfo transportInfo = caps.getTransportInfo();
                    if (transportInfo instanceof WifiInfo) {
                        ssid = cleanSsid(((WifiInfo) transportInfo).getSSID());
                    }

                    if (ssid == null) {
                        ssid = getLegacySsid(context);
                    }

                    resolveSsidResult(call, ssid);
                }
            };

            callbackHolder[0] = callback;
            NetworkRequest request = new NetworkRequest.Builder()
                .addTransportType(NetworkCapabilities.TRANSPORT_WIFI)
                .build();

            try {
                cm.registerNetworkCallback(request, callback);
                handler.postDelayed(() -> {
                    if (finished.compareAndSet(false, true)) {
                        try {
                            cm.unregisterNetworkCallback(callbackHolder[0]);
                        } catch (Exception ignored) {}
                        resolveWithLegacyWifiManager(call, context, true);
                    }
                }, 450);
                return;
            } catch (Exception ignored) {
                // Fall through to legacy reader
            }
        }

        resolveWithLegacyWifiManager(call, context, true);
    }

    private void resolveWithLegacyWifiManager(PluginCall call, Context context, boolean isWifi) {
        String ssid = isWifi ? getLegacySsid(context) : null;
        resolveSsidResult(call, ssid);
    }

    private void resolveSsidResult(PluginCall call, String ssid) {
        JSObject result = new JSObject();
        result.put("granted", true);
        result.put("isWifi", true);
        result.put("locationEnabled", true);
        result.put("ssid", ssid != null ? ssid : (Object) null);
        result.put("reason", ssid != null ? "OK" : "UNKNOWN_SSID");
        call.resolve(result);
    }

    @SuppressWarnings("deprecation")
    private String getLegacySsid(Context context) {
        WifiManager wifiManager = (WifiManager) context.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (wifiManager == null) return null;
        WifiInfo info = wifiManager.getConnectionInfo();
        return info != null ? cleanSsid(info.getSSID()) : null;
    }

    private String cleanSsid(String rawSsid) {
        if (rawSsid == null) return null;
        String trimmed = rawSsid.trim();
        if (trimmed.startsWith("\"") && trimmed.endsWith("\"") && trimmed.length() >= 2) {
            trimmed = trimmed.substring(1, trimmed.length() - 1);
        }
        if (trimmed.isEmpty() || "<unknown ssid>".equalsIgnoreCase(trimmed)) {
            return null;
        }
        return trimmed;
    }

    @SuppressWarnings("deprecation")
    private boolean isLocationEnabled(Context context) {
        LocationManager lm = (LocationManager) context.getSystemService(Context.LOCATION_SERVICE);
        if (lm == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            return lm.isLocationEnabled();
        }
        try {
            int mode = Settings.Secure.getInt(context.getContentResolver(), Settings.Secure.LOCATION_MODE);
            return mode != Settings.Secure.LOCATION_MODE_OFF;
        } catch (Settings.SettingNotFoundException e) {
            return false;
        }
    }
}
