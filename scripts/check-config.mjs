#!/usr/bin/env node
/**
 * Guards the Android build against a broken capacitor.config.ts (for example an
 * accidentally emptied file): fails early with a clear message instead of a
 * confusing error later in the build.
 */
import { readFileSync } from 'node:fs';

const text = readFileSync('capacitor.config.ts', 'utf8');
const required = ['appId', 'webDir', 'useLegacyBridge', 'export default'];
const missing = required.filter((word) => !text.includes(word));
if (missing.length) {
  console.error(`capacitor.config.ts is incomplete (missing: ${missing.join(', ')}).`);
  process.exit(1);
}
console.log('capacitor.config.ts looks complete');
