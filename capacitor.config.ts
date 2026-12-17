import type { CapacitorConfig } from '@capacitor/cli';

/**
 * Android and iPhone app shell (Capacitor). The app itself is the same web build in `dist/`.
 * iPhone: docs/06-iphone-app.md.
 * See docs/decisions/0009-native-android-app-with-capacitor.md.
 */
const config: CapacitorConfig = {
  appId: 'io.github.buhkiddo.trailback',
  appName: 'Trailback',
  webDir: 'dist',
  backgroundColor: '#eef1f6',
  // Identifies the app to the map and routing services, as their usage policies ask.
  appendUserAgent: 'Trailback/0.12.0 (+https://github.com/buh-kiddo/trailback)',
  android: {
    // Needed by the background-geolocation plugin: without it, location
    // updates stop after about five minutes in the background.
    useLegacyBridge: true,
  },
};

export default config;
