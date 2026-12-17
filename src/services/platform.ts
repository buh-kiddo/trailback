import { Capacitor } from '@capacitor/core';

/** True inside the installed Android/iOS app (Capacitor), false in a web browser. */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}
