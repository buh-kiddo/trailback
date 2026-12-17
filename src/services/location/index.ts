import { isNativeApp } from '../platform.ts';
import { browserLocationSource } from './browserLocationSource.ts';
import { nativeLocationSource } from './nativeLocationSource.ts';
import type { LocationSource } from './LocationSource.ts';

/**
 * Location for recording and the way back: native background GPS inside the
 * Android app, the browser's Geolocation API on the web.
 */
export const tripLocationSource: LocationSource = isNativeApp() ? nativeLocationSource : browserLocationSource;

/** Location for simply showing "you are here" on the home screen (no background service). */
export const previewLocationSource: LocationSource = browserLocationSource;
