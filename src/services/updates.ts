/**
 * Noticing a new version of the website.
 *
 * A browser tab can stay open for days, running the code it loaded then (field test 4:
 * a phone showed a design replaced hours earlier). When the page comes back to the
 * front, the published index.html is fetched and its main script compared with the one
 * running. The script name carries a content hash (Vite), so a different name means a
 * new version.
 */

/** The main script's file name in an index.html, e.g. "index-a1b2c3.js". */
export function mainScriptName(html: string): string | undefined {
  const match = /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(html) ?? /<script[^>]+src="([^"]+)"[^>]+type="module"/.exec(html);
  return match?.[1]?.split('/').pop();
}

/** True when the published page runs a different script from this one. Never throws. */
export async function newVersionAvailable(): Promise<boolean> {
  try {
    const running = document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.src.split('/').pop();
    if (!running || !/-[\w-]{6,}\.js$/.test(running)) return false; // development build: no hashes
    const response = await fetch('./index.html', { cache: 'no-store' });
    if (!response.ok) return false;
    const published = mainScriptName(await response.text());
    return published !== undefined && published !== running;
  } catch {
    return false; // offline
  }
}
