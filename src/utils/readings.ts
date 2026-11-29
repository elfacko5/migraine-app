import type { Attack, Snapshot } from '../types';

/**
 * A reading that only says what the attack was like — no pain, no medicine, no
 * note, and not a "No change" reply. The End flow's closing answer, and
 * symptoms added later from Detail.
 *
 * It is stamped at whatever the end was when it was saved, and the end can be
 * edited afterwards (snapshots can't be). So **its time means nothing**: it
 * doesn't bound the end or a new update, carries no severity into an average,
 * and is shown on the end row wherever its timestamp now falls.
 */
export function isDetailOnly(s: Snapshot): boolean {
  return Object.keys(s.areas).length === 0 && !s.medication && !s.note && s.source !== 'notification_no_change';
}

/** The latest reading whose time does mean something. */
export function lastReading(attack: Attack): Snapshot {
  return [...attack.snapshots].reverse().find((s) => !isDetailOnly(s)) ?? attack.snapshots[0];
}

/** The areas actually on record at `ms` — whichever existing scored
 *  snapshot is the nearest one at or before it, taken whole — read from the
 *  attack's *existing* history only, never from this update's own new "how
 *  bad now" reading, which didn't exist yet at any time before it's saved.
 *  A new dose entry backdated earlier than the attack's latest existing
 *  reading (e.g. "When it started") must be given the state that was really
 *  true back then, not today's current severities.
 *
 *  Deliberately *not* `lastKnownAreas`'s per-area lookback here: that would
 *  reconstruct this dose's "before" state as of `ms` by walking each area
 *  back to wherever it was last mentioned, which can resurrect an area that
 *  had already been dropped (stopped being re-rated) by the time of `ms` —
 *  the same ambiguity A2 leaves open ("how areas not re-rated are
 *  recorded"). Taking one snapshot's areas wholesale can itself be a one-area
 *  follow-up reading; that's an accepted, pre-existing shape already
 *  possible from Past/Live's own follow-up events, not a new one.
 *
 *  **Does skip a reading with no areas at all**, unlike the one-area case
 *  above — that isn't a smaller version of a real reading, it's not a
 *  severity reading at all (EndAttackForm's own closing "what was it like"
 *  snapshot). Backdating a new dose to land just after one — reachable once
 *  Edit pushes an attack's end past its own closing reading — would
 *  otherwise hand that dose an empty "before" state that becomes a
 *  permanent, unrewritable part of its record. */
export function areasAsOf(snapshots: Snapshot[], ms: number): Record<string, number> {
  let result: Record<string, number> = {};
  for (const s of snapshots) {
    if (new Date(s.time).getTime() > ms) break;
    if (Object.keys(s.areas).length > 0) result = s.areas;
  }
  return result;
}
