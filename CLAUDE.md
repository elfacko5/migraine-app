# CLAUDE.md

Lidd: a migraine diary. This file is only the rules that apply everywhere and a map. **Each area's rules live in `docs/`. Before touching an area, read its file. Don't read the others.** A rule with no visible justification has one in `docs/decisions.md`.

## Where the rules are

| Touching… | Read |
|---|---|
| Any screen's look (buttons, chips, shapes, colours, type, attack mode) | [`docs/design-system.md`](docs/design-system.md), then [`docs/redesign-v4-diff.md`](docs/redesign-v4-diff.md) (the decided rollout against `docs/redesign-v4/`; supersedes `redesign-v3` and every older artboard) |
| A colour token, or adding hardcoded hex | [`docs/palette.md`](docs/palette.md) |
| `Sheet`, dialogs, chips, icons, `DateTimeField`, `SnapshotRow`, toasts, any shared component | [`docs/component-rules.md`](docs/component-rules.md) |
| `Attack`/`Snapshot` types, `hd_` keys, the store (`lib/store.ts`), Export/Import | [`docs/data-model.md`](docs/data-model.md) |
| Tabs, `TopBar`, `BottomNav`, FAB menu | [`docs/app-shell.md`](docs/app-shell.md) |
| The app shell's height, offset, overlay positioning, iOS form-field quirks | [`docs/viewport-architecture.md`](docs/viewport-architecture.md) |
| Today (hero, `HomeCard`, cards below it) | [`docs/today-cards.md`](docs/today-cards.md) |
| Logs list, filters, too-short flag | [`docs/logs.md`](docs/logs.md) |
| `AttackDetail`, `SeverityBreakdown`, edit windows | [`docs/attack-detail.md`](docs/attack-detail.md) |
| Any way to change an existing attack or reading | [`docs/editing-assessment.md`](docs/editing-assessment.md) |
| Insights | [`docs/insights.md`](docs/insights.md) |
| Settings tab, About, "When to see a doctor" | [`docs/settings.md`](docs/settings.md) |
| Medications, dose counts, overuse guardrails | [`docs/medications.md`](docs/medications.md), and [`docs/plan-medication-flows.md`](docs/plan-medication-flows.md) for the add/edit/guides/remove flows |
| Pain areas, head diagram | [`docs/pain-areas.md`](docs/pain-areas.md) |
| Reminders: scheduling, sound, answering | [`docs/notifications.md`](docs/notifications.md) |
| Voice logging, Siri intent, `src/utils/voiceParse.ts` | [`docs/voice-parsing.md`](docs/voice-parsing.md) |
| WidgetKit extension, its payload or layout | [`docs/widget.md`](docs/widget.md) |
| Capacitor config, Xcode build phases, provisioning, native plugins | [`docs/native-ios.md`](docs/native-ios.md) |
| Anything clinical, **any user-facing wording** (§9), palette/type/attack-mode rules | [`research/migraine-app-research-dossier.md`](research/migraine-app-research-dossier.md) |
| Undoing anything, or picking the next task | [`docs/decisions.md`](docs/decisions.md) — why things are as they are, and **the backlog in priority order**. Large: search it, don't read it whole |

**Skill: `.claude/skills/lidd-ui/SKILL.md`.** Invoke *before* building any user-facing UI.

**Reviewer: `.claude/agents/reviewer.md`.** When June says "review" or "check": start the agent with `subagent_type: reviewer` on the last commit. Run it also after any commit that changes stored data, storage, counts or warnings.

## Commands

```bash
source ~/.nvm/nvm.sh && npm run dev        # localhost:5173
source ~/.nvm/nvm.sh && npm run build      # Vite build — does NOT type-check
source ~/.nvm/nvm.sh && npm run typecheck  # tsc --noEmit — the actual type gate
source ~/.nvm/nvm.sh && npm run lint       # must report zero errors
source ~/.nvm/nvm.sh && npm run preview    # serve dist/ locally
source ~/.nvm/nvm.sh && nvm use 22 && npm run ios   # build + cap copy
```

**`typecheck` is the closest thing to a test — run it.** `build` is a bare `vite build` and strips types without checking. **`lint` reports zero; any error is one you introduced.** Each `eslint-disable-next-line` has a reason comment *above* the directive (not through `--`), and exists because the pattern is deliberate.

**Both `.claude/launch.json` configs are `--strictPort`** — `migraine-app` on 5173, `migraine-app-scratch` on 5174. Never go back to `autoPort` — a different port is a different `localStorage` origin and looks like data loss. There is no sync any more (2026-12-02), but an origin can still hold a real diary: **never seed one you haven't checked is empty or a test copy**.

## Stack

Vite 8 + React 19 + TypeScript (strict) + Tailwind CSS v4 + Recharts. **The diary never leaves the device**: on the phone it lives in a file in the app's Library folder (part of the phone's backup), in the browser in `localStorage`, both behind `lib/store.ts`. No account, no server (Supabase removed 2026-12-02). PWA via `public/manifest.json` + `public/sw.js`.

**Two shipping targets, one codebase.** Browser/PWA *and* native iOS via Capacitor (`ios/`). Where behaviour differs, branch at runtime on `Capacitor.isNativePlatform()`. **Tailwind v4:** configured through `@tailwindcss/vite`; custom tokens in `src/index.css` under `@theme {}`.

## Tone and copy

Spec is **§9 of the research dossier**. Register: *calm, plain, matter-of-fact, validating*.

- **No streaks, badges or congratulation.** Reward the logging habit, never the health outcome.
- **Never imply fault.** No "you forgot", "you missed", "you haven't logged".
- **Never alarmist.** Failures (a file not saved, a backup refused) are amber, not alarm colour.
- **Plainer the deeper into an attack** (§9.5). One clause, ask a question rather than issue an instruction.
- **"Attack" everywhere in user-facing strings.** Do not use "migraine" in any user-facing string — episode/day word is "attack". Captions may still explain the clinical threshold. Spoken Siri "log a migraine" stays. (A8 decision, 2026-11-22.)
- **Supportive, not diagnostic.** State the count and the guideline, conclude nothing, never read as dosing advice.
- **The FAB menu says "attack"**: Log an attack, Add a past attack, Add an update, End attack.

## Rules that apply everywhere

Each is stated in full, with its reason, in the file named.

- **Stored snapshots are never rewritten.** (`data-model.md`)
- **All storage reads/writes go through the hooks** (`useAttacks`, `useUserPrefs`, `useMedications`, `useSettings`); `RETIRED_ENTRIES` is the only way to remove a junk entry. **Storage goes through `store`, never `localStorage` directly**, for every `hd_` key. (`data-model.md`)
- **Never `position: fixed`** for anything anchored to the shell. (`viewport-architecture.md`)
- **Dark is default; never use `dark:` prefixes.** Roles and tokens, never raw radius/size/padding steps or hex. No purple or blue (Insights excepted), no drop shadows, no `#fff`/`#000`. (`design-system.md`, `palette.md`)
- **No emoji ever.** Lucide for UI affordances, hand-drawn icons for domain marks. (`component-rules.md`)
- **Pain-zone name strings never change** — a rename orphans stored data. (`pain-areas.md`)
- **`useNowTick` for live durations**, never bare `setInterval`. (`today-cards.md`)
- **Severity colours come from `src/utils/severity.ts`** — import, never copy. SVG/Recharts and the widget mirror tokens by hand. (`design-system.md`)
