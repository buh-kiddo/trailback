import { isNativeApp } from '../platform.ts';
import type { LocationError } from './LocationSource.ts';

/** Step-by-step help for turning location on, worded for the phone in use. */
export function locationHelp(error: LocationError): { title: string; message: string } {
  if (error.kind === 'insecure-context') {
    return { title: 'Open the secure link', message: error.message };
  }
  if (error.kind === 'unsupported') {
    return { title: 'No location in this browser', message: 'Open Trailback in Chrome (Android) or Safari (iPhone).' };
  }
  if (error.kind === 'timeout' || error.kind === 'unavailable') {
    return {
      title: 'Can’t find you yet',
      message:
        'Make sure Location is switched on in your phone’s quick settings, then go outdoors or near a window. The first fix can take up to a minute.',
    };
  }
  if (isNativeApp()) {
    return {
      title: 'Location is off for Trailback',
      message:
        'Tap Open settings, then Permissions → Location → “Allow only while using the app” (and Precise location on). Also allow notifications, so Android can keep recording while the screen is locked.',
    };
  }
  const iPhone = /iPhone|iPad|iPod/i.test(navigator.userAgent);
  return {
    title: 'Location is blocked',
    message: iPhone
      ? 'On iPhone: open Settings → Privacy & Security → Location Services, switch it on, and set Safari Websites to “While Using”. Then in Safari tap “aA” in the address bar → Website Settings → Location → Allow, and try again.'
      : 'On Android: switch Location on in quick settings. Then in Chrome tap the icon left of the web address → Permissions → Location → Allow (or Chrome menu ⋮ → Settings → Site settings → Location). Reload the page and try again.',
  };
}
