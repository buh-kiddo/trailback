import { registerPlugin } from '@capacitor/core';
import type { Trip } from '../domain/types.ts';
import { isNativeApp } from './platform.ts';
import { createShareLink } from './shareLink.ts';
import { downloadText } from './device.ts';

/** Where links point when shared from the Android app, which has no web address of its own. */
export const PUBLIC_APP_URL = 'https://buh-kiddo.github.io/trailback/';

/** The web app's address: this page when running on the web, else the public site. */
export function appUrl(): string {
  if (isNativeApp() || !location.protocol.startsWith('http')) return PUBLIC_APP_URL;
  return location.origin + location.pathname;
}

export function shareLinkFor(trip: Trip): Promise<string> {
  return createShareLink(trip, appUrl());
}

interface SharePlugin {
  share(options: { title?: string; text?: string; url?: string; dialogTitle?: string }): Promise<unknown>;
}
/** The @capacitor/share plugin, if the Android app was built with it; calls fail with "not implemented" otherwise. */
const NativeShare = registerPlugin<SharePlugin>('Share');

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

const isCancel = (e: unknown) => e instanceof Error && (e.name === 'AbortError' || /cancel/i.test(e.message));

/**
 * Hands a link to the phone's share sheet (WhatsApp, SMS, email…). Where there
 * is none, copies it to the clipboard. 'failed' means neither worked; the
 * caller then shows the link for the user to copy.
 */
export async function shareLink(url: string, title: string): Promise<ShareOutcome> {
  const text = `Follow my trip “${title}” in Trailback:`;
  try {
    if (isNativeApp()) {
      await NativeShare.share({ title, text, url, dialogTitle: 'Share trip' });
      return 'shared';
    }
    if (typeof navigator.share === 'function') {
      await navigator.share({ title, text, url });
      return 'shared';
    }
  } catch (e) {
    if (isCancel(e)) return 'cancelled';
    // No share sheet after all (e.g. the plugin isn't in this build): copy instead.
  }
  return (await copyText(`${text} ${url}`)) ? 'copied' : 'failed';
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Hands a file to the phone's share sheet (WhatsApp, email, Files…) where the
 * browser can share files, as on iPhone and Android Chrome; else downloads it.
 */
export async function shareFile(filename: string, text: string, mimeType: string): Promise<ShareOutcome | 'downloaded'> {
  try {
    const file = new File([text], filename, { type: mimeType });
    if (!isNativeApp() && typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: filename });
      return 'shared';
    }
  } catch (e) {
    if (isCancel(e)) return 'cancelled';
    // Sharing refused: download instead.
  }
  downloadText(filename, text, mimeType);
  return 'downloaded';
}
