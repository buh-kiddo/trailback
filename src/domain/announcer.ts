import type { Progress } from './guidance.ts';
import type { ReturnRoute } from './returnRoute.ts';

/** Distances (m) at which a turn is announced: an early warning and a "now". */
const EARLY_WARNING_M = 120;
const NOW_M = 25;

/**
 * Decides which spoken prompts are due. It is pure and remembers what it has
 * already said in the `spoken` set, so each prompt is said once even though
 * position updates arrive every second.
 */
export function duePrompts(route: ReturnRoute, progress: Progress, spoken: Set<string>): string[] {
  const prompts: string[] = [];
  const say = (key: string, text: string) => {
    if (spoken.has(key)) return;
    spoken.add(key);
    prompts.push(text);
  };

  if (progress.hasArrived) {
    say('arrived', `You're back at ${route.destination.name}.`);
    return prompts;
  }

  if (progress.isOffRoute) {
    say('off-route', 'You are off the route. Follow the arrow back to the path.');
    return prompts;
  }
  // Back on route: allow the off-route warning to fire again next time.
  spoken.delete('off-route');

  const turn = progress.nextTurn;
  if (turn) {
    const ahead = turn.at - progress.alongM;
    const key = `turn-${Math.round(turn.at)}`;
    if (ahead <= NOW_M) say(`${key}-now`, `${turn.instruction} now.`);
    else if (ahead <= EARLY_WARNING_M) say(`${key}-early`, `In ${roundTo(ahead, 10)} metres, ${turn.instruction.toLowerCase()}.`);
  }

  for (const stop of route.stops) {
    if (progress.alongM >= stop.at - 15) say(`stop-${stop.label}`, `Passing ${stop.name}.`);
  }
  return prompts;
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}
