/** "45 m", "1.25 km", "12.4 km". Short distances are rounded to 5 m: GPS is not more precise. */
export function formatDistance(m: number): string {
  if (!Number.isFinite(m) || m < 0) return '0 m';
  if (m < 1000) return `${Math.round(m / 5) * 5} m`;
  return `${(m / 1000).toFixed(m < 10_000 ? 2 : 1)} km`;
}

/** "4:07" or "1:02:09". */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** Spoken form: "1.25 km" -> "1.25 kilometres". */
export function spokenDistance(m: number): string {
  return formatDistance(m).replace(' km', ' kilometres').replace(' m', ' metres');
}

/** "17 Dec" (day first, as in Kenya and most of the world). */
export function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** "17 Dec 2026, 10:46". */
export function formatDateTime(ms: number): string {
  return new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
