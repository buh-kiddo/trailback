import { registerPlugin } from '@capacitor/core';
import type { BackgroundGeolocationPlugin } from '@capacitor-community/background-geolocation';
import { LocalNotifications } from '@capacitor/local-notifications';
import type { LocationSource } from './LocationSource.ts';

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation');

/**
 * GPS for the Android app. Unlike the browser, it keeps receiving positions
 * with the screen locked or another app open: Android runs a foreground
 * service and shows a "Trailback is recording" notification while it does.
 */
export const nativeLocationSource: LocationSource = {
  start({ onFix, onError }) {
    let watcherId: string | null = null;
    let stopped = false;

    void (async () => {
      // Android 13+ needs permission to show the ongoing notification.
      await LocalNotifications.requestPermissions().catch(() => undefined);
      try {
        const id = await BackgroundGeolocation.addWatcher(
          {
            backgroundTitle: 'Trailback is recording your route',
            backgroundMessage: 'Tap to open Trailback.',
            requestPermissions: true,
            stale: false,
            distanceFilter: 0,
          },
          (location, error) => {
            if (error) {
              // `code` is how the plugin reports a refused permission; read it defensively across plugin versions.
              const code = (error as { code?: string }).code;
              if (code === 'NOT_AUTHORIZED') {
                onError({
                  kind: 'permission-denied',
                  message: 'Trailback needs location access. Open Settings → Apps → Trailback → Permissions → Location → Allow.',
                });
              } else {
                onError({ kind: 'unavailable', message: (error as { message?: string }).message || 'Location is not available right now.' });
              }
              return;
            }
            if (!location) return;
            onFix({
              lat: location.latitude,
              lng: location.longitude,
              accuracy: location.accuracy,
              timestamp: typeof location.time === 'number' ? location.time : Date.now(),
              ...(typeof location.speed === 'number' ? { speed: location.speed } : {}),
              ...(typeof location.bearing === 'number' ? { heading: location.bearing } : {}),
            });
          },
        );
        if (stopped) void BackgroundGeolocation.removeWatcher({ id });
        else watcherId = id;
      } catch (e) {
        onError({ kind: 'unavailable', message: e instanceof Error ? e.message : 'Could not start GPS.' });
      }
    })();

    return () => {
      stopped = true;
      if (watcherId) void BackgroundGeolocation.removeWatcher({ id: watcherId });
      watcherId = null;
    };
  },
};

/** Opens this app's page in Android settings (used when location was refused). */
export function openAppSettings(): void {
  void BackgroundGeolocation.openSettings().catch(() => undefined);
}
