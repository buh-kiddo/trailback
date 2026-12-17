import { registerPlugin } from '@capacitor/core';
import { speak as speakInBrowser } from './device.ts';
import { isNativeApp } from './platform.ts';

/**
 * Spoken directions.
 *
 * In a browser: the Web Speech API. The Android app's WebView has no Web
 * Speech, so the installed app uses the phone's own text-to-speech engine
 * through the @capacitor-community/text-to-speech plugin (v6, for Capacitor 7).
 * Until that plugin is installed in the app build (`npm install
 * @capacitor-community/text-to-speech@^6`), calls fail and fall back to the
 * browser API, which does nothing in the WebView: no worse than before.
 */
interface TextToSpeechPlugin {
  speak(options: { text: string; lang?: string; rate?: number; pitch?: number; volume?: number; queueStrategy?: 0 | 1 }): Promise<void>;
  stop(): Promise<void>;
}
const TextToSpeech = registerPlugin<TextToSpeechPlugin>('TextToSpeech');

/** Says `text` now, cutting off anything still being said (prompts never queue up). */
export function say(text: string): void {
  if (!isNativeApp()) {
    speakInBrowser(text);
    return;
  }
  // queueStrategy 0 = flush: drop what is being said.
  TextToSpeech.speak({ text, lang: 'en-GB', rate: 1, queueStrategy: 0 }).catch(() => speakInBrowser(text));
}

/** Stops speaking at once (voice turned off). */
export function silence(): void {
  if (isNativeApp()) void TextToSpeech.stop().catch(() => undefined);
  try {
    window.speechSynthesis?.cancel();
  } catch {
    /* no speech */
  }
}
