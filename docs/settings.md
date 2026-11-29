# Settings tab and HIT-6

Moved out of `CLAUDE.md` on 2026-11-29 so a session reads it only when it touches this area. The reasoning behind these rules is in `docs/decisions.md`.

## Settings tab (internally `profile`)

Labelled "Settings" with gear. Six rows in two groups → sub-pages via `ProfileSubPage` (owns top bar + scroll). **Sub-pages are drill-downs** (enter from right, back chevron) — not modals. Sheets live in `App.tsx`, not `ProfileView`.

### HIT-6

Six questions, scored 36–78. One per screen, no auto-advance. Prompts on Today when due; "Not now" writes `hd_hit6_dismissed` (durable, own key, not synced). Not shown in attack mode. Entries can't be edited (deleting offered instead). Scored values stored. Five responses not evenly spaced (6/8/10/11/13). Sync: whole-list last-write-wins, own columns. Licensed instrument — public release needs permission.
