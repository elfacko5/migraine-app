# Settings tab

Moved out of `CLAUDE.md` on 2026-11-29 so a session reads it only when it touches this area. The reasoning behind these rules is in `docs/decisions.md`.

## Settings tab (internally `profile`)

Labelled "Settings" with gear. Five rows in two groups (My medications, Reminders; Display & attack mode, Data, About) → sub-pages via `ProfileSubPage` (owns top bar + scroll). **Sub-pages are drill-downs** (enter from right, back chevron) — not modals. Sheets live in `App.tsx`, not `ProfileView`.

### About

Version, the "diary, not a diagnosis" paragraph, **When to see a doctor** and Send feedback. When to see a doctor (2026-12-02) is general information, the same for everyone, and says Lidd doesn't look for these signs in the diary. **It must never read the diary**: a warning drawn from what someone logged is a medical judgement (`docs/decisions.md`, "Regulatory decisions applied"). Wording to be checked by a clinician before launch.

### HIT-6 (removed 2026-12-02)

**Not in v1**: a licensed instrument, and a public release needs QualityMetric's permission. The code is in git history before 57527ae; stored answers stay in `hd_hit6`/`hd_hit6_dismissed` and in exports. What it was: six questions, scored 36–78. One per screen, no auto-advance. Prompts on Today when due; "Not now" writes `hd_hit6_dismissed` (durable, own key, not synced). Not shown in attack mode. Entries can't be edited (deleting offered instead). Scored values stored. Five responses not evenly spaced (6/8/10/11/13). Sync: whole-list last-write-wins, own columns. Licensed instrument — public release needs permission.
