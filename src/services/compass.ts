/**
 * The phone's compass, read through the browser's device-orientation events.
 *
 * - Android (Chrome and the app's WebView) fires `deviceorientationabsolute`,
 *   whose `alpha` is measured anticlockwise from north.
 * - iPhone Safari fires `deviceorientation` with `webkitCompassHeading`
 *   (clockwise from north), after the user has granted permission.
 * Both are given relative to the top of the phone in portrait, so we add the
 * screen's rotation to get the direction the screen's top edge faces.
 *
 * Desktop browsers usually have no compass; then nothing is reported and the
 * app falls back to the direction of travel from GPS.
 */

interface IosOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
}

interface PermissionCapableOrientation {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

/** iPhone needs permission, asked from a tap. Elsewhere this resolves true at once. */
export async function requestCompassPermission(): Promise<boolean> {
  const ctor = (typeof DeviceOrientationEvent === 'undefined' ? undefined : DeviceOrientationEvent) as
    | PermissionCapableOrientation
    | undefined;
  if (!ctor?.requestPermission) return true;
  try {
    return (await ctor.requestPermission()) === 'granted';
  } catch {
    return false;
  }
}

function screenAngle(): number {
  return screen.orientation?.angle ?? 0;
}

/** Calls `onHeading` (degrees clockwise from north) as the phone turns. Returns a stop function. */
export function watchCompass(onHeading: (deg: number) => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const fromAbsolute = (e: DeviceOrientationEvent) => {
    if (e.alpha === null) return;
    onHeading((360 - e.alpha + screenAngle()) % 360);
  };
  const fromIos = (e: DeviceOrientationEvent) => {
    const heading = (e as IosOrientationEvent).webkitCompassHeading;
    if (typeof heading === 'number' && !Number.isNaN(heading)) onHeading((heading + screenAngle()) % 360);
  };

  // A plain boolean, so TypeScript doesn't narrow `window` away in the other branch.
  const hasAbsolute: boolean = 'ondeviceorientationabsolute' in window;
  if (hasAbsolute) {
    window.addEventListener('deviceorientationabsolute', fromAbsolute);
    return () => window.removeEventListener('deviceorientationabsolute', fromAbsolute);
  }
  window.addEventListener('deviceorientation', fromIos);
  return () => window.removeEventListener('deviceorientation', fromIos);
}
