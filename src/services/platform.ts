import { Capacitor } from '@capacitor/core';

/** True inside the installed Android/iOS app (Capacitor), false in a web browser. */
export function isNativeApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** iPhone or iPad (iPadOS reports itself as a Mac, but with a touch screen). */
export function isIPhone(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

declare const __APP_VERSION__: string | undefined;

/** Version and platform for field-test logs, e.g. "0.12.0 web (iPhone; iOS 18_1)". */
export function appDescription(): string {
  const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : 'dev';
  const where = isNativeApp() ? 'app' : 'web';
  const agent = typeof navigator === 'undefined' ? '' : (/\(([^)]+)\)/.exec(navigator.userAgent)?.[1] ?? '');
  return `${version} ${where}${agent ? ` (${agent})` : ''}`;
}
