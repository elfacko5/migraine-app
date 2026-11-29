import type { VoiceDraft } from '../utils/voiceParse';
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
export function VoiceReview({ draft, forUpdate, onClose, onSave, onMakeChanges }: {
  draft: VoiceDraft;
  /** An update to the ongoing attack — no start time to show. */
  forUpdate: boolean;
  onClose: () => void;
  onSave: () => void;
  onMakeChanges: () => void;
}) {
  const headingRef = useHeadingFocus();
  // Read once, when the screen appears; it doesn't tick.
  const now = new Date();

  const names = Object.keys(draft.areas);
  // A zone named without a side selected both halves. Read back as one row,
  // "Temple, both sides", rather than as two temples that look heard.
  const shown = new Set<string>();
  const painRows: SummaryRow[] = [];
  const guessedSides: string[] = [];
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
      guessedSides.push(m[1].toLowerCase());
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

  const doseRows: SummaryRow[] = draft.doses.length > 0
    ? draft.doses.map((d, i) => ({
      key: `dose-${i}`, label: i === 0 ? 'Medication' : '', srLabel: 'Medication',
      // "at 21:20" alone when it's today, as a dose time is said — the
      // started row above already names the day.
      value: [d.name || 'Unnamed', d.dose, d.at ? `at ${dayTime(d.at, now).replace(/^today /, '')}` : null].filter(Boolean).join(' · '),
    }))
    : draft.medication
      ? [{ key: 'dose-0', label: 'Medication', value: [draft.medication.name, draft.medication.dose].filter(Boolean).join(' · ') }]
      : [];

  const rows: SummaryRow[] = [
    ...painRows,
    ...(forUpdate ? [] : [{ key: 'start', label: 'Started', value: startValue }]),
    ...(draft.wokeWithMigraine ? [{ key: 'woke', label: 'Woke up with it', value: 'Yes' }] : []),
    ...doseRows,
    ...(draft.symptoms.length ? [{ key: 'symptoms', label: 'Also had', value: draft.symptoms.join(', ') }] : []),
    ...(draft.reliefs.length ? [{ key: 'reliefs', label: 'Tried', value: draft.reliefs.join(', ') }] : []),
    ...(draft.triggers.length ? [{ key: 'before', label: 'Two days before', value: draft.triggers.join(', ') }] : []),
  ];

  const notes = [
    names.length === 0 && 'No pain area was heard.',
    ...guessedSides.map((z) => `No side was heard for the ${z}, so both are picked.`),
    unheardPain.length > 0 && `No pain number was heard for ${unheardPain.join(', ')}.`,
    startUnplaced && 'The start couldn’t be placed, so it’s saved as just now.',
  ].filter((n): n is string => Boolean(n));
  const canSave = names.length > 0 && draft.severityHeard;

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
        onSecondary={onMakeChanges}
        onDone={onSave}
        doneLabel="Save"
        doneDisabled={!canSave}
      />
    </div>
  );
}
