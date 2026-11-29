# Logs list

Moved out of `CLAUDE.md` on 2026-11-29 so a session reads it only when it touches this area. The reasoning behind these rules is in `docs/decisions.md`.

## Logs list

Row (2026-11-25, "D2"): **date block** (day + weekday; month instead when not date-sorted) + **duration** headline + **worst pain as a solid-filled number** (`sevFillClass`, `text-bg-base`, no "peak" label; ongoing shows current pain + "now") + one row of marks in chips one surface up (`bg-raised`, `bg-elevated` on the ongoing card — never a `bg-base` recess): **tablet + dose count**, **symptoms** (three slots: criterion C first in fixed order, then other symptoms, `+N` only for what doesn't fit — rules in `utils/cardSymptoms.ts`). **No start/end times, no "helped" marks, no side** — outcome and side live on Detail, Insights and the filter. Month headers by date sort; ongoing sits above the first header. No triggers on card (triggers are speculative, §4). Grid reflows below 20rem (large text) so the marks span the width.

- **Too-short flag** (`looksTooShort` in `stats.ts`): ended, known length, under 5 min, not `confirmedReal`. Logs shows an outlined banner over the whole diary (not the filtered view), Review opens the newest; Detail shows a `bg-warning-surface` card, "Under 5 minutes", with **Keep it** (writes `confirmedReal` only) or the header bin. Copy states the fact and offers the choice — never "too short to be real". Nothing is excluded from counts — the flag asks, it doesn't decide.

- Average is **time-weighted** (`attackAvgSeverity`). Location, where shown (Detail, the Side filter), is a **side** (`attackSide` in `laterality.ts`), never a zone list. `null` = no laterality data (sideless zones or pre-rename keys).
- Impact renders only when answered (`undefined` not 0).
- Severity colour from shared ramp in `src/utils/severity.ts` (`sevTextClass`/`sevBadgeClass`). **All call sites must agree** — import, never copy.
- No sparkline on the row (removed long before the 2026-11-25 rebuild; `SeverityBreakdown` keeps its own).
