import type { Attack, Snapshot } from '../types';
import type { VoiceDraft } from './voiceParse';
import type { DoseMode } from './doseTime';
import { newDoseEntry, type SelectedMedication } from './doseEntries';
import { isoToLocalInput } from './format';
import { areasAsOf } from './readings';

// What a voice draft becomes once it's saved — shared by the review screen's
// own Save (`VoiceReview`) and by "Make changes", which opens the v4 flows
// prefilled with the same thing (2026-11-29). Before, voice drafts opened the
// pre-v4 `LogForm`/`QuickUpdateForm`, and those are gone.
//
// The rules are the ones `LogForm` applied to a voice draft and
// `docs/voice-parsing.md` explains: every dose with a time of its own is its
// own reading, with the same pain areas; a dose with no time sits on the
// reading being made; nothing is dated before the attack started or after now.

type Reading = Omit<Snapshot, 'source'>;
type Med = NonNullable<Snapshot['medication']>;

const SAME_MOMENT_MS = 60_000;

/** The library's dose text for a name the user has taken before ("50mg"),
 *  else what was said ("1 tablet") — the same choice `MedicationEntry` makes
 *  when a chip is tapped. */
function doseText(name: string, spoken: string, recentMeds: Array<{ name: string; dose: string }>): string {
  return recentMeds.find((m) => m.name.toLowerCase() === name.toLowerCase())?.dose || spoken;
}

/** Each dose heard, flattened to a medication and the moment it was taken
 *  (`null` = no time said). A name with no dose pattern ("I took
 *  sumatriptan") still counts as one dose, as it always has. */
function heardDoses(draft: VoiceDraft, recentMeds: Array<{ name: string; dose: string }>): Array<{ med: Med; at: string | null }> {
  if (draft.doses.length > 0) {
    return draft.doses.map((d) => ({
      med: { name: d.name, dose: doseText(d.name, d.dose, recentMeds), ...(d.amount ? { amount: d.amount } : {}) },
      at: d.at,
    }));
  }
  return draft.medication ? [{ med: { name: draft.medication.name, dose: draft.medication.dose }, at: null }] : [];
}

/**
 * The doses as the v4 flows' medication step holds them, grouped by name.
 * A timed dose becomes "Pick a time" at its time; an untimed one takes
 * `untimed` — "When it started" for a new attack, "Just now" for an update,
 * which is where the reading it sits on is.
 */
export function voiceMeds(draft: VoiceDraft, recentMeds: Array<{ name: string; dose: string }>, untimed: DoseMode): SelectedMedication[] {
  const out: SelectedMedication[] = [];
  for (const { med, at } of heardDoses(draft, recentMeds)) {
    // A dose with no name heard can't be a medicine row; the review says it
    // was heard, and the step is where it gets one.
    if (!med.name) continue;
    const entry = { ...newDoseEntry(at ? 'manual' : untimed), time: at ? isoToLocalInput(at) : '', amount: med.amount ?? 1 };
    const same = out.find((m) => m.name === med.name);
    if (same) same.doses.push(entry);
    else out.push({ name: med.name, dose: med.dose, doses: [entry] });
  }
  return out;
}

/** When a new attack from this draft started: what was said, never later
 *  than now. */
export function voiceStartMs(draft: VoiceDraft, nowMs: number): number {
  return draft.startAt ? Math.min(new Date(draft.startAt).getTime(), nowMs) : nowMs;
}

/** A new attack: its opening reading and any dose readings of its own. */
export function voiceLogEntry(draft: VoiceDraft, recentMeds: Array<{ name: string; dose: string }>, nowMs: number): { snapshot: Reading; doseReadings: Reading[] } {
  const startMs = voiceStartMs(draft, nowMs);
  let opening: Med | null = null;
  const doseReadings: Reading[] = [];
  for (const { med, at } of heardDoses(draft, recentMeds)) {
    const ms = at ? Math.min(Math.max(new Date(at).getTime(), startMs), nowMs) : startMs;
    if (!opening && ms - startMs < SAME_MOMENT_MS) { opening = med; continue; }
    doseReadings.push({ time: new Date(ms).toISOString(), areas: { ...draft.areas }, symptoms: [], reliefs: [], medication: med, note: null });
  }
  return {
    snapshot: {
      time: new Date(startMs).toISOString(),
      areas: draft.areas,
      symptoms: draft.symptoms,
      reliefs: draft.reliefs,
      medication: opening,
      note: draft.note || null,
    },
    doseReadings,
  };
}

/**
 * An update to `attack`, made now. A dose said to be earlier than now gets
 * the pain that was on record at its own moment (`areasAsOf`), not today's —
 * the rule `UpdateAttackForm` follows for a backdated dose.
 */
export function voiceUpdateEntry(draft: VoiceDraft, attack: Attack, recentMeds: Array<{ name: string; dose: string }>, nowMs: number): { snapshot: Reading; extra: Reading[] } {
  const startMs = new Date(attack.snapshots[0].time).getTime();
  let opening: Med | null = null;
  const extra: Reading[] = [];
  for (const { med, at } of heardDoses(draft, recentMeds)) {
    const ms = at ? Math.min(Math.max(new Date(at).getTime(), startMs), nowMs) : nowMs;
    if (!opening && nowMs - ms < SAME_MOMENT_MS) { opening = med; continue; }
    const areas = nowMs - ms < SAME_MOMENT_MS ? draft.areas : areasAsOf(attack.snapshots, ms);
    extra.push({ time: new Date(ms).toISOString(), areas: { ...areas }, symptoms: [], reliefs: [], medication: med, note: null });
  }
  return {
    snapshot: {
      time: new Date(nowMs).toISOString(),
      areas: draft.areas,
      symptoms: draft.symptoms,
      reliefs: draft.reliefs,
      medication: opening,
      note: draft.note || null,
    },
    extra,
  };
}
