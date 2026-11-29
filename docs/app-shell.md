# App shell — tabs, TopBar, FAB

Moved out of `CLAUDE.md` on 2026-11-29 so a session reads it only when it touches this area. The reasoning behind these rules is in `docs/decisions.md`.

## App shell

`App.tsx` owns sheet/modal state and routes notifications. Four tabs (Today/Logs/Insights/Settings), no router. **Nav at capacity** — new destinations go inside a tab. Lucide paths at stroke 1.8: `calendar`, `list`, `line-chart`, `settings`. FAB (58px) in the bar.

- Today renders no `TopBar` while hero is on screen. First-run `TopBar` has no visible title (sr-only "Today"); the Attack mode pill takes its row.
- `TopBar` has no bottom border. Tab titles 34px in `rem`. `TopBar` **must stay inside the scroll div**.
- Bottom clearance: `calc(7rem + env(safe-area-inset-bottom))`, plus 57px while attack mode's strip is on the nav.
- Header padding: `calc(2rem + env(safe-area-inset-top))`.

## FAB menu

`FabMenu` in `BottomNav`, WAI-ARIA menu-button. No ongoing: Log an attack / Add a past attack. Ongoing: Add an update / End attack. Accessible name: "Log or update an attack". The ongoing/not-ongoing split prevents concurrent ongoing attacks.
