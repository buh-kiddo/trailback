/**
 * Thin wrappers around optional browser features. Each one fails quietly,
 * because none of them is essential to recording or navigating.
 */

/**
 * Keeps the screen on while recording or guiding. Browsers pause GPS for web
 * pages when the screen locks, so this matters on the website.
 *
 * The browser drops the lock whenever the page is hidden (another app, a
 * notification, the app switcher) and does not take it back by itself, so it
 * is asked for again each time the page becomes visible. Returns a function
 * that stops all of this; it is safe to call before the first request resolves.
 */
export function keepScreenOn(): () => void {
  let stopped = false;
  let sentinel: WakeLockSentinel | null = null;
  const acquire = async () => {
    if (stopped || sentinel || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (stopped) {
        void lock.release().catch(() => {});
        return;
      }
      sentinel = lock;
      lock.addEventListener('release', () => {
        if (sentinel === lock) sentinel = null;
      });
    } catch {
      /* denied, or the page is not visible */
    }
  };
  const onVisibility = () => void acquire();
  document.addEventListener('visibilitychange', onVisibility);
  void acquire();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onVisibility);
    void sentinel?.release().catch(() => {});
    sentinel = null;
  };
}

/** Speaks a short prompt. Cancels anything still being said so prompts never queue up. */
export function speak(text: string): void {
  try {
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-GB';
    window.speechSynthesis.speak(utterance);
  } catch {
    /* speech not available */
  }
}

/** Short vibration, used to confirm a saved stop. */
export function buzz(ms = 40): void {
  vibrate([ms]);
}

/** Plays a vibration pattern (ms on, off, on, …). Silently does nothing where unsupported (e.g. iPhone). */
export function vibrate(pattern: readonly number[]): void {
  try {
    navigator.vibrate?.([...pattern]);
  } catch {
    /* not supported */
  }
}

/** Saves text as a file through the browser's download mechanism. */
export function downloadText(filename: string, text: string, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: mimeType }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
    a.remove();
  }, 1000);
}

/** File-name safe version of a trip name. */
export function safeFileName(name: string): string {
  return name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'trip';
}

/** Random id; falls back for older browsers and non-https dev servers. */
export function newId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
}
