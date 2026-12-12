import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativeWifiInfo {
  granted: boolean;
  isWifi: boolean;
  locationEnabled: boolean;
  ssid: string | null;
  reason:
    | 'OK'
    | 'PERMISSION_REQUIRED'
    | 'PERMISSION_DENIED'
    | 'LOCATION_DISABLED'
    | 'NOT_WIFI'
    | 'UNKNOWN_SSID';
}

interface EchoWifiPluginInterface {
  getWifiInfo(): Promise<NativeWifiInfo>;
  requestLocationPermission(): Promise<NativeWifiInfo>;
  openLocationSettings(): Promise<void>;
}

const EchoWifi = registerPlugin<EchoWifiPluginInterface>('EchoWifi');

export function isNativeAndroidApp(): boolean {
  return Capacitor.isNativePlatform();
}

export async function fetchNativeWifiInfo(): Promise<NativeWifiInfo> {
  return EchoWifi.getWifiInfo();
}

export async function requestNativeWifiPermission(): Promise<NativeWifiInfo> {
  return EchoWifi.requestLocationPermission();
}

export async function openNativeLocationSettings(): Promise<void> {
  return EchoWifi.openLocationSettings();
}
