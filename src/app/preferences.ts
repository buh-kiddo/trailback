/** On/off settings kept in this browser (localStorage). */

export const COMPASS_KEY = 'trailback.compass';
export const BATTERY_TIP_KEY = 'trailback.batteryTip';
export const IPHONE_TIP_KEY = 'trailback.iphoneTip';

/** Reads an on/off setting; off by default. */
export function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === 'on';
  } catch {
    return false;
  }
}

export function writeFlag(key: string, on: boolean) {
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    /* the setting just won't be remembered */
  }
}
