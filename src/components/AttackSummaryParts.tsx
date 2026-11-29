import type { SummaryRow } from '../utils/attackSummary';

// The card and footer `PastAttackSaved` and `AttackEndedSummary` share; the
// readings behind their rows are in `utils/attackSummary.ts`.

/** The label/value card. A row with an empty label continues the one above
 *  (a second dose under the first); `srLabel` gives it a term to read. */
export function SummaryList({ rows }: { rows: SummaryRow[] }) {
  return (
    // `shrink-0`: both callers put the card in a flex column that scrolls; a
    // shrinkable card is squeezed to the screen and its `overflow-hidden`
    // (kept for the rounded corners) cut the last rows off instead of the
    // column scrolling.
    //
    // **One label column for the whole card** (June, 2026-11-29): as wide as
    // the longest label, capped at 45% so a long dose label still wraps. Each
    // row used to size its own label, so a long value ("Dizziness, Light
    // sensitivity, …") ran right up against a short label ("Also had"). The
    // rows are `contents` so their cells share the card's grid — `subgrid`
    // would say it more directly but needs iOS 16, and the app targets 15 —
    // which moves the padding and the hairlines onto the cells.
    <dl className="grid shrink-0 grid-cols-[fit-content(45%)_1fr] overflow-hidden rounded-card bg-bg-surface">
      {rows.map((r, i) => {
        const rule = i > 0 ? 'border-t border-bg-border' : '';
        return (
          <div key={r.key} className="contents">
            <dt className={`flex min-h-14 items-center py-3 pl-4 text-sm text-text-secondary [overflow-wrap:anywhere] ${rule}`}>
              {r.label || <span className="sr-only">{r.srLabel ?? ''}</span>}
            </dt>
            <dd className={`flex min-h-14 min-w-0 items-center justify-end py-3 pl-3 pr-4 text-right text-base font-semibold text-text-primary [overflow-wrap:anywhere] ${rule}`}>{r.value}</dd>
          </div>
        );
      })}
    </dl>
  );
}

/** Secondary above primary, both the wizards' CTA size, on the page colour.
 *  `doneLabel`/`doneDisabled` are for the voice review, whose primary saves. */
export function SummaryFooter({ secondary, onSecondary, onDone, doneLabel = 'Done', doneDisabled = false }: { secondary: string; onSecondary: () => void; onDone: () => void; doneLabel?: string; doneDisabled?: boolean }) {
  return (
    <div
      className="mx-auto flex w-full max-w-2xl flex-col gap-2.5 px-gutter pt-3 sm:px-gutter-wide"
      style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
    >
      <button type="button" onClick={onSecondary} className="btn-secondary btn-cta w-full">{secondary}</button>
      <button type="button" onClick={onDone} disabled={doneDisabled} className="btn-primary btn-cta w-full">{doneLabel}</button>
    </div>
  );
}
