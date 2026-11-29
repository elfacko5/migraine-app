# Viewport-height architecture — why it looks like this

The invariants come first. After them is the confirmed-on-device iOS bug behind them, kept because several plausible fixes shipped and made things worse before the current one stuck (see git log around `5bf13a4`…`a25b2fa`).

## Rules

*Moved out of `CLAUDE.md` on 2026-11-29. Read these first; the sections after them are the reasoning.*

### Viewport architecture

**Don't revert to `position: fixed`.**

Root: `position: relative`, `height: var(--app-height, 100dvh)`, `translateY(var(--app-offset, 0px))`, `overflow-hidden`. Everything floating is `position: absolute` against the root. Scrolling in nested `h-full overflow-y-auto` div. `html`/`body`: `overflow: hidden; height: 100%`.

Invariants: `--app-height` tracks real viewport (trusts `window.screen` on cold PWA relaunch). `--app-offset` pins shell when keyboard is up (both height and offset required). **Never `position: fixed`** for shell-anchored elements. Root transform is plain `translateY` (not `will-change: transform`).

### iOS form-field quirks

- Focus zoom: viewport meta has `maximum-scale=1, user-scalable=no` (only Capacitor WebView honours these).
- Date/time inputs: `appearance: none` in `index.css` drops native sizing.

This exists because of a real, confirmed-on-device iOS bug, found only after several failed fix attempts based on screenshots alone (see git log around commits `5bf13a4`…`a25b2fa` for the full trail):

- **`--app-height`** (`src/hooks/useViewportHeight.ts`) tracks the real viewport height into a CSS var. After a **cold PWA relaunch** (force-quit from the app switcher, then reopened from the home-screen icon — not just backgrounded/resumed), WebKit can report `visualViewport.height`/`innerHeight` as if the translucent status bar were opaque reserved space rather than an overlay — a stable, self-consistent wrong number, not a stale one, so simply re-measuring later doesn't fix it. Below a ~100px shortfall the hook trusts `window.screen`'s physical dimensions instead of the browser's own figure.
- **That threshold alone can't identify the status-bar bug** — the original "a keyboard is always 200px+" reasoning was wrong. The keyboard's *input accessory bar* alone takes ~68px, squarely inside the sub-100px band. So the workaround is additionally gated on `isKeyboardOpen()` (a focused `input`/`textarea`, or a non-zero `visualViewport.offsetTop`): focus, not magnitude, tells the two cases apart. Date/time inputs count — they raise a picker rather than a keyboard, but offset the viewport identically.
- **Even with `--app-height` correct, `position: fixed` elements were still broken.** Confirmed via live Safari Web Inspector (USB-connected iPhone, `Develop` menu → device → page) on the real device, not just theory: in this broken state WebKit **hard-clips** `position: fixed` content to its own short native viewport — e.g. `BottomNav`'s icons rendered but its labels (further down in the same fixed box) didn't, no matter what `top`/`bottom`/`transform` values were used to try to reposition it. No CSS offset on a `fixed` element can escape that clip. The only fix was to stop using `position: fixed` for these elements entirely and anchor them to a correctly-sized, non-scrolling `position: relative` ancestor instead (`position: absolute`), which isn't subject to the same clip.
- **`--app-offset` pins the shell to the *visible* region when the keyboard is up.** WebKit does not shorten the layout viewport for the keyboard: it keeps the layout viewport full height and describes what's actually on screen as `[visualViewport.offsetTop, + visualViewport.height]`. Two failure modes follow, and both were shipped and reverted before the current fix:
  - Sizing the shell to `visualViewport.height` alone **subtracts the keyboard twice** when WebKit *has* offset — the shell ends where the keyboard starts *and* is shifted up by the same amount again, stranding `BottomNav` mid-screen with a gap beneath it.
  - Keeping the shell at full height and relying on WebKit's offset fails when it *hasn't* offset — it only scrolls when it must reveal the focused field, so focusing an already-visible field leaves `offsetTop` at 0 and the nav underneath the keyboard, until an unrelated scroll makes it snap into place.
  
  The shell therefore takes its height from `visualViewport.height` **and** translates by `visualViewport.offsetTop`, covering the visible region either way. `focusin`/`focusout` are observed directly, because the viewport resize can land before `activeElement` settles.
- The root's `transform` is a plain `translateY`, deliberately **not** the `will-change: transform` containing-block trick that once broke `Sheet` entirely. Every overlay is already `absolute` against the root, so nothing depends on it not establishing a containing block — but verify `Sheet` still covers the full shell if you touch this.
- If you ever need to add another floating/overlay element (another pill, another full-screen layer), give it `absolute` relative to this root — **not** `fixed` — or it will silently reintroduce this bug on the next cold launch.
- This structure reproduces a distinct, confirmed **Chromium desktop preview** bug (a scrollable sibling's `getBoundingClientRect()` disagreeing with its own `offsetTop`/`offsetParent` after a tab switch) that does **not** occur on real Safari — irrelevant in production, since every shipping target (installed PWA, native iOS build) is WebKit, but don't mistake it for a regression if you see it while testing in the sandboxed preview browser or desktop Chrome.
- **Debugging method note:** screenshots alone were not enough to diagnose this — several fixes shipped, verified only by reasoning + screenshots, and made things worse (a `will-change: transform` containing-block trick broke `Sheet`'s overlay behavior entirely; a `top` + `translateY(-100%)` anchoring attempt overshot past the true edge). What actually cracked it was connecting the real iPhone to a Mac via Safari's Web Inspector (`Settings → Safari → Advanced → Web Inspector` on the phone, `Develop` menu in Safari on the Mac) and running diagnostic JS directly against the live, broken DOM. If this class of bug resurfaces, reach for that first rather than iterating blind. The keyboard-offset work above repeated the same lesson: two wrong fixes shipped from reasoning about screenshots, and only measuring `visualViewport.height`/`offsetTop` against the shell's own rect settled it.
- **Measuring inside the native app without Web Inspector.** For the Capacitor build there's a cheap offline channel: inject a probe `<script>` into `public/index.html` *inside the installed simulator bundle* (`xcrun simctl get_app_container <udid> <bundle-id>`), have it write numbers to `localStorage`, relaunch, then read them straight off disk with `sqlite3` from `…/Library/WebKit/**/localstorage.sqlite3` (values are UTF-16). No rebuild per iteration, and it works when the app renders nothing at all. Reinstall the app afterwards to drop the probe.

