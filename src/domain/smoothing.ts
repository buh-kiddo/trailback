import { distanceM } from './geo.ts';
import type { Fix } from './types.ts';

/**
 * GPS smoothing: a Kalman-style filter on position, the standard approach for
 * phone GPS, with a running velocity estimate to predict the next position.
 *
 * Each fix is blended with the current estimate in proportion to how much we
 * trust each one: a fix with a small accuracy radius pulls the estimate a lot,
 * a vague one hardly at all. Between fixes our own uncertainty grows with how
 * fast the user is moving, so at driving speed the filter follows quickly, and
 * when walking it averages out the wobble.
 */
export const SMOOTHING = {
  /** Lowest assumed movement noise (m/s), so standing still still adapts. */
  minProcessNoiseMps: 1.5,
  /** Highest assumed movement noise (m/s). */
  maxProcessNoiseMps: 40,
  /** After this long without fixes (s), start afresh instead of blending. */
  resetAfterGapS: 60,
  /** A fix implying a faster jump than this from the estimate (m/s) is treated as a glitch… */
  maxPlausibleSpeedMps: 70,
  /** …unless this many arrive in a row, which means the estimate is what's wrong. */
  maxRejectedInARow: 3,
  /** Never report better accuracy than this (m); GPS is not more precise. */
  minAccuracyM: 3,
} as const;

/** Speed (m/s) above which the filter predicts ahead along the velocity (vehicles). */
const PREDICT_ABOVE_MPS = 4;
/** How quickly the velocity estimate follows changes (0–1); faster when a vehicle has stopped. */
const STOPPED_VELOCITY_BLEND = 0.6;
const VELOCITY_BLEND = 0.15;

interface State {
  lat: number;
  lng: number;
  /** Uncertainty of the estimate, in square metres. */
  variance: number;
  timestamp: number;
  /** Estimated velocity, in degrees per second, used to predict the next position. */
  vLat: number;
  vLng: number;
  previousRaw: Fix;
  rejectedInARow: number;
}

function speedMps(s: { lat: number; vLat: number; vLng: number }): number {
  const north = s.vLat * 111_320;
  const east = s.vLng * 111_320 * Math.cos((s.lat * Math.PI) / 180);
  return Math.hypot(north, east);
}

export interface Smoother {
  /** Feeds a raw fix; returns the smoothed fix, or null if the fix was discarded as a glitch. */
  next(fix: Fix): Fix | null;
  reset(): void;
}

export function createSmoother(): Smoother {
  let state: State | null = null;

  const start = (fix: Fix): Fix => {
    state = {
      lat: fix.lat,
      lng: fix.lng,
      variance: fix.accuracy ** 2,
      timestamp: fix.timestamp,
      vLat: 0,
      vLng: 0,
      previousRaw: fix,
      rejectedInARow: 0,
    };
    return { ...fix };
  };

  return {
    reset() {
      state = null;
    },
    next(fix) {
      if (!state) return start(fix);
      const s: State = state;
      const dt = (fix.timestamp - s.timestamp) / 1000;
      if (dt > SMOOTHING.resetAfterGapS) return start(fix);

      // Glitch check: an impossible jump from where we believe the user is.
      const jump = distanceM(s, fix);
      if (dt > 0 && jump > fix.accuracy + Math.sqrt(s.variance) && jump / dt > SMOOTHING.maxPlausibleSpeedMps) {
        s.rejectedInARow += 1;
        if (s.rejectedInARow < SMOOTHING.maxRejectedInARow) return null;
        return start(fix);
      }
      s.rejectedInARow = 0;

      const rawDt = (fix.timestamp - s.previousRaw.timestamp) / 1000;

      // Predict: move the estimate along the current velocity, so a moving car is not
      // trailed from behind; uncertainty grows with time and with how fast the user seems to move.
      const moving = speedMps(s) >= PREDICT_ABOVE_MPS;
      if (dt > 0) {
        if (moving) {
          s.lat += s.vLat * dt;
          s.lng += s.vLng * dt;
        }
        // Apparent speed between raw fixes includes GPS wobble; take the wobble (≈ accuracy) off
        // so standing or walking is not mistaken for fast movement.
        const apparentSpeed = (distanceM(s.previousRaw, fix) - fix.accuracy) / Math.max(0.001, rawDt);
        const q = Math.min(SMOOTHING.maxProcessNoiseMps, Math.max(SMOOTHING.minProcessNoiseMps, apparentSpeed));
        s.variance += dt * q * q;
        s.timestamp = fix.timestamp;
      }

      // Velocity, from raw movement (so a sudden stop is seen at once), as a running average
      // so one noisy fix can't swing it.
      // When the raw fixes say the user has stopped, let the velocity drop quickly.
      if (rawDt > 0) {
        // Only meaningful at vehicle speeds: at walking pace, steps are smaller than GPS wobble.
        const stopped = moving && distanceM(s.previousRaw, fix) <= fix.accuracy;
        const blend = stopped ? STOPPED_VELOCITY_BLEND : VELOCITY_BLEND;
        s.vLat += blend * ((fix.lat - s.previousRaw.lat) / rawDt - s.vLat);
        s.vLng += blend * ((fix.lng - s.previousRaw.lng) / rawDt - s.vLng);
      }

      // Update: blend in the measurement, weighted by the two uncertainties.
      const measurementVariance = Math.max(SMOOTHING.minAccuracyM, fix.accuracy) ** 2;
      // If the fix disagrees with the prediction far more than the uncertainties allow, the
      // user has changed speed or direction: widen our uncertainty so we catch up quickly.
      const residual = distanceM(s, fix);
      if (residual ** 2 > 4 * (s.variance + measurementVariance)) s.variance += residual ** 2;
      const gain = s.variance / (s.variance + measurementVariance);
      s.lat += gain * (fix.lat - s.lat);
      s.lng += gain * (fix.lng - s.lng);
      s.variance *= 1 - gain;
      s.previousRaw = fix;

      return {
        lat: s.lat,
        lng: s.lng,
        accuracy: Math.max(SMOOTHING.minAccuracyM, Math.sqrt(s.variance)),
        timestamp: fix.timestamp,
      };
    },
  };
}
