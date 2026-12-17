#!/usr/bin/env node
/**
 * Prepares the generated iOS project (from `npx cap add ios`) for Trailback:
 *  1. the location permission texts iOS shows the user (required: without
 *     them the app is closed the moment it asks for GPS);
 *  2. background location, so recording and guidance carry on with the
 *     screen locked (the reason for an iPhone app at all);
 *  3. version and build number from package.json and the CI run number.
 *
 * Run from the project root after `npx cap add ios`. Safe to run more than once.
 * See docs/06-iphone-app.md.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const plistPath = join(root, 'ios/App/App/Info.plist');
if (!existsSync(plistPath)) {
  console.error('No ios/App/App/Info.plist. Run "npx cap add ios" first.');
  process.exit(1);
}
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const build = process.env.GITHUB_RUN_NUMBER ?? '1';

const keys = {
  NSLocationWhenInUseUsageDescription: '<string>Trailback records your route and guides you back along it.</string>',
  NSLocationAlwaysAndWhenInUseUsageDescription:
    '<string>Trailback keeps recording your route and guiding you back while the screen is locked.</string>',
  NSLocationAlwaysUsageDescription: '<string>Trailback keeps recording your route while the screen is locked.</string>',
  UIBackgroundModes: '<array>\n\t\t<string>location</string>\n\t</array>',
  CFBundleShortVersionString: `<string>${version}</string>`,
  CFBundleVersion: `<string>${build}</string>`,
};

let plist = readFileSync(plistPath, 'utf8');
for (const [key, value] of Object.entries(keys)) {
  // Replace the value if the key is there (Capacitor sets the version keys), else add it.
  const existing = new RegExp(`(<key>${key}</key>\\s*)(<string>[^<]*</string>|<array>[\\s\\S]*?</array>)`);
  plist = existing.test(plist)
    ? plist.replace(existing, `$1${value}`)
    : plist.replace(/<\/dict>\s*<\/plist>\s*$/, `\t<key>${key}</key>\n\t${value}\n</dict>\n</plist>\n`);
}
writeFileSync(plistPath, plist);
console.log(`Info.plist: location texts, background location, version ${version} (${build})`);
