import type { Attack, Medication } from '../types';
import { useNowTick } from '../hooks/useNowTick';
import { attacksInWindow, migraineDaysInWindow } from '../utils/stats';
import { formatTime } from '../utils/format';
import { classLetter } from '../utils/medClasses';
import { TODAY_CARD } from '../utils/todayCard';
import { MedIcon } from './drawnIcons';
import { ClassBadge } from './ClassBadge';
import {
  checkDose, doseUnits, findMedication, lastDoseSnapshot, unitsInWindow, unitsLabel,
} from '../utils/medGuardrails';

// What belongs under the hero on Today: the last dose during an attack, and
// figures that need no interpretation. Anything that needs reading rather
// than glancing stays on Insights.
//
// **No overuse warnings, in any mode** (2026-11-30, Sunny). Counting someone's
// medication days against a guideline and telling them what frequent use can
// lead to is interpretation, and the 2026-11-25 review flagged it as the
// clearest place Today crossed the MDR line (decisions.md, "Overuse warnings
// removed from Today"). Today states what was logged and stops.
//
// **Every figure here is "last 30 days"** (v3, 2026-10-26). They were "this
// month", which read 1 on the 1st after a bad 31st and reset to zero for no
// reason anyone could see. A rolling window says the same thing every day.
interface Props {
  attacks: Attack[];
  ongoing: Attack | null;
  /** The library — for each drug's class and its own per-day / minimum-gap
   *  limits. */
  medications?: Medication[];
  /** Attack mode strips this down to what's actionable — see below. */
  attackMode?: boolean;
  /** The tiles open Insights. */
  onOpenInsights?: () => void;
}

// In attack mode the page keeps only what changes what you do in the next
// hour, which the dossier's "fewer elements per screen" asks for (§8.3): the
// last dose, as the same card light and dark show (2026-11-30). The tiles go:
// they're figures you read and think about, the largest, brightest text on
// the page, and they're still on Insights, one tap away.
export function TodaySummary({
  attacks, ongoing, medications = [], attackMode = false, onOpenInsights,
}: Props) {
  // The 24-hour figure and the rolling 30 days both go stale on their own as
  // doses age out — the same reason every live duration in the app ticks. All
  // of the helpers below read the clock themselves, which keeps `Date.now()`
  // out of this render.
  useNowTick(60_000);

  // Mid-attack, the question is "when did I last take something" — the one
  // thing here that changes what you do in the next hour — with the running
  // 24-hour total beside it: not just when, but how much is already in.
  const lastDose = ongoing ? lastDoseSnapshot(ongoing) : null;
  const lastName = lastDose?.medication?.name ?? '';
  const lastLibrary = findMedication(medications, lastName);
  const takenIn24h = lastDose ? unitsInWindow(attacks, lastName) : 0;
  // Asked with zero further units, so this reports where the *last* dose left
  // things rather than pre-judging a dose nobody has said they're taking.
  const position = lastDose ? checkDose(lastLibrary, attacks, lastName, 0) : null;

  if (attackMode) return doseCard();

  const migraineDays = migraineDaysInWindow(attacks);
  const attackCount = attacksInWindow(attacks);

  return (
    <div className="space-y-3.5">
      {doseCard()}

      {/* **Two number tiles: migraine days, and attacks.** The v3 prototype
          pairs migraine days with headache days, but the app has no
          headache-day record and nothing to count, so the second slot is the
          other figure Today can state plainly (Sunny, 2026-10-26). "Attack"
          is the episode and "migraine day" the calendar day — one attack can
          be two of them, which is why both are worth showing side by side.
          The label is a single 14px line under the figure, with the unit and
          the window together; no uppercase kicker. Both open Insights. */}
      <div className="grid grid-cols-2 gap-3.5">
        <NumberTile value={migraineDays} label={`${migraineDays === 1 ? 'attack day' : 'attack days'} · last 30 days`} onClick={onOpenInsights} />
        <NumberTile value={attackCount} label={`${attackCount === 1 ? 'attack' : 'attacks'} · last 30 days`} onClick={onOpenInsights} />
      </div>

    </div>
  );

  // The ongoing dose card, in every mode. Same data as the old last-dose
  // row: what was taken, when, the 24-hour position against the user's own
  // limit and, when a minimum gap was entered, when that gap ends — a
  // statement of the user's own number, never an instruction.
  function doseCard() {
    if (!lastDose?.medication) return null;
    const letter = classLetter(lastLibrary?.class);
    return (
      <div className={TODAY_CARD}>
        <div className="flex items-center gap-3">
          <ClassBadge large>
            {letter ?? <MedIcon name={lastDose.medication.name} dose={lastDose.medication.dose} className="h-4 w-4" />}
          </ClassBadge>
          <div className="min-w-0">
            <p className="text-base font-semibold text-text-primary">{lastDose.medication.name}</p>
            <div className="text-xs text-text-secondary">{lastDoseDetail()}</div>
          </div>
        </div>
      </div>
    );
  }

  // The dose card's detail: the amount, when it was taken and the 24-hour
  // position, then the next-dose line when a minimum gap was entered and
  // hasn't elapsed.
  function lastDoseDetail() {
    if (!lastDose?.medication) return null;
    const units = doseUnits(lastDose.medication);
    return (
      <>
        {/* "Treo at 20:51" reads as a label with a timestamp — the verb is
            what makes it a statement about a dose that was taken. */}
        <p>
          {[
            unitsLabel(units, lastLibrary),
            `${takenIn24h > units ? 'last taken' : 'taken'} ${formatTime(lastDose.time)}`,
            lastLibrary?.maxPerDay ? `${takenIn24h} of ${lastLibrary.maxPerDay} in the last 24h` : null,
          ].filter(Boolean).join(' · ')}
        </p>
        {position?.tooSoon && position.nextAllowedAt && (
          <p>Next dose from {formatTime(position.nextAllowedAt)}, by the gap you entered.</p>
        )}
      </>
    );
  }
}

/** A figure over its one-line label — the v3 number tile.
 *
 * **Content pinned to the top** (`flex-col justify-start`, 2026-11-30). The
 * grid stretches both tiles to the taller one's height, and a `<button>`
 * centres its content vertically, so when one label wrapped to two lines the
 * other tile's figure sat lower and the two numbers didn't line up. */
function NumberTile({ value, label, onClick }: { value: number; label: string; onClick?: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`${TODAY_CARD} flex w-full flex-col justify-start text-left`}>
      <span className="block text-[2.125rem] font-semibold leading-[1.1] text-text-primary">{value}</span>
      <span className="mt-1 block text-xs text-text-secondary">{label}</span>
    </button>
  );
}
