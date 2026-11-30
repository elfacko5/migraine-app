# Design system — shapes, buttons, palette, type, attack mode

Moved out of `CLAUDE.md` on 2026-11-29 so a session reads it only when it touches this area. The reasoning behind these rules is in `docs/decisions.md`.

## Shape roles

Structures take a role from `@theme` in `src/index.css`, **never a raw step**.

| | Role | Instead of |
|---|---|---|
| Radius | `rounded-control` · `rounded-card` · `rounded-sheet` · `rounded-chip` · `rounded-field` · `rounded-segment` · `rounded-badge` | `rounded-xl`, `rounded-2xl`, etc. |
| Size | `size-target` / `min-h-target` (44px) · `size-compact` (36px) | `h-11 w-11`, `h-9 w-9` |
| Padding | `p-card` · `px-control-x` + `py-control-y` · `px-control-compact-x` + `py-control-compact-y` · `px-gutter` + `sm:px-gutter-wide` | `p-4`, `px-4 py-3`, etc. |

`inset` is a temporary drift token — never use in new code.

## Buttons

`.btn-primary` / `.btn-secondary` / `.btn-tertiary` carry their own radius, padding, type and disabled treatment. Call sites should use the bare class and let it inherit.

| | Use | How |
|---|---|---|
| **Default** | Footer action, full width | `btn-primary w-full` |
| **`.btn-compact`** | Action inside a card, hugs text | `btn-primary btn-compact` |
| **`.btn-inline`** | Inline action (52px) | `btn-primary btn-inline` |
| **`.btn-cta`** | Pinned footer of a logging wizard (56px, 14px radius, 17px) | `btn-primary btn-cta flex-1` |

`.btn-cta` is only for the logging wizards' own pinned footer (LiveAttackForm, PastAttackForm, UpdateAttackForm, EndAttackForm) and the summary screens' stacked footer (`SummaryFooter`: PastAttackSaved, AttackEndedSummary, VoiceReview) — both buttons of a step-navigation footer take it, never just the primary. Every other footer (Sheet, ProfileSubPage, ConfirmDialog, the Default role above) stays as it was.

- **Outline on pressable controls:** `--color-border-control` (3:1). Hairlines between readable content: `--color-bg-border`.
- **Disabled `btn-primary`/`btn-secondary`:** automatic muted `bg-raised` treatment with dimmed label (a `color-mix`). Never `disabled:opacity-40`.
- **`btn-secondary` outline is a `ring` (inset box-shadow), never a `border`** — a border adds 2px and breaks alignment.
- **Selected state fill:** `--color-selected-fill` token, `text-primary font-semibold` label. Never solid accent (accent = action, selection = state). Defined in `chipStyles.ts` `CHIP_ON`/`CHIP_OFF`. **Landmine:** `theme.css` defines `--color-selected` for an unrelated purpose; grep it before adding any new token.

## Dark-first design, photophobia-aware

Dark is default. `color-scheme: dark` globally. **Never use `dark:` prefixes.** Light palette via manual toggle in Profile (`data-theme="light"`); no `prefers-color-scheme` detection. Attack mode always overrides.

**Palette rules (see [`docs/palette.md`](docs/palette.md) for measured values):**
- No saturated blue. Accent is low-saturation sage. No `#fff`, `#000`, or max-contrast pairing.
- Four surfaces: `bg-base` (page) · `bg-surface` (card) · `bg-raised` (card on card) · `bg-elevated` (hover state one step up from `bg-raised` — the flow-header circle buttons).
- Key tokens: `--color-bg-base` `#1b1a18` · `--color-text-primary` `#cdc7bb` (deliberately not dossier's `#e4dfd6`) · `--color-accent` `#7fa187` · severity `#8fb096` / `#c39257` / `#c68880`.
- **Check new severity colours against `bg-raised`**, not just the page.
- Three token values deliberately differ from the dossier's — don't "restore" them.
- No purple or blue, no drop shadows.

**Selected chips:** `ChipCheck` glyph, drawn only when selected — chips hug their label and a row may hop on tap (2026-11-29; `reserve` keeps the slot for full-width rows). `RadioDot` for pick-one rows (`role="radiogroup"`); `ChipCheck` for pick-any (`aria-pressed`). `.tap-44` for small controls with room; `.tap-44-y` for chips in rows. Both states use `ring`, never `border`.

**SVG/Recharts mirror tokens by hand** — theme-aware functions via `useUiTheme()`. Change a token → change these too: `headDiagram.ts`, `SeverityChart.tsx`, `SeverityBreakdown.tsx`, `HeadHeatmap.tsx`, `StatsView.tsx`, `AreaSeverityPicker.tsx`. Plus `Color.liddSeverity` in the widget extension.

**Type:** Lexend variable (400–700), self-hosted. Emphasis is `font-medium` (500); `font-bold` for headline numbers only. No light/thin weight. Body floor 16px, caption floor 14px, no exceptions. Text scale 87.5%–150%. `BottomNav` and `AttackModeStrip` cap their font sizes. Atkinson Hyperlegible Next is opt-in (`data-font="atkinson"`).

### Attack mode

`data-theme="attack"` on `<html>`, reachable from `AttackModePill` on Today while off (44px pill, sunglasses mark + "Attack mode", top of the hero / first-run `TopBar`). While on, the pill is gone and `AttackModeStrip` ("Attack mode on" + **Turn off**) joins the top of `BottomNav` on **every tab**, type and height pinned in px (56px; the scroll reserve grows by 57px). Focus hands off between the two. Overrides light/dark.

- Darker/warmer tokens: `--color-bg-base` `#14140f`, text `#c9c4b8`.
- Body text floor 20px. All animation cut (`prefers-reduced-motion` honoured for everyone).
- Dim floor 0.35 in `BrightnessOverlay`, **not** written to `hd_brightness`.
- Icon: sunglasses (`AttackModeIcon`, 2026-11-25; replaced the arcs). Never a sun, moon, open eye or mask — all taken.
- Pill z-45 above scrim z-35. Hero is **not `isolate`**.
- `SunriseIcon` for "Woke up with this migraine" (not emoji — no full-colour glyphs).
- Reduced Today: keeps the hero, the unanswered 2-hour check-in card and the last-dose card; drops the week card, the tiles and HIT-6. No overuse warning in any mode since 2026-11-30.
