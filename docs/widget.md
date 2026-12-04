# Home-screen widget (WidgetKit)

Rules for the LiddWidget extension first, then the reasoning, history, and debugging notes.

## Rules

*Moved out of `CLAUDE.md` on 2026-11-29. Read these first; the sections after them are the reasoning.*

### Home-screen widget (WidgetKit)

`ios/App/LiddWidget/`. Key rules:

- Widget never reads the diary — `widgetSnapshot.ts` builds the payload; extension only draws.
- Uses `LiddWidgetPlugin` + App Group `group.com.sunny.migrainetracker2` (not `@capacitor/preferences`).
- Write + `reloadAllTimelines()` in one call.
- `LiddBridgeViewController` registers plugin with `registerPluginInstance` (not Type). `Main.storyboard` must point to this subclass.
- `useWidgetSnapshot` watches data, not writers. Publish on `hidden` is load-bearing.
- `LiddWidgetShared.swift` compiled into both targets (shared contract).
- Payload v2: `series` array. `LiddWidgetShared.supportedVersion` must match `WIDGET_SNAPSHOT_VERSION`.
- Lexend as 3 static instances (400/500/600) via fontTools instancer. Registered through `UIAppFonts`.
- `App.xcscheme` checked in under `xcshareddata/xcschemes`. Run `App` scheme, never `LiddWidget`.
- No monthly figures on widget (§9.2). Content top-left anchored, mark bottom-right in every state. `prominent` for lone figures only (ongoing never qualifies). Palette mirrored by hand.
- Timeline entries at wording-change moments. Views must never read the clock — use `entryDate`.
- "No change" button was built and removed — notification handles this better.

## Architecture: web → extension

The widget **never reads the diary directly**. The data flow is:

1. `widgetSnapshot.ts` (web layer) computes the widget payload from localStorage.
2. `useWidgetSnapshot` hook watches attack/medication/settings data and calls `LiddWidgetPlugin.setSnapshot()` whenever anything changes.
3. The plugin writes the JSON payload to the App Group container (`group.com.sunny.migrainetracker2`).
4. `reloadAllTimelines()` tells WidgetKit to re-render.
5. The Swift extension (`LiddWidget/`) reads the App Group container and draws.

The extension computes nothing — no date math, no severity aggregation, no string formatting beyond what `entryDate` provides. All logic lives in the web layer.

## Why LiddWidgetPlugin, not @capacitor/preferences

`@capacitor/preferences` stores to `UserDefaults.standard`, which is **not** accessible from an extension. The widget needs an App Group suite (`group.com.sunny.migrainetracker2`). `LiddWidgetPlugin` writes to `UserDefaults(suiteName:)` for that group.

## LiddBridgeViewController

`Main.storyboard`'s initial view controller must point to `LiddBridgeViewController` (a subclass of Capacitor's `CAPBridgeViewController`). This subclass calls `registerPluginInstance` — not the Type-based `registerPlugin` — because the plugin instance holds a reference to the App Group suite.

If `Main.storyboard` points to the base `CAPBridgeViewController`, the plugin silently doesn't register and `setSnapshot()` becomes a no-op.

## Payload versioning

The payload uses v2 format with a `series` array (array of daily entries for the sparkline). `LiddWidgetShared.supportedVersion` in the Swift shared code must match `WIDGET_SNAPSHOT_VERSION` in the TS code. A version mismatch causes the extension to show a "Please open Lidd" placeholder.

`LiddWidgetShared.swift` is compiled into **both** the App target and the LiddWidget target (via target membership). It's the shared contract between web-layer output and extension input.

## Typography

Lexend is included as **3 static instances** (400/500/600) generated via fontTools instancer from the variable font. WidgetKit doesn't support variable fonts. The instances are registered through `UIAppFonts` in the extension's Info.plist.

## Timeline entries

WidgetKit calls the provider's `timeline(in:completion:)` to get entries. The provider puts an entry at each **wording-change moment** — e.g. when "2 hours ago" should become "3 hours ago", or when an ongoing attack's elapsed time text changes.

**Views must never read the clock.** Use `entryDate` for all time-relative text. Reading `Date()` in a widget view produces stale values (WidgetKit caches views and replays them).

## Content layout rules

- Content **top-left anchored**, mark (the Lidd logo/icon) **bottom-right** in every widget family/state.
- `prominent` text style only for a **lone figure** (e.g. "12 days" on a no-attack widget). An ongoing attack never qualifies — it has too many elements.
- Since 2026-11-29 the widget is the v4 card: eyebrow, figure with stepped-down units, solid `SevBox`, `bg-surface` ground. The 24 h dose count is summed on the widget side from `windowDoses` (`Dose.unitsInWindow(at:)`).
- No monthly figures on the widget (§9.2 of the research dossier).
- Palette is mirrored by hand from the web layer's CSS tokens — there's no shared source. Change a token → change the Swift `Color.liddSeverity` / `Color.liddAccent` etc.

## "No change" button — built and removed

A "No change" button was built into the widget (tapping it would log a `notification_no_change` snapshot). It was removed because:
1. WidgetKit button actions are unreliable on older iOS versions.
2. The notification-based "No change" flow is more discoverable and handles the reminder rescheduling.
3. A widget button that writes data needs the app to be running (or to wake it via deep link), adding latency.

The notification flow handles this better — the user taps "No change" on the notification itself.

## Deep links

**During an attack, a tap opens Add update for it** (2026-12-04). Otherwise a tap just opens the app.

- `LiddWidgetView` sets `.widgetURL(lidd://update?attack=<id>)` only when the payload has `ongoing`; the id was already in the payload.
- The `lidd` scheme is registered in `App/Info.plist` (`CFBundleURLTypes`).
- `AppDelegate`'s `open url` hands it to `NotificationActionHandler.recordWidgetURL`, which queues the same `update` answer as the reminder's "Something changed" button. `App.tsx`'s drain opens the sheet. **No `@capacitor/app`**: a live event is the path that failed for reminders, and the queue already survives a cold launch.
- If the app is already in front there's no visibility change, so the handler also dispatches a window `focus` event to make the drain run now.
- Checked on the simulator with `simctl openurl`, cold and already-open: Add update opened for the attack both times. **Not yet tapped from a real widget on a phone.**

## Build and run

- `App.xcscheme` is checked in under `xcshareddata/xcschemes`. Always run the **App** scheme, never `LiddWidget` — the widget scheme builds only the extension, which can't launch standalone.
- Free provisioning works for the widget + App Group (verified August 2026).
- To preview a specific widget state during development, write to the App Group container plist (not `defaults write`, which targets the wrong domain).

## Publish on hidden

`useWidgetSnapshot` publishes the payload on the `visibilitychange` → `hidden` event. This is **load-bearing**: iOS fires `hidden` when the user switches away from the app, ensuring the widget has fresh data for when the home screen is visible. Without this, the widget could show stale data for hours.
