# Medications and guardrails

Moved out of `CLAUDE.md` on 2026-11-29 so a session reads it only when it touches this area. The reasoning behind these rules is in `docs/decisions.md`.

## Medications

`Medication` type in `src/types/index.ts`. Four flows from Settings → My medications: Overview, Monthly guides, Add (`AddMedicationWizard`), Edit (`EditMedicationForm`).

**Core rules:**
- `dose` is derived, never typed. Nothing may assume `strength`/`quantity` exist.
- Form and unit are fixed choices. Leaflet limits never pre-filled.
- Type: `T` triptan, `C` combination, `P` painkiller, `G` gepant, `?` not sure. Gepant has no guideline.
- A write is one write (`updateMedications` applies several edits under one stamp). Exact twins refused at write time.
- Remove deletes entry only, never snapshots. `deleted` list keeps name out of chips/warnings while no entry has it.
- Preventive: no longer offered in UI. `kind` kept in data.
- `recentMeds`: library-acute-first, then history. Passed to `parseVoiceEntry`.
- Merge: whole-list last-write-wins (not union like trigger/symptom/relief lists).
- Keyboard: `useKeyboardFlow` sets plugin to `'none'`, always restores `'native'`. Never `scrollIntoView` — lifts own footer.

### Guardrails

`src/utils/medGuardrails.ts` — `doseUnits` / `unitsInWindow` / `lastDoseAt` / `checkDose` / `guideFor` / `guideForName`.

- Numbers come from user. Never infer, never block save, never phrase as instruction.
- `doseUnits` fallback parse deliberately narrow — unrecognised = 1. Don't widen.
- `guideFor` is the only overuse threshold source: stored guide else ICHD (10 triptan/combination, 15 simple). **No warning on Today since 2026-11-30** (MDR; decisions.md, "Overuse warnings removed from Today"); the guides still feed Insights.
- Clock read inside the util, not by caller. Wizard last-entry caption computes its own gap (not through `checkDose`).
- Counts come only from doses logged inside an attack.
