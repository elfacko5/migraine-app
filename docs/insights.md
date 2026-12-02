# Insights — clinical metrics

Moved out of `CLAUDE.md` on 2026-11-29 so a session reads it only when it touches this area. The reasoning behind these rules is in `docs/decisions.md`.

## Insights — clinical metrics

Period control in top bar (`SegmentedControl`, labels `7d / 30d / 3m / All`). Every section answers the period. Default 30 days.

- Header collapses: `h1` + control at top → control alone when scrolled (via `useScrolledFromTop`). Period control inside header, not sticky on its own.
- `InsightSection`: heading + content + note (note below content). Inner surface only when note exists (outline, not fill).
- **Colour = subject, same on every section** (2026-11-25): green how often (Attack days) · blue what you did (Medication, every drug card; What you tried) · purple pain (Typical attack, Pain over time, Where it hurt) · rose what it was like (Symptoms) · gold what came before (Two days before). No per-class drug colours. A new section takes its subject's colour. Table above `CHART_COLORS` in `StatsView.tsx`.
- Blocks 32px apart. Section card padding `p-card`. Stat tile labels 12px (sole exception to 14px floor).
- Order: period control → stat tiles → monthly sections → rest.
- `MigraineDaysChart`: counts days not attacks (`attackDayKeys`). 15-day ICHD line. Period narrows months shown, never the counting. Under 7d draws week strip (dots, not cells). Month in progress named in caption.
- `MedicationInsights`: per-drug card, monthly bars (`medicationDaysByMonth`) against that drug's own guideline — `guideForName` is the only threshold source, checked per true calendar month. The line under the bars ("doses" / "checked at 2h"; no "helped" count since 2026-12-02) counts over **the months the bars draw** (`shownMonthsStart`), not the period's rolling start. No "days" figure — it was the bars' sum (removed 2026-11-25). A drug gets a card only if taken in the period *and* in the months drawn — so on All (bars capped at 12 months) medication covers at most 12 calendar months (this one included); the info text names the first month shown rather than counting. "Helped" is a bare count beside "checked at 2h". Unmeasured doses shown not hidden. Wording never concludes — supportive, not diagnostic.
- Logs filter: `LogsFilterPanel.tsx` + `logFilters.ts`. Pain-area filter is now a Side filter. Logs open on all time.
