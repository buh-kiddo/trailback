/**
 * Replays a field-test log through the guidance code and prints, for each
 * guided session, what the phone said in the field next to what the current
 * code says for the same GPS readings.
 *
 *   npm run replay -- path/to/Trip-field-log.json
 *
 * Logs hold real locations: keep them out of the repository.
 */
import { readFileSync } from 'node:fs';
import { parseFieldLogFile, sessionSummary, toFix } from '../src/domain/fieldLog.ts';
import { replayGuidance, tripFromFieldLog } from '../src/domain/guideSession.ts';
import { buildRoute } from '../src/domain/returnRoute.ts';

const file = process.argv[2];
if (!file) {
  console.error('Usage: npm run replay -- <field-log.json>');
  process.exit(1);
}
const log = parseFieldLogFile(readFileSync(file, 'utf8'));
const trip = tripFromFieldLog(log);
const time = (t: number, start: number) => `${Math.round((t - start) / 1000)}s`.padStart(6);

console.log(`${log.trip.name}: ${log.sessions.length} session(s)`);
for (const session of log.sessions) {
  console.log(`\n== ${sessionSummary(session)} (${session.app})`);
  if (session.kind !== 'guide') continue;
  const route = buildRoute(trip, session.direction ?? 'back');
  const start = session.startedAt;
  console.log('-- in the field');
  for (const e of session.events) console.log(`${time(e.t, start)}  ${e.kind.padEnd(9)} ${String(e.atM ?? '').padStart(6)} m  ${e.text}`);
  console.log('-- replayed with this code');
  for (const e of replayGuidance(route, session.fixes.map(toFix))) console.log(`${time(e.t, start)}  ${e.kind.padEnd(9)} ${String(e.atM).padStart(6)} m  ${e.text}`);
}
