# The iPhone app

The website works on iPhone, but Safari stops GPS for web pages when the
screen locks or another app is in front. That is where the gaps in field
test 2 came from. An installed app can keep GPS running in the background, as
the Android app already does. The iPhone app is the same web app inside a
Capacitor shell, like the Android one ([ADR 0009](decisions/0009-native-android-app-with-capacitor.md)).

## What is set up

- **`ci/ios.yml`** builds the app on GitHub's Mac machines on every push. Copy
  it to `.github/workflows/ios.yml`, the same way as `android.yml`.
- **`scripts/configure-ios.mjs`** adds to the generated project:
  - the location permission texts iOS shows;
  - background location;
  - the version number.

The build is for the **iPhone simulator**. It proves that the app builds,
without an Apple account, and you can download the result from the workflow
run ("trailback-ios-simulator"). It runs in Xcode's simulator on a Mac. It does
**not** install on a real iPhone: Apple only allows signed apps there.

## Putting it on your iPhone

Apple requires a signed build. There are two ways.

### TestFlight (recommended)

You need the Apple Developer Program, $99 a year, at
[developer.apple.com/programs](https://developer.apple.com/programs/).
Enrolling as an individual takes a day or two.

1. In App Store Connect, create the app with the bundle ID
   `io.github.buhkiddo.trailback` (from `capacitor.config.ts`).
2. Create an **App Store Connect API key** (Users and Access → Integrations),
   role "App Manager". Download the `.p8` file.
3. Add these GitHub repository secrets (Settings → Secrets and variables → Actions):
   - `ASC_KEY_ID` and `ASC_ISSUER_ID`: shown next to the key;
   - `ASC_KEY_P8`: the contents of the `.p8` file;
   - `APPLE_TEAM_ID`: shown under Membership.
4. Tell Claude the account is ready. A second job is then added to `ios.yml`
   that archives with automatic signing (`-allowProvisioningUpdates` with the
   API key) and uploads to TestFlight. It isn't written yet because it can't be
   tested without the account.
5. Install **TestFlight** from the App Store on your iPhone and accept the
   invitation. Each push then arrives as an update.

### A Mac with Xcode (free, for testing)

With any Mac and a free Apple ID:

1. Run `npm install @capacitor/ios@^7`, `npm run build`, `npx cap add ios`,
   `node scripts/configure-ios.mjs`, `npx cap open ios`.
2. In Xcode, choose your Apple ID as the team and run the app on your plugged-in iPhone.

A free Apple ID's apps stop opening after 7 days, until you run them from Xcode again.

## Background location on iPhone

The background-geolocation plugin supports iOS. iOS asks twice:
- "While Using the App" on the first start;
- later, after the app has used location in the background, whether to
  "Change to Always Allow".

Recording with the screen locked works with "While Using" too, because the app
started GPS while it was open. A blue location pill shows in the status bar
meanwhile.
