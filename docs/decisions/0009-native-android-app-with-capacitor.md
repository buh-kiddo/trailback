# 0009. Native Android app with Capacitor, built by GitHub Actions

- **Status:** Accepted
- **Date:** 2026-12-16

## Context

Browsers stop giving location to web pages when the screen locks, so a web app cannot record a trip in a pocket. This was the main limitation of v0.1–v0.2 ([0001](0001-installable-web-app-with-react-typescript-vite.md)).

## Decision

- Wrap the existing web app with **Capacitor 7** to produce an Android app from the same code.
- Use **@capacitor-community/background-geolocation** (MIT licence, supports Capacitor 3–7) for GPS in the app. It runs an Android foreground service with a "Trailback is recording your route" notification, so recording continues with the screen locked. It is another `LocationSource` ([0002](0002-pure-domain-and-ports.md)): `src/services/location/nativeLocationSource.ts`. The browser keeps using the Geolocation API.
- `android.useLegacyBridge: true` in `capacitor.config.ts`, as the plugin requires, so updates do not stop after five minutes in the background. Notification permission (Android 13+) is requested through `@capacitor/local-notifications`.
- The `android/` project is **generated on every build** (`npx cap add android`, then `scripts/configure-android.mjs` adds permissions, version and signing). It is not committed, so there is nothing Android-specific to maintain by hand.
- **GitHub Actions** (`ci/android.yml`, installed as `.github/workflows/android.yml`) builds the APK on each push to `main` and publishes it as the release **"Trailback for Android (latest)"**. No Android Studio is needed.
- Builds are signed with a fixed key kept in the repository (`android-signing/trailback-debug.keystore`), so each new build installs over the previous one and keeps saved trips.

## Consequences

- Real background tracking on Android, installable straight from GitHub.
- The signing key is a **debug** key and is public in the repository. That is fine for testing among people you trust, but before publishing on Google Play or distributing widely, create a private release key, keep it in GitHub Secrets, and switch the build to `assembleRelease`.
- iPhone needs a Mac with Xcode and an Apple developer account; the same code supports iOS (`npx cap add ios`) when that is available.
