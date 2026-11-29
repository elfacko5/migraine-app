import { useRef, useState } from 'react';
import type { Attack } from '../types';
import type { VoiceDraft } from '../utils/voiceParse';
import { voiceLogEntry, voiceUpdateEntry } from '../utils/voiceDraftEntry';
import { formatTime } from '../utils/format';
import { SummaryFooter, SummaryList } from './AttackSummaryParts';
import { StatusNotice } from './StatusNotice';
import { WarningIcon } from './icons';
import { useHeadingFocus } from '../hooks/useHeadingFocus';
import { dayTime, type SummaryRow } from '../utils/attackSummary';

/**
 * What Siri heard, read back before it's saved (v4, 2026-11-29). There is no
 * v4 board for this screen, so it is built from the two that read an attack
 * back — `PastAttackSaved` and `AttackEndedSummary`: their header, heading,
 * `SummaryList` card and stacked footer, with "Make changes" opening the v4
 * flow (`LiveAttackForm` or `UpdateAttackForm`) prefilled from the draft.
 *
 * **Anything the parser guessed is said, above the card, in one amber
 * notice** — a side nobody said (`sideHeardFor`), a pain number nobody said
 * (`severityHeardFor`), a start time it couldn't place. A guess presented as
 * something heard is the failure every rule in `docs/voice-parsing.md` is
 * about. Save stays off while any pain number is a guess, as "Finish now" did.
 *
 * The transcript sits under the card, quietly: it is there to check a row
 * against, not to read first.
 */
export function VoiceReview({ draft, attack, recentMeds, onClose, onSave, onMakeChanges }: {
  draft: VoiceDraft;
  /** The ongoing attack this is an update to, or null for a new attack. */
  attack: Attack | null;
  recentMeds: Array<{ name: string; dose: string }>;
  onClose: () => void;
  onSave: () => void;
  onMakeChanges: () => void;
}) {
  const headingRef = useHeadingFocus();
  const forUpdate = attack !== null;
  // Read once, when the screen appears; it doesn't tick.
  const [nowMs] = useState(() => Date.now());
  const now = new Date(nowMs);
  // Save waits on the notification prompt before the sheet closes; a second
  // tap (or Make changes, then Save) would start a second attack.
  const [saving, setSaving] = useState(false);
  const savedRef = useRef(false);

  // The readings Save will write, so every time shown is the time stored —
  // a dose said before the start is moved to it, and the screen says so.
  const entry = attack
    ? (({ snapshot, extra }) => ({ snapshot, readings: extra }))(voiceUpdateEntry(draft, attack, recentMeds, nowMs))
    : (({ snapshot, doseReadings }) => ({ snapshot, readings: doseReadings }))(voiceLogEntry(draft, recentMeds, nowMs));
  const savedDoses = [entry.snapshot, ...entry.readings]
    .filter((r) => r.medication)
    .map((r) => ({ med: r.medication!, time: r.time }))
    .sort((x, y) => x.time.localeCompare(y.time));
  const clockText = (iso: string) => (new Date(iso).toDateString() === now.toDateString() ? formatTime(iso) : dayTime(iso, now));

  const names = Object.keys(draft.areas);
  // A zone named without a side selected both halves. Read back as one row,
  // "Temple, both sides", rather than as two temples that look heard.
  const shown = new Set<string>();
  const painRows: SummaryRow[] = [];
  const sideNotes: string[] = [];
  for (const name of names) {
    if (shown.has(name)) continue;
    const m = name.match(/^(.*) (left|right)$/);
    const partner = m ? `${m[1]} ${m[2] === 'left' ? 'right' : 'left'}` : null;
    const together = partner && !draft.sideHeardFor[name] && !draft.sideHeardFor[partner]
      && partner in draft.areas && draft.areas[partner] === draft.areas[name]
      && draft.severityHeardFor[partner] === draft.severityHeardFor[name];
    shown.add(name);
    if (together && m) {
      shown.add(partner);
      sideNotes.push(`No side was heard for the ${m[1].toLowerCase()}, so both are picked.`);
    } else if (m && !draft.sideHeardFor[name]) {
      // The zone was also named with a side, and this half is the one the
      // side-less mention added — still a guess, just not a pair.
      sideNotes.push(`${name} comes from a mention with no side.`);
    }
    painRows.push({
      key: `area-${name}`,
      label: together && m ? `${m[1]}, both sides` : name,
      value: draft.severityHeardFor[name]
        ? draft.areas[name]
        : <span className="font-medium text-warning">Not heard</span>,
    });
  }
  const unheardPain = names.filter((n) => !draft.severityHeardFor[n]);
  const startUnplaced = !forUpdate && draft.startAt === null && draft.startedText !== '' && !draft.wokeWithMigraine;

  const startValue = draft.startAt ? dayTime(draft.startAt, now)
    : startUnplaced ? `“${draft.startedText}”`
    : 'Just now';

  const doseRows: SummaryRow[] = savedDoses.map(({ med, time }, i) => ({
    key: `dose-${i}`, label: i === 0 ? 'Medication' : '', srLabel: 'Medication',
    value: [
      med.name || 'No name heard',
      `${med.dose}${med.amount && med.amount > 1 && !med.dose.startsWith(String(med.amount)) ? ` × ${med.amount}` : ''}`,
      `at ${clockText(time)}`,
    ].filter(Boolean).join(' · '),
  }));
  const moved = draft.doses.filter((d) => d.at && !savedDoses.some(({ time }) => Math.abs(new Date(time).getTime() - new Date(d.at!).getTime()) < 60_000));
  const unnamed = savedDoses.some(({ med }) => !med.name);

  const rows: SummaryRow[] = [
    ...painRows,
    ...(forUpdate ? [] : [{ key: 'start', label: 'Started', value: startValue }]),
    // Attack-level answers an update can't change — not offered here.
    ...(!forUpdate && draft.wokeWithMigraine ? [{ key: 'woke', label: 'Woke up with it', value: 'Yes' }] : []),
    ...doseRows,
    ...(draft.symptoms.length ? [{ key: 'symptoms', label: 'Also had', value: draft.symptoms.join(', ') }] : []),
    ...(draft.reliefs.length ? [{ key: 'reliefs', label: 'Tried', value: draft.reliefs.join(', ') }] : []),
    ...(!forUpdate && draft.triggers.length ? [{ key: 'before', label: 'Two days before', value: draft.triggers.join(', ') }] : []),
  ];

  const notes = [
    names.length === 0 && 'No pain area was heard.',
    ...sideNotes,
    unheardPain.length > 0 && `No pain number was heard for ${unheardPain.join(', ')}.`,
    startUnplaced && 'The start couldn’t be placed, so it’s saved as just now.',
    ...moved.map((d) => `${d.name || 'A dose'} was heard at ${clockText(d.at!)}, before this attack started, so it’s saved at the start.`),
    unnamed && 'A dose was heard without a medicine name.',
  ].filter((n): n is string => Boolean(n));
  const canSave = names.length > 0 && draft.severityHeard && !unnamed;

  function save() {
    if (savedRef.current) return;
    savedRef.current = true;
    setSaving(true);
    onSave();
  }

  return (
    // Page colour, not the sheet's `bg-surface` — see `PastAttackSaved`.
    <div className="flex min-h-0 w-full flex-1 flex-col bg-bg-base">
      <div
        className="mx-auto flex w-full max-w-2xl items-center justify-end px-3.5 pt-3.5"
        style={{ paddingTop: 'calc(0.875rem + env(safe-area-inset-top))' }}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="tap-44 flex size-target items-center justify-center rounded-full bg-bg-raised text-text-primary transition-colors hover:bg-bg-elevated"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
            <path d="M7 7l10 10M17 7 7 17" />
          </svg>
        </button>
      </div>
      <div className="mx-auto flex min-h-0 w-full max-w-2xl flex-1 flex-col gap-5 overflow-y-auto px-gutter pb-4 pt-5 sm:px-gutter-wide">
        <div>
          <h1 ref={headingRef} tabIndex={-1} className="text-[1.625rem] font-semibold leading-tight text-text-strong outline-none">
            Here’s what Siri heard
          </h1>
          <p className="mt-1.5 text-sm text-text-secondary">
            {forUpdate ? 'An update to this attack. Check it, then save.' : 'A new attack. Check it, then save.'}
          </p>
        </div>

        {notes.length > 0 && (
          <StatusNotice icon={<WarningIcon className="size-5" />} title="Not everything was heard">
            {notes.join(' ')}
            {!canSave && ' Make changes to fill it in.'}
          </StatusNotice>
        )}

        {rows.length > 0 && <SummaryList rows={rows} />}

        <div className="shrink-0">
          <p className="text-sm text-text-secondary">What Siri heard</p>
          <p className="mt-1.5 text-base italic leading-relaxed text-text-secondary">“{draft.note}”</p>
        </div>
      </div>
      <SummaryFooter
        secondary="Make changes"
        onSecondary={saving ? () => {} : onMakeChanges}
        onDone={save}
        doneLabel="Save"
        doneDisabled={!canSave || saving}
      />
    </div>
  );
}
