#!/usr/bin/env node
/**
 * Prepares the generated Android project (from `npx cap add android`) for Trailback:
 *  1. location, foreground-service, notification and vibration permissions in AndroidManifest.xml,
 *     and the text-to-speech query (spoken directions);
 *  2. the name of the "recording" notification channel;
 *  3. version name/code from package.json and the CI run number, so new builds install over old ones;
 *  4. a fixed signing key, so updates keep the same signature (and your saved trips).
 *
 * Run from the project root after `npx cap add android`. Safe to run more than once.
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const root = process.cwd();
const android = join(root, 'android');
if (!existsSync(android)) {
  console.error('No android/ folder. Run "npx cap add android" first.');
  process.exit(1);
}

// 1. Permissions
const manifestPath = join(android, 'app/src/main/AndroidManifest.xml');
let manifest = readFileSync(manifestPath, 'utf8');
const permissions = [
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_LOCATION',
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.WAKE_LOCK',
  'android.permission.VIBRATE',
];
const missing = permissions.filter((p) => !manifest.includes(`"${p}"`));
const additions = [
  ...missing.map((p) => `    <uses-permission android:name="${p}" />`),
  ...(manifest.includes('android.hardware.location.gps')
    ? []
    : ['    <uses-feature android:name="android.hardware.location.gps" android:required="false" />']),
  // Android 11+: the app must declare that it looks for a text-to-speech engine (spoken directions).
  ...(manifest.includes('android.intent.action.TTS_SERVICE')
    ? []
    : ['    <queries>\n        <intent>\n            <action android:name="android.intent.action.TTS_SERVICE" />\n        </intent>\n    </queries>']),
];
if (additions.length) {
  manifest = manifest.replace(/(\s*)<\/manifest>\s*$/, `\n${additions.join('\n')}\n</manifest>\n`);
  writeFileSync(manifestPath, manifest);
}
console.log(`Manifest: added ${additions.length} entries`);

// 2. Notification channel name for the background-location plugin
const stringsPath = join(android, 'app/src/main/res/values/strings.xml');
let strings = readFileSync(stringsPath, 'utf8');
if (!strings.includes('capacitor_background_geolocation_notification_channel_name')) {
  strings = strings.replace(
    '</resources>',
    '    <string name="capacitor_background_geolocation_notification_channel_name">Route recording</string>\n</resources>',
  );
  writeFileSync(stringsPath, strings);
}

// 3. Version
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const gradlePath = join(android, 'app/build.gradle');
let gradle = readFileSync(gradlePath, 'utf8').replace(/versionName "[^"]*"/, `versionName "${pkg.version}"`);
// On GitHub, each build gets a higher version code so it installs over the previous one.
if (process.env.GITHUB_RUN_NUMBER) gradle = gradle.replace(/versionCode \d+/, `versionCode ${Number(process.env.GITHUB_RUN_NUMBER)}`);
writeFileSync(gradlePath, gradle);
console.log(`Version: ${pkg.version}${process.env.GITHUB_RUN_NUMBER ? ` (build ${process.env.GITHUB_RUN_NUMBER})` : ''}`);

// 4. Signing key: Android Gradle uses ~/.android/debug.keystore for debug builds.
const keystore = join(root, 'android-signing/trailback-debug.keystore');
if (existsSync(keystore)) {
  const dir = join(homedir(), '.android');
  mkdirSync(dir, { recursive: true });
  copyFileSync(keystore, join(dir, 'debug.keystore'));
  console.log('Signing: using android-signing/trailback-debug.keystore');
}
