import { spokenDistance } from './format.ts';
import { turnText, type ReturnRoute, type Turn } from './returnRoute.ts';
import { lowerFirst, type Progress } from './guidance.ts';

import { MODE_PROFILE } from './modes.ts';

/** Something worth telling the user on the way back, spoken and/or felt. */
export type Cue =
  | { kind: 'turn-early'; text: string; turn: Turn }
  | { kind: 'turn-now'; text: string; turn: Turn }
  | { kind: 'stop'; text: string }
  | { kind: 'off-route'; text: string }
  | { kind: 'arrived'; text: string };

/**
 * Decides which cues are due. It is pure and remembers what it has already
 * announced in the `spoken` set, so each cue fires once even though position
 * updates arrive every second.
 */
export function dueCues(route: ReturnRoute, progress: Progress, spoken: Set<string>): Cue[] {
  const cues: Cue[] = [];
  const once = (key: string, cue: Cue) => {
    if (spoken.has(key)) return;
    spoken.add(key);
    cues.push(cue);
  };

  if (progress.hasArrived) {
    const verb = route.direction === 'forward' ? "You've arrived at" : "You're back at";
    once('arrived', { kind: 'arrived', text: `${verb} ${route.destination.name}.` });
    return cues;
  }

  if (progress.isOffRoute) {
    once('off-route', { kind: 'off-route', text: offRouteText(progress) });
    return cues;
  }
  // Back on route: allow the off-route warning to fire again next time.
  spoken.delete('off-route');

  const turn = progress.nextTurn;
  if (turn) {
    const ahead = turn.at - progress.alongM;
    // An early warning and a "now"; how early depends on the travel mode (modes.ts).
    const { turnEarlyM: EARLY_WARNING_M, turnNowM: NOW_M } = MODE_PROFILE[route.mode];
    const key = `turn-${Math.round(turn.at)}`;
    const onto = turn.street ? ` onto ${turn.street}` : '';
    if (ahead <= NOW_M) once(`${key}-now`, { kind: 'turn-now', text: `${turn.instruction} now${onto}.`, turn });
    else if (ahead <= EARLY_WARNING_M) {
      once(`${key}-early`, { kind: 'turn-early', text: `In ${roundTo(ahead, 10)} metres, ${lowerFirst(turnText(turn))}.`, turn });
    }
  }

  for (const stop of route.stops) {
    if (progress.alongM >= stop.at - 15) once(`stop-${stop.label}`, { kind: 'stop', text: `Passing ${stop.name}.` });
  }
  return cues;
}

/** The spoken text of the due cues (kept for callers that only speak). */
export function duePrompts(route: ReturnRoute, progress: Progress, spoken: Set<string>): string[] {
  return dueCues(route, progress, spoken).map((c) => c.text);
}

/**
 * Vibration pattern for a cue (milliseconds: on, off, on, …), so the phone can
 * stay in a pocket. Turns are told apart by feel:
 * left = 2 long pulses, right = 3 long pulses, U-turn = 1 very long pulse.
 */
export function vibrationFor(cue: Cue): number[] {
  switch (cue.kind) {
    case 'turn-early':
      return [70];
    case 'turn-now':
      if (cue.turn.kind === 'u-turn') return [700];
      return cue.turn.side === 'left' ? [220, 150, 220] : [220, 150, 220, 150, 220];
    case 'stop':
      return [50];
    case 'off-route':
      return [500, 200, 500];
    case 'arrived':
      return [100, 80, 100, 80, 400];
  }
}

/** Joins several cues' patterns with a pause between them. */
export function combinePatterns(patterns: readonly number[][]): number[] {
  const out: number[] = [];
  patterns.forEach((p, i) => {
    if (i > 0) out.push(400);
    out.push(...p);
  });
  return out;
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

const SPOKEN_SIDE = { ahead: 'ahead of you', left: 'to your left', right: 'to your right', behind: 'behind you' } as const;

/** "You are off the route. The path is 40 metres to your left." */
function offRouteText(progress: Progress): string {
  const rejoin = progress.rejoin;
  if (!rejoin) return 'You are off the route. Follow the arrow back to the path.';
  const distance = spokenDistance(Math.max(10, Math.round(rejoin.distanceM / 10) * 10));
  return rejoin.side
    ? `You are off the route. The path is ${distance} ${SPOKEN_SIDE[rejoin.side]}.`
    : `You are off the route. The path is ${distance} away; follow the arrow.`;
}
