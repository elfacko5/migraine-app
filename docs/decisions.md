# Decision log

Why things are the way they are, and what was tried and rejected. `CLAUDE.md` and the area files it points to cover *how* each piece works; this is the record of the calls behind them, so they don't get re-litigated or accidentally reverted.

## Platform

- **Wrap the existing web app with Capacitor rather than rewrite it.** The two things that justified going native — reminders surviving a force-quit, and real Siri App Intents — are both reachable from a wrapped app, and ~90% of the codebase (data model, hooks, stats, sync, every component) carries over untouched. *Rejected:* a React Native rewrite (business logic ports, but every component and the hand-inlined head-diagram SVG get rebuilt) and a SwiftUI rewrite (cleanest long-term, but re-derives everything in this file by hand — months, for a personal app whose value is the data model, not the chrome).
- **The PWA stays alive alongside the native build.** It's still how the app is developed and how the browser tooling exercises it, and it's the fallback if the native track is ever abandoned. Anything that must differ branches on `Capacitor.isNativePlatform()` at runtime; nothing is forked.
- **The App Store is not a goal yet.** If it becomes one, the bundle identifier needs settling deliberately first (it's permanent per app record — see below), and Apple's requirements bite on *behaviour*, not on the framework: an in-app account-deletion path, since Supabase sign-in creates accounts, plus a hosted privacy policy and accurate health-data declarations. Sign in with Apple is *not* triggered by email/OTP sign-in.

## Distribution and signing

- **Free provisioning, not the paid account.** It covers everything worth testing on device — local notifications need no entitlement, only *remote* push does. The cost is a 7-day expiry. *Revisit if:* TestFlight becomes useful (sharing with others, or installing without a cable during an actual migraine, when plugging into a laptop is the last thing anyone wants).
- **Bundle id is `com.sunny.migrainetracker2`.** The `2` is not meaningful — the original id could not be registered, and renaming was the fastest way past it. Worth settling deliberately before any Store submission.

## Home-screen widget

Built 2026-08-25, as a read-only widget first.

- **The widget shows attack state and the dose position, and deliberately not the monthly figures.** Migraine days a month is the number a clinician asks for, and it is exactly the wrong thing to pin to a home screen: seen thirty times a day it becomes a score for a health outcome, which §9.2 rules out. The same reasoning that keeps streaks out of Insights keeps the day count off the widget. *If it is ever wanted*, it should be an alternate configuration the user opts into, never the default face.
- **The extension is handed a computed payload, not the diary.** It could have been given the attacks and left to derive its own figures — that is one fewer moving part — but a widget that computes is a widget that can disagree with the app, and nothing about a wrong widget is visible from inside the app. Deriving on the web side means the severity pair, the overuse reference point and the dose position each have exactly one implementation.
- **Summing the 24-hour dose window is the one thing the extension does compute, because a total decays.** A dose ages out of the window while the app is closed, so a frozen number over-reports precisely when it matters. Handing over the individual doses with units already resolved keeps the parsing (`doseUnits`' narrow read, the retired-entry filter) on one side and gives the extension arithmetic it can safely own — plus a timeline entry at each expiry, so it is right in between refreshes. **No longer live (2026-09-01):** the count this served was dropped from the medication column, so the extension now sums nothing and the expiry entries are gone. The reasoning stands for when it returns.
- **A separate native plugin rather than `@capacitor/preferences`.** The two existing handoffs ride Preferences, and reusing it was the obvious move — but Preferences writes to `UserDefaults.standard`, which a separate process cannot read, and its group option switches the store *globally*, which would move `pendingNotificationActions` and `pendingVoiceEntry` out from under the paths the Swift notification handler and the Siri intent write to by hand. Silently, and on a code path nobody would connect to a widget change. One key through its own plugin is the smaller change.
- **Elapsed times were built on `Text(_:style:.relative)` and that was the wrong call** (reversed on device, 2026-09-01). The reasoning was that WidgetKit's refresh budget could not buy a per-minute rewrite, so the choice looked like one between the app's phrasing and being correct. It wasn't: under an hour that style renders seconds, so the widget put a counter ticking once a second on the home screen — in an app whose palette exists to avoid drawing the eye and which cuts every animation in attack mode. The premise was also wrong. Entries inside a single timeline are pre-rendered and don't each cost a refresh, so a minute-accurate string is affordable after all, and once the figure is in days it changes daily. **The general lesson is the one worth keeping: "the platform gives it to you free" is a claim about cost, not about whether the result is the right thing to show.**
- **Two hours were lost to Capacitor's plugin registration, twice over.** A plugin in the app target is never auto-registered (only npm packages listed in the generated `capacitor.config.json` are), and then `registerPluginType` — the API that looks right — returns immediately while auto-registration is on. Both failures present identically: the bridge is up, the call crosses, and the web side gets `UNIMPLEMENTED`. `registerPluginInstance` from a `CAPBridgeViewController` subclass is the working route.
- **App Groups were expected to force the paid account, and don't.** The capability is widely described as unavailable to personal teams, and this was written up as the blocker on shipping the widget to a phone. It is wrong: Xcode issued locally-generated profiles for both the app and the extension with the group entitlement in them, on the same free team and the same 7-day expiry as everything else. Recorded because the assumption is the kind that quietly parks a feature — check what the toolchain actually does before deciding a capability is out of reach.
- **The ongoing state was redesigned from a canvas of three directions** (2026-09-01), after Sunny read the first build as "a bunch of text with no visual hierarchy". A — duration as the headline, severity as a coloured numeral — shipped first. **C superseded it the same day**, on Sunny's call: the Logs sparkline showing the attack's trajectory, with the numeral kept smaller as the line's endpoint. A is still on the canvas. **B was never built** — severity as the hero with a 10-step scale marking the peak — and the reason still holds: the scale is close to a progress bar, a shape that implies a goal, which is the wrong metaphor for a symptom.
- **C was worth reaching for precisely because it was the expensive one.** A and B are view changes; C needed the readings in the payload rather than just now and peak, which is a contract change across a process boundary and gets no cheaper by waiting. The thing it buys is the question two numbers cannot answer — whether the attack is climbing or easing off — which is most of what a glance at a home screen is for, and otherwise costs opening the app. **The general shape: when one option among several is the only one that changes an interface between components, its cost is the one that compounds, and that is an argument for doing it early rather than a reason to defer it.**
- **The severity numeral went down, not up, under C.** Under A the digit and the duration were peers competing for the same job, and two corrections in opposite directions (40pt, then 26pt to match) were tuning a balance the tile shape could not win. With a line above it the numeral is a caption on a figure already drawn, so 20pt is right. *The fix for "no hierarchy" is rarely "make one thing much bigger"* — that lesson survives A, and C is what it looks like applied properly.
- **Colour carries severity here, where the Today hero refuses it.** The hero states severity as plain text because it sits on artwork, where a tinted number reads as part of the illustration. The widget sits on a flat ground, so the ramp does the work the Logs list already lets it do — magnitude registers before the digit is read. Not an inconsistency: the same rule applied to two different surfaces.
- **Sizing the severity figure took two corrections in opposite directions.** The first version had every line at one of two sizes and no hierarchy at all; the fix made the numeral 40pt against a 26pt headline, which Sunny read as off balance — correctly, it was then the loudest thing on the widget. It ended matching the duration's size, with colour and weight as the only separators. Worth remembering as a shape: *the fix for "no hierarchy" is rarely "make one thing much bigger"* — it was the run-on sentence, not the size, that flattened the original.
- **The medication column lost its 24-hour dose count on Sunny's call**, trimmed to the time, the drug and the next dose. Recorded because the count was load-bearing elsewhere in the design: it is the only figure on any surface that answers "how much is already in me" without opening the app, and it is why the payload carries `windowDoses` at all. That field stays, unused, so the count can come back without a contract change.
- **Adding the widget target silently deleted the `App` scheme.** Xcode's auto-created schemes live in `xcuserdata` and are neither shared nor tracked, so rewriting the project file took the only way to run the app with it — presenting as a launch that hung on the widget extension, an error that reads like a signing fault. The scheme is now checked in. General lesson: anything Xcode "creates automatically" is not a thing to depend on across a scripted project edit.

- **The interactive "No change" button was built and removed on the same day (2026-09-01).** It shipped as an iOS 17 `AppIntent` in the extension, writing a group-side queue that `LiddWidgetPlugin` drained into the existing `consumePendingActions` path, and it round-tripped end to end on device. Sunny then called it, and the call was right. Recorded at length because it is an obvious thing to propose again.
  - **The case for it still stands.** A `no_change` reading is the cheapest answer to give and among the most valuable to hold — the plateau analytics are built out of consecutive `no_change` runs, and it is exactly the reading nobody opens an app to log.
  - **What killed it is that the lock-screen reminder already offers the same action**, on a cadence that is coming anyway. The button's only real gain was answering *earlier* than the reminder. Against that it was the largest single source of layout trouble on the surface: it forced a reserved-width constant on the label, it made the square family read as crowded, and it caused the medium overflow bug. **A shortcut to something already one tap away has to earn its structural cost, and this one didn't.**
  - **Its confirmation state was never designed, and that is the real fault.** A tap that redraws to the previous state is indistinguishable from a broken button, so the control swapped to a `✓ Noted` check — which then persisted until the app next ran and drained the queue. Its lifetime was therefore invisible: seconds if the app happened to wake, hours if not. Sunny's question was "when does it go back?", and there was no answer to give. **If this is rebuilt, the confirmation is the part to design first** — the intent and the queue were the easy half, and building the easy half first is what produced a feature that worked and still had to come out.
  - **"Why is there no *log a change* button?"** Because a change needs the wizard — which areas, what severity — so it cannot complete in a tap; it can only open the app, which additionally needs `@capacitor/app`. The control was structurally the lone half of a pair and read that way. **A single action from a set is worth shipping only when the others are genuinely unnecessary, not merely harder.**
  - Two things were cheaper than the earlier deferral note assumed, and are worth keeping if it returns: it needs **no notification machinery** (nothing has fired when the button is tapped, so the pending reminder still arrives and the drain re-times it as it would a hand-logged reading — no `notifId()` folding, no `notificationConfig` in the extension), and the **second queue is the whole cost**, unavoidable because `UserDefaults.standard` is invisible to the extension and Preferences' group option switches the store globally.
  - Everything is in git at `0d785c2`.
- **The widget got the Today hero's artwork and lost it again, same day.** `HomeCard`'s recipe ported cleanly — image on the trailing 64%, opaque gradient stop past its left edge, fading from the ground colour itself — and on the wide family it looked right; the square family needed the fade turned through 90° because a 64% band there spends 40% of the width on a dark wash. Sunny dropped it once the mark had moved out of the corner it was competing for: **on a surface with none of the app's protections the picture was the loudest thing the widget had**, and two lines of text on the flat ground read better. Worth keeping as a shape: *the reason a decoration looked necessary can be a layout problem, and fixing the layout can remove the need for the decoration.*
- **The mark took four placements to settle.** Top-right (the platform's habit, but the one corner every state already uses for its label — they overlapped once the label grew), inline before the label (fixed the collision but forced the mark down to the label's line height, defeating the point of enlarging it), bottom-left (nicer on the attack-free card alone, but only works where there is empty space beneath the text, so the ongoing card would have needed it elsewhere), and finally **trailing edge, level with the content** — bottom-right during an attack where the block ends on its severity row, centred off one where the block is centred. The rule that survived is *the mark lines up with the bottom-left content*, not *the mark sits in corner X*. **A position rule that every state can honour beats a nicer position that one state can.**
- **Restyled to the v4 card, 2026-11-29 (W1/W2 boards).** Uppercase eyebrow naming the state ("Attack ongoing" with a sage live dot, "Attack-free", "Last taken"), headline figures with their units a step down ("1 h 12 min", "12 days"), severity as the solid filled number the Logs row uses, and the widget ground moved from `bg-base` to `bg-surface` because on a home screen the widget *is* the card. Attack-free gained "Last one" and the date. **The 24-hour dose count is back** ("1 of 2 / in 24 h", or a bare count with no max entered — backlog item 12), summed in `LiddSnapshot.Dose.unitsInWindow(at:)` with a timeline entry at each dose's expiry. **Left out of the boards on purpose:** the 4-week grid, the month calendar, "↓ from 9" and "4/10 triptan days" (monthly figures, §9.2, see the first bullet of this section); the buttons (no deep links yet); W3's "Still going?" state (the app has no matching question); large and lock-screen families. **Kept against the boards:** the trajectory line on small and medium (direction C). The peak sits on its own line under "pain now" because one line truncated on the small family. Verified by rendering the views with `ImageRenderer` in a throwaway simulator binary (`xcrun simctl spawn booted …`), not on the home screen — not yet seen on device.
- **The widget's trajectory line is the hero's, sage, since 2026-11-29** (June: "match to what's in app"). It was coloured by the severity ramp at the peak, so an attack that reached 9 drew terracotta on the widget and sage on Today for the same readings. It now copies `HeroSparkline`: accent line, `--color-divider` baseline, end dot for "now". Severity colour stays on the solid number beside it.
- **Verifying a widget state without running the app is its own skill, and two of the obvious moves are wrong.** `xcrun simctl spawn <udid> defaults write group.…` and the extension read **different stores** — `defaults read` will echo back a payload the widget never sees, which cost most of an afternoon before the two were diffed. The store that matters is the App Group *container plist*, written with `plutil -replace` and followed by a simulator reboot so `cfprefsd` re-reads it. `launchctl kickstart -k system/com.apple.chronod` leaves both widgets rendering as blank white placeholders and needs another reboot to recover. Timeline caching is real too — entries carry the snapshot captured when `getTimeline` ran, and the attack-free branch schedules about a month of them — but it was not what made the state stick.
- **Lexend reached the extension as three static instances** cut from the app's variable woff2 with `fontTools.varLib.instancer`. CoreText cannot read woff2 at all, so the app's own file was never shippable as-is; static instances rather than the variable file because selecting a weight axis at runtime needs `kCTFontVariationAttribute` where three PostScript names are a lookup that visibly works or doesn't. 400/500/600, nothing lighter, the app's own rule.

## Voice logging

- **No in-app microphone.** iOS Safari doesn't implement the Web Speech API, so a mic button would silently do nothing on the one platform this ships to. Voice therefore always comes from Siri, which does its own dictation.
- **The Shortcut deep link came first and stays.** It was the only option before the native shell, and it's still the only option on the PWA. The App Intent is the native upgrade, not a replacement — both converge on one handler.
- **Neither path writes an attack directly; both hand over a transcript.** Native code can't reach `localStorage` inside the WebView. Even if it could, the wizard still opening for review is the right behaviour: the parser is fuzzy, and silently saving a misheard reading into health data is worse than making the user tap through.
- **The parser is deliberately dumb** — substring/prefix matching over the user's own chip lists, not NLP, and the raw transcript is always kept verbatim as the note. A cleverer parser that silently drops what it doesn't understand would be worse than an obvious one whose guesses are visible in the prefill banner.
- **The wizard still opens, but a complete voice entry is one tap from saved.** Siri cutting the user off is normal, not exceptional, so the answer is to make an incomplete parse visibly incomplete rather than to trust it — the banner distinguishes a heard severity from an invented one, and the one-tap save is withheld until an invented one has been seen. *Rejected:* auto-saving a voice entry outright (the parser is fuzzy and this is a health record) and dropping the default severity so `areas` could hold "unset" (it ripples through every consumer of `snapshot.areas` for one input path).

#### From the 2026-08-14 device tests

Six rounds of "say a sentence into Siri, read the review screen" on a real phone. Every one of these was a real transcript the parser got wrong, not a hypothetical; the mechanics are in the voice-parsing bullets above, and these are the calls behind them.

- **"Honest about what it heard" cuts both ways.** The rule was always *never print a guess as a fact*; the review screen was breaking its mirror image — printing a fact as a guess. One unrated area drove every row to "no severity heard" while the transcript quoted underneath plainly contained the numbers. Marking a real answer unheard devalues the marker by crying wolf, so `severityHeardFor` is per-area and only the one-tap save gates on the all-areas flag. *Rejected:* leaving the single flag and softening the wording — the wording wasn't wrong, the claim was.
- **A dose without a name is still a dose.** Dictation drops drug names constantly ("one tablet of **Treo** this morning" → "one tablet of this morning"), and rejecting the name used to discard the whole event, its timestamp with it. Quantity and form alone are unambiguous, so the dose survives unnamed and keeps its time; `LogForm` shows it as *Unnamed*. Losing a medication event out of a health record is worse than an obviously blank field, and a blank name is visibly blank in a way a wrong time is not.
- **A guess is refused where two readings are equally likely, even though it costs a timestamp.** "One tablet at 10" against an attack with no pinned start could be 10:00 today or 22:00 yesterday, so `resolveBareHour` returns null and the dose reads "no time given". Same principle as the start time refusing a bare hour. *Not yet decided:* whether to prefer the more recent candidate — it's a one-line change if the blank turns out to annoy more than a wrong time would.
- **A drug name is only ever corrected against the user's own history.** "Treo" came back as "dry" and as "trip"; neither shares a first letter, so `correctAgainstHistory` rejects both and the spoken word stands. Widening the match to catch them would let it rewrite names it has no business touching. The name self-corrects once the drug has been logged manually a single time, which is the intended path.
- **English word order beats raw proximity for side words** (`BACKWARD_PENALTY`). Nearest-wins gave "left side of the jaw" to the *eye* seven characters behind it, which then held two contradictory sides and selected both — turning two explicitly-sided areas into four, two of them carrying severities nobody stated for them.
- **The fourth Siri question is asked unconditionally, which is the second-best design.** The user's own proposal — ask "anything more?" only when the third question got an answer — is better, and needs a `requestValue` inside `perform()`. This file already records that silently failing to prompt once `openAppWhenRun` is set; a required parameter is the only prompt that reliably happens. One extra one-word answer is the accepted cost. *Revisit if* App Intents ever makes conditional prompting dependable.

## Notifications

- **Both backends stay live** (OS-scheduled natively, service worker on web) behind one pair of function signatures, so `useAttacks` never branches on platform.
- **"No change" and "Snooze" are handled in Swift; only "Something changed" opens the app.** All three opened it for a while, because they were handled in JavaScript and a background action does nothing once the app has been evicted — which is exactly when a reminder is most likely to be answered. Native handling removes the trade rather than picking a side of it. *Rejected:* leaving them foreground (the app-opening is the whole annoyance) and having the drain schedule the follow-up reminder instead of the native handler (the chain would stall for however long the app stayed closed, which is the case this is for).
- **The app owns the `UNUserNotificationCenter` delegate rather than Capacitor.** Not a preference: Capacitor installs its router after launch finishes, and iOS requires the delegate during launch. Everything the web layer still needs is forwarded to Capacitor's router by hand.
- **A no-change reading is queued, never written natively, and keeps its tap time.** Native code can't reach `localStorage`. Stamping it at drain time was the obvious shortcut and is wrong — the reading's whole meaning is *when* severity was still holding.
- **Every answer goes through the queue, even the one that opens the app.** "Something changed" was delivered live through Capacitor's notification listener at first, since it foregrounds the app anyway. It silently did nothing on device — the second time this same button had failed for a timing reason nobody can see from the JavaScript side. *Rejected:* finding and fixing the broken link (it is past the points that could be measured, and needs a device to exercise at all) and retrying the forward until it lands (still a live-delivery dependency, just a more complicated one). The queue makes late delivery the worst case instead of no delivery.
- **Web queues through the same key instead of writing directly.** It doesn't need to, but it keeps `App.tsx` on one code path, and `@capacitor/preferences` already spans both platforms.
- **The body states an absolute clock time.** It's composed at schedule time but read whenever the user gets to it, so anything relative is a lie by the time it's seen.
- **Permission is requested before anything is scheduled**, because iOS accepts a request made while permission is undecided and then never delivers it. The request is wrapped so a failure can't cost the user the log entry.

## Layout and viewport

- **The shell is pinned to the visible region** (`--app-height` + `--app-offset`), which is the third approach tried. *Rejected:* sizing it to `visualViewport.height` alone (subtracts the keyboard twice when WebKit has offset, stranding the nav mid-screen), and keeping it full height and relying on WebKit's offset (fails when WebKit *hasn't* offset — a focused field that's already visible leaves the nav under the keyboard until an unrelated scroll snaps it into place).
- **Pinch-zoom is disabled via the viewport meta** to stop WKWebView's focus-zoom wrecking the fixed shell. iOS Safari has ignored those directives since iOS 10, so the PWA keeps pinch-zoom and loses no accessibility; the app's own text-size control is the intended way to enlarge type.
- **Trackpad scrolling in the Simulator is left broken.** Making it work would mean letting the document scroll instead of a nested container — reverting the architecture this file exists to protect. Real devices only produce touch, which works.

## Visual design (2026-08-14)

The Today tab was rebuilt from supplied mockups. The mechanics are under "The Today hero cards"; these are the calls.

- **One `HomeCard` for both states, not two components.** Attack-free and ongoing are the same object saying different things, and building them separately is how they drift apart. It also forced the useful question of what the ongoing card's *headline* is — "Started 3m", the thing you actually want at a glance, rather than a severity badge.
- **The artwork sits behind a gradient rather than in its own panel.** A left-to-right fade from the card's own surface colour is what makes it read as one card instead of an image glued to a box. The stops are weighted towards the text, and that's the tiebreak whenever they conflict: this is read mid-migraine, so contrast under the headline beats showing more of the picture.
- **Severity is stated as "Pain severity: 9", not colour-coded.** The old severity-tinted number and card border stopped working the moment there was artwork behind them — a coloured number on an illustration reads as part of the illustration. Plain text also makes the ongoing and attack-free cards structurally identical, which is what lets them swap without the eye having to re-learn the layout.
- **Images are imported from `src/assets`, not served from `public/`.** Vite fingerprints them; a `public/` file keeps its filename forever and the service worker would happily serve last month's artwork after a swap. They're also re-encoded (1.9 MB → 62 kB) because this is an offline-first PWA that bundles everything it ships.
- **The ongoing card opens `AttackDetail` from its text block.** The whole card can't be the tap target once buttons live inside it, and nesting a button in a button is invalid. *Rejected:* a third "Details" button — clutter on a card whose entire job is to be glanceable.
- **The top bar has no divider and says "Hello".** The content below is the same colour, so the line only made the bar look like chrome bolted above the page; `backdrop-blur` still separates scrolled content from the title. "Hello" because the user knows which app they opened, and Today is the one tab with no list to name itself after.
- **Tab titles are 34px, expressed in `rem`.** A `px` value would make the largest type on screen the one thing that ignores the app's own text-size control, which is backwards for an accessibility feature that exists for people who can't read small text during an attack. The header uses `min-h` so it grows instead of clipping at the bigger scales (46.75px at `xl`). Only the four tab titles — the wizard's step headings were explicitly left alone.

Refined against the device and a supplied spec, in that order:

- **Spacing came from a spec, not from taste, and the gaps are uneven on purpose.** 24px sides, 32px top/bottom, then 4/16/24 down the stack. The label is a kicker belonging to the headline and sits tight to it; the detail line is a separate fact and doesn't. An even stack left the label floating between the two, which is what made the first attempt feel wrong without being obviously wrong.
- **Button radius is `rounded-xl` (12px), left in `rem`.** Same reasoning as the titles: the text-size control grows the buttons, and a pinned `[12px]` would read tighter as they get bigger. It's also the radius ~36 other buttons already use, so the card stopped being the odd one out.
- **The gradient's opaque stop must sit past the image's left edge.** The image is a hard-edged box; wherever the gradient has already begun fading at that edge, flat card colour meets artwork in one step and a seam runs down the card. Cost a round to spot, because moving the image and the gradient felt like one change and is two.
- **Which edge of the artwork survives the crop is per-card (`imageAnchor`), not global.** It depends entirely on where the subject sits in that source and how much dead margin surrounds it. Encoding a per-image judgement as one shared constant is how the next artwork swap silently breaks the other card — which nearly happened when the trimmed ongoing art inverted the correct answer.
- **The headline never wraps.** It overflows the text column onto the artwork instead, because it is the one line that has to land at a glance, and a two-line "Started 24h 38m" grew the card for nothing. Verified at the largest text scale, where it still clears the card edge.
- **Live durations tick on resume, not just on a timer** (`useNowTick`). An interval alone looks right and is wrong on iOS, which suspends a backgrounded page's timers while keeping the page alive — the card then paints a stopped clock. Worth treating as a class of bug rather than three patches, since it applies to anything deriving a duration from `Date.now()` at render.

## Screen polish (2026-08-17)

From a device pass over the logging flows. One theme runs through all of it: **a default must never assert something the user didn't say, and a control must never hide the reason it can't be used.**

- **The update-time picker defaults to now, not to the last reading.** The old default quietly claimed a reading had happened at the attack's start. Every default asserts something, so the question is only which assertion is least wrong — and "the moment you opened this sheet" is the one the user can actually verify at a glance. Same family as the invented-severity and defaulted-start-time rules.
- **"Finish now" is shown disabled rather than hidden.** Appearing only once pain areas were set meant nobody who hadn't already found the shortcut ever would. A greyed control says both that the way out exists and that something is missing; an absent one says nothing. *Rejected:* leaving it hidden and relying on the footer's Next, which is what people were doing the long way round.
- **The Front/Back toggle is a segmented control, not two buttons.** At button weight it read as "press this to continue" — competing with the actual primary action on the same screen — rather than as a switch between two views of one step.
- **The last-entry note is boxed but colourless.** Boxing it stops it reading as a caption belonging to the picker above it. Leaving it untinted is the deliberate half: the supplied example was a blue info panel, and beyond the no-blue palette rule, tinting would draw the eye to the one element on the step that isn't actionable. It's context for the reading being entered, not a message about it.
- **Delete moved from the footer to the top bar.** It was one mis-tap from the primary action. Destructive actions get distance, not just a confirm dialog — though it keeps the dialog too.
- **"Edit details" is specified but deliberately unbuilt.** It needs a decision about whether snapshots become mutable, which is a data-model question rather than a UI one — a snapshot currently means "the state at that time", and editing one rewrites history. Parked at the user's request; Add update holds the primary slot on past attacks meanwhile, rather than shipping a button that does nothing. It likely wants settling together with the summary screen's per-section edits (see Known gaps), since both are "change one part of an existing record".

## Records, filters and impact (2026-08-18)

A pass over the Logs list, the Insights page and where `impact` gets asked. The
theme: **a screen that is scanned and a screen that is read want different
things on them**, and colour in this app carries meaning, so it can't be spent
decoratively.

- **The Logs card carries symptoms and not triggers.** Nausea/vomiting and
  photophobia + phonophobia are ICHD-3 criterion C — part of what makes an
  attack migraine rather than headache — while §4 of the dossier is a warning
  about triggers specifically: many can't be confirmed, some are premonitory
  symptoms mistaken for causes, and prominence invites the false-pattern
  hunting it says to avoid. Chips for triggers and nothing for symptoms
  promoted the speculative field over the diagnostic one. Triggers are still
  recorded and still shown in `AttackDetail`.
- **Impact left the end-attack dialog.** Carrying two questions and six
  controls made it a form in an alert's shell, which is what neither HIG nor
  Material wants in a modal, and it forced a judgement about the whole episode
  into the same tap as closing it down. *Rejected:* two sequential dialogs —
  the second modal is the pattern both guidelines dislike, and arriving
  unbidden in postdrome is the worst moment for it.
- **Impact is offered for 24h after an attack ends, then never again.** The
  prompt is its own card on Today; `AttackDetail` shows the answer read-only
  and shows nothing at all when unanswered. **A late answer is the bad
  outcome, not the missing one**: a day later it's reconstruction, which is the
  recall bias a prospective diary exists to avoid, and a badly remembered "2"
  counts in the disability figures where an absent one doesn't. The window
  closing by itself is also why dismissal needs no persistence — no new
  `localStorage` key, no `Attack` field, no migration. **The cost is accepted,
  not overlooked:** a missed prompt means that attack is unanswered forever and
  a mis-tap can't be corrected.
- **Filter options come only from sets the product defines** — severity bands,
  impact levels, treated/untreated, `PAIN_AREAS`, onset. Never free text: the
  medication filter was offering "Dry", the mis-parsed tail of a retired entry,
  as a drug to filter by. Open text grows forever and arrives mis-dictated.
  Treated/untreated answers the medication question inside a closed set, and is
  the more useful form anyway since ICHD-3's 4–72h duration criterion is
  defined for *untreated* attacks.
- **Filter and sort share one sheet reached by one button.** They were two
  buttons opening the same sheet — two affordances with one outcome, which is a
  false affordance however tidy. They are genuinely different operations and
  with two or three sort options would deserve separate controls; with five and
  no menu primitive here, one sheet is honest. Combining costs one thing and it
  is paid for: a non-default sort shows as a removable chip, so the current
  order is readable without opening anything.
- **Selection is a tint, never the solid accent fill.** Solid accent means
  *action* — `btn-primary`, the FAB. Half the app already worked this way
  (`ChipSelector`, `MedicationInput`, the impact pills) while seven controls
  did not, which is why one End-attack dialog showed a solid time preset above
  tinted impact pills. Neither iOS nor Material uses the primary colour for a
  selected state. Now one rule in `src/utils/chipStyles.ts`.
- **Both states of a toggleable chip carry a `ring`, never a `border`.** A ring
  is a box-shadow and takes no layout space; a border does. Mixing them made
  the unselected pill 2px taller — invisible in a flex row where siblings
  stretch, obvious on a control sitting alone, which is how the "Woke up with
  this migraine" toggle was caught changing height as it toggled.
- **Three constants had each been hand-copied into three files, and two of the
  three had drifted.** The severity ramp used `<= 8` for the middle band in the
  Logs badge and the timeline row against `<= 7` in `sevFill`, so a severity 8
  rendered amber in two places and terracotta everywhere else; the impact
  labels existed in two versions with different wording. They are now
  `src/utils/severity.ts`, `src/utils/impact.ts` and `src/utils/chipStyles.ts`.
  **A shared value in this codebase gets a module, not a copy** — this has now
  happened three times.
- **The Logs sparkline was green regardless of severity.** Its stroke was a
  fixed `#9bb9a1`, within a few points of the app's own low-severity colour, so
  a peak-10 attack drew a terracotta badge beside a green line and the row
  contradicted itself. It takes `sevFill` of the figure it plots. Its y-domain
  is pinned to `[0, 10]` for the same class of reason: unpinned, Recharts fit
  each attack to its own range, so a 3→4 run drew the same slope as 2→9 on a
  page whose purpose is comparing rows.
- **Medication timing lives on the detail sheet, not the card.** "Taken early"
  is the most actionable fact about acute treatment (§5), but it is read rather
  than glanced at, and a duration in a chip is a question nobody asked of a
  scanned row. Both cases are labelled — "after 4h 59m" or **"at onset"** —
  because showing nothing for a dose on the first reading read as missing data
  when it is in fact the most useful answer.
- **Insights opens on 30 days, Logs on 7.** Every figure on Insights is monthly
  — the overuse thresholds, the 15-day episodic/chronic line — so a 7-day
  window showed an empty page to someone with a perfectly ordinary number of
  attacks. "What happened recently" and "what does my month look like" are
  different questions.

## Medication guardrails (2026-08-18)

Built as specced below in "Planned, agreed, not built", which stays as the
record of what was decided before any of it existed. What shipped, and the
three things worth knowing that only came out in the building:

- **`checkDose` answers "where would this dose sit", and nothing else.** It
  returns findings, never permission. Every call site states the number and
  saves anyway: if four tablets were taken, the diary has to be able to say
  four, and a tracker that refuses the truth stops being a record. The wording
  is the user's own figure restated — "you entered a 2-hour gap between doses
  — the next one falls at 23:32" — never an instruction.
- **The last-entry caption computes its gap directly, not through
  `checkDose`.** They look like the same question and aren't: `checkDose` asks
  where a dose being logged *now* sits, so it looks for the most recent dose
  before that moment, which is a different reading from the one the caption is
  about. Written the obvious way first, it silently produced no gap at all.
- **`Date.now()` is read inside `medGuardrails`, not by the components.**
  `unitsInWindow`, `lastDoseAt` and `checkDose` all default their timestamp,
  which keeps the rolling figure honest *and* keeps the impure call out of a
  component's render — at the time, the lint baseline was 9 and a new entry in
  it would have hidden the next real one. (The baseline is now 0; see below.) `TodaySummary` pairs that with `useNowTick`, because a
  rolling 24-hour count goes stale on its own as doses age out of the window,
  exactly like the durations that hook already exists for.
- **The quick-pick sets `amount` and leaves a strength alone.** Tapping "3
  tablets" on a drug whose dose reads "50mg" records `amount: 3` and keeps the
  text, because restating it as "3 tablets" would throw away the one fact the
  field was holding. It only rewrites `dose` when the text is empty or is
  itself a unit count.
- **`VoiceDose` now carries `amount` as a number.** The quantity was always
  parsed out of the transcript and then flattened into `dose`; keeping it means
  "two tablets of Treo" counts as two units against the limits rather than one.
- **`startedOn` shipped with it**, as agreed. The field only — nothing reads it
  yet. The ≥50%-reduction comparison it exists for is a separate piece of work,
  and putting the field in first means the date is being recorded from now
  rather than reconstructed later.

Verified on a throwaway profile per the working-practice rule below (a second
dev server on port 5174 — the `migraine-app-scratch` entry in
`.claude/launch.json` exists for exactly this, `--strictPort` so it can never
silently land on the live origin): the rolling window drops a dose that has
aged past 24h across a local midnight; "50mg" counts as one unit; all three
breach notes fire and none blocks the save; a medication with no limits set
renders as it always did; both editor panels round-trip through
`localStorage`. **Not verified on device** — nothing here touches the native
shell, but the wizard's medication step is one of the screens most often read
mid-attack, so it's worth a look on the next build.

## Cards, icons and the Logs list (2026-08-19)

- **The Logs row is ranked by how long and how bad**, then when, then
  medication, then symptoms, then the quiet line. Duration leads because it is
  diagnostic, not context: ICHD-3 1.1 defines migraine as attacks of 4–72 hours
  untreated.
- **Average severity is time-weighted, and a plain mean was rejected on
  purpose.** Severity is sampled whenever a reminder happens to be answered, so
  a mean would measure the diary as much as the attack — the same episode
  logged eight times while it faded averages lower than one logged twice at its
  worst. Each reading counts for as long as it held until the next, which is
  the rule the snapshot model already states. Peak stays beside it, labelled:
  it is what ICHD's "moderate or severe intensity" speaks to.
- **Two labelled numbers, so no badge.** An unlabelled badge works while there
  is exactly one figure; with two it can't say which is which, and once both
  are labelled they read better as text. Colour still carries magnitude.
- **Location is a side, and a *count* of areas was rejected.** The suggestion
  was "4 areas"; the problem is that a count cannot distinguish one-sided from
  both-sided, which is precisely what ICHD-3 criterion B turns on (≥2 of four
  pain features, one being *unilateral*). "Left side" is half a criterion in
  one word. `attackSide` reads across the whole attack — one that starts left
  and spreads is bilateral — and returns `null` when nothing says, because
  `Nose` is the only sideless zone and an attack recorded solely there has no
  laterality to invent.
- **The side is drawn, not written**, and the glyph is **mirrored like the
  picker**: the front view faces you, so the subject's left is screen-right.
  Flipping it would put the shading opposite the side the same person just
  tapped. The artwork is interim pending Sunny's illustration; swapping it is
  two paths in `SideGlyph`.
- **The reading count came off the card.** The sparkline already shows there
  was more than one reading and roughly how many.
- **Nothing on a card row may be an emoji.** An emoji is full-colour and can't
  inherit `currentColor`, so it makes the least important mark on a row the
  brightest thing on a screen the palette works to keep quiet — the rule the
  attack-mode pill gave up its emoji for. Medication forms, the Profile menu,
  symptoms and reliefs are all drawn marks in `drawnIcons.tsx` now. `medIcon`
  became `medForm` (a plain function returning a key) plus `MedIcon`, so the
  matching stays importable from non-JSX code.
- **Medication chips lost their accent tint.** It was how the two chip sets
  were told apart before either had an icon; the icons do that now, and accent
  means *action or selection* everywhere else.
- **Logs opens on all time, and the period moved into the filter sheet.** It
  had a permanent pill row on the argument that it is adjusted constantly while
  other filters are set once — but defaulting to 7 days meant the page opened
  hiding most of what it exists to show, and a quiet week read as an empty
  diary. Insights keeps its own pills: there the period *is* the question.
- **Both Today tiles label their subject, not their period.** They had been
  built the opposite way round from each other (one "This month / 9 migraine
  days", the other "Medication / 5 days this month"), so neither could be read
  against the other.
- **`MedicationEditor` is two sections and the split is a contract.** Name,
  strength, quantity and unit are required — they are what every other screen
  renders, and a medication that can't say what one dose of it is can't be
  counted against anything. Everything below is optional and each field carries
  its own **More info**, because the fields are transcribed off a leaflet and a
  leaflet doesn't explain itself. `dose` became derived rather than typed, so
  it can't disagree with the structured fields.

## Today's hero, and where an action lives (2026-08-25)

- **The Today hero's actions duplicated the nav's FAB, and the duplicates
  went.** `AttackFreeCard` carried "Log an attack" and `OngoingAttackBanner`
  carried "Add update" — in both cases the FAB's own action, in a second and
  louder place. **Duplicated entry points are not the fault**; HIG and Material
  both expect a persistent action in the chrome alongside contextual in-content
  ones, and the FAB earns its place by being reachable from the other three
  tabs where the hero isn't. The fault was two **solid-accent** targets in one
  viewport on a screen where accent means *press this* and nothing else on
  Today is accent-filled. So the hero keeps only what the FAB can't express —
  `End attack` — and the attack-free hero carries nothing at all.
- **`End attack` stays `btn-secondary`** rather than being promoted into the
  vacated primary slot. Promoting it would rebuild the competition the change
  removes.
- **The first-run empty state keeps its labelled "Start logging" button.** A
  bare plus is a weak first affordance, and someone with no history needs the
  words once.
- **The FAB's `aria-label` was wrong and is now a prop.** It was hardcoded
  "Log a migraine" while opening *Add update* whenever an attack was ongoing —
  a live bug, and one that matters more now the FAB is the only route.
- **Moving `AttackModePill` was considered and rejected.** With the hero's
  accent button gone, the pill is the nearest labelled thing to the FAB, and it
  is categorically different — a mode toggle in the floating layer beside a
  create action, where the chrome is where a toggle would normally live. The
  obvious destination is `TopBar`'s trailing slot. **Wrong for this app**: top
  right is the hardest corner to reach one-handed, and this control is reached
  mid-attack by someone not reading carefully, which is the reason it was moved
  to the bottom in the first place. It also doesn't compete on the axis that
  actually signals importance here — its off state is `bg-raised` /
  `text-secondary`, the quietest interactive treatment in the app. If it ever
  does read wrong, the levers in order are: push its bottom offset up a step
  (checking it against the `calc(10rem + inset)` page reserve, which is tuned
  to its height), default it collapsed on Today only, then `TopBar`.

- **The hero stopped being a card.** It was a rounded `bg-bg-surface` panel
  inset in the page padding, holding a hard-edged image box — two visible
  frames around the one thing on Today that should read as the top of the
  screen rather than an object on it. It now bleeds past the page padding and
  up to the top of the scroll region, and **Today renders no `TopBar` while a
  hero is on screen**: a greeting bar above it would put a strip of chrome
  between the status bar and artwork meant to start at the top. The hero's
  label and headline are the page's heading in that state; the first-run state
  has no hero and keeps the bar.
- **The blend works because the hero has no background of its own.** The
  gradients fade from `bg-bg-base` — the page colour itself — so the artwork
  dissolves into the page instead of into a card tone that then has to meet the
  page at a seam of its own. They fade to `bg-bg-base/0`, never `transparent`:
  interpolating towards `rgba(0,0,0,0)` greys the mid-stops.
- **Three tuning rules, all found by looking at it on a phone-width viewport:**
  the artwork must stop short of the very top (it ran to y=0 and put the clock
  and battery on top of the picture); the **band's height** is what sizes the
  artwork, not its width (square sources, `object-cover`, so the taller
  dimension drives the scale — a hero that looks too zoomed wants a shorter
  `min-h`); and the vertical fades need to be long and carry a mid stop,
  because a short linear fade finishes with a kink the eye reads as an edge of
  its own. The text block is **centred against the artwork**, not top-aligned
  in it — top-aligned it read as text that happens to have a picture behind it.
- **How well it blends still depends on the artwork.** The attack-free image is
  near-black and disappears into the page completely; the ongoing one carries a
  cool navy plate that stays visible as a lighter, bluer field where the
  gradient has faded. That is the picture, not a seam — but it is why a
  replacement image should be dark and warm at its edges.

- **The attack-free hero lost its detail line and gained a greeting.** It read
  "Since Thu 20 Aug, 10:40" directly under "8 minutes" — the timestamp the
  headline is measured *from*, which is the same fact a second way, occupying
  the largest piece of real estate in the app. Nobody glancing at Today wants
  the exact end time; it is still on the attack in `AttackDetail` if it is ever
  wanted. The freed line went to a time-of-day greeting, which is also where
  the "Hello" that `TopBar` used to carry on Today ended up — a page that opens
  on a bare figure reads colder than this app is meant to. **The ongoing hero
  gets no greeting**: "Good morning" above "Ongoing attack" would be the app
  failing to notice. `greeting()` reads the clock inside the util rather than
  in the component, the rule `medGuardrails` already follows, so nothing new
  lands in the `Date.now()`-during-render lint budget.
- **The four nav tab marks became Lucide paths, inlined unchanged** —
  `calendar`, `list`, `line-chart`, `user` — matching Sunny's Figma nav and the
  recorded rule that a generic UI affordance comes from Lucide, whose contract
  is the one every icon here already follows. Today is a **calendar, not a
  house** (the tab is a day, and a house said "start here" about one tab of
  four); Logs a list rather than a clock-with-an-arrow, which read as "undo";
  Insights a trend line rather than bars. **Profile keeps the person and not
  the comp's gear** — that comp is labelled "Settings", which the tab stopped
  being once it took on medications and account.
- **The attack-mode pill's `FlareUpIcon` was replaced by `AttackModeIcon`.**
  The supplied artwork was the right metaphor as the wrong kind of drawing:
  five *filled* concentric scalloped rings in a 39×40 box, ~16KB of path data,
  carrying far more detail than the 20px pill can resolve — on device it read
  as a small flower or a gear. Redrawn to the contract everything else follows:
  five elements, one stroke weight, no interior detail. **Arcs, not rays**, and
  that is the constraint if it is redrawn again — a dot with straight rays is a
  sun, and the sun is the brightness pill at the same screen position in the
  opposite state; a crescent is taken too, since `MoonIcon` means sleep as both
  a relief and a trigger, and all three can be on screen together. This is the
  same failure Health Icons was rejected for and worth noting as a pattern:
  **detail that survives at 40px does not survive at 16–20px.**
- **Then it had to be drawn bigger, twice over.** The first redraw inherited
  the old mark's proportions and sat in the middle 50% of the 24-unit box, so
  at `h-5` it put ~10px of visible ink beside a 16px label. Fixed the way the
  medication forms were fixed in the same situation: the arcs now use ~78% of
  the box, and the pill renders it at 24px rather than 20 — the nav pairs a
  24px icon with a 14px label, and this control is physically larger than a nav
  tab. Measured, not eyeballed: 12.9×10px of ink before, 18.9×18px after.
  **Two separate levers, and reaching for only one of them under-fixes it** —
  how much of the box the drawing uses, and how large the box is rendered.
- **The brightness pill's `🔆` was the last emoji in the app, and it is gone.**
  `BrightnessIcon`, inlined from `icons/brightness 1.svg`, which had been
  sitting unused. The rule it broke is the one the attack-mode pill gave up its
  own emoji for: a full-colour glyph can't inherit `currentColor`, so the
  brightest mark on screen belonged to the control that exists to make the
  screen dimmer.
- **Health Icons for the domain marks: raised again, parked.** Sunny asked for
  health-related icons to come from Health Icons and everything else from
  Lucide; the Lucide half matches what is recorded, the Health Icons half is
  what the 2026-08-19 spike ruled out for these sizes. Recorded as **unsettled
  rather than decided** — the note above was written from the spike, and Sunny
  recalls a different recommendation. If it is picked up, the thing to produce
  first is a side-by-side of a few Health Icons against the drawn marks at
  their real shipping sizes (14–16px for chips, 18px for medication headings),
  because that is the only question in dispute.
- **Triggers got an icon set**, reversing the earlier note that they had none
  and that a half-iconed row reads worse than one with no icons at all. That
  note described what existed rather than deciding anything: symptoms and
  reliefs had marks and triggers didn't, which is exactly the inconsistency the
  drawn-icon set exists to prevent. `TriggerIcon` + `TRIGGER_ICON_RULES` in
  `drawnIcons.tsx`, matched by pattern like the other two families, wired into
  the `LogForm` trigger step, `AttackDetail`'s Edit details picker, and the
  read-only trigger line in `AttackDetail`'s header — which was a comma-joined
  string, the one list in the app that read as raw text.
- **Most of the marks are reused, and that is right rather than merely cheap.**
  Caffeine is the same cup whether it helped or set the attack off; drawing a
  second near-identical one would be a distinction nobody could see at 16px.
  Six are new — stress, alcohol, weather, hormones, menstruation, screen time.
- **Two of the six avoid a collision that only shows up on one screen.**
  `AttackDetail` can display triggers, symptoms and reliefs together, so stress
  is drawn as chevrons pressing inward rather than a lightning bolt (one zigzag
  too close to `AuraIcon`), menstruation as a cycle arrow rather than the
  obvious droplet (already the hydration relief), and hormones as a *smooth*
  wave, because a sharp one at 14px is `ThrobbingIcon`'s ECG line.

## Working practice — push, don't hoard (2026-08-19)

**Commits go to `origin` as a matter of course.** The "commit per task, push
nothing" rule was written for one unattended session, so the work could be
reviewed before it left the machine. It then quietly became the default: by
the time anyone looked, 69 commits — over a month — existed only on this
laptop, with a perfectly good remote sitting unused. A single disk failure
would have taken all of it.

Push after committing, or at the latest at the end of a session. Confirm
first only for the genuinely irreversible: force-pushing, rewriting history,
tags, releases, opening a PR.

## Working practice — the simulator is a signed-in origin too (2026-09-01)

The 2026-08-19 entry below says to check for a session before seeding. It is
about `localhost:5174` because that is where it went wrong then. **The rule is
about origins, not about that port**, and reading it as being about the scratch
server is exactly how it went wrong again.

- **A simulator install carries its own WebView `localStorage`, and a previous
  session's Supabase token survives in it indefinitely.** The iPhone 17 Pro
  simulator was signed in to the real account from some earlier session. A seed
  probe injected into the installed bundle's `index.html` — the technique
  `docs/viewport-architecture.md` recommends, and it is still the right
  technique — overwrote `hd_attacks` and `hd_medications`, and the app pushed
  both.
- **The check that was skipped was the documented one.** The App Group was
  inspected for a widget payload before seeding; `localStorage` was never
  inspected for an `sb-…-auth-token`. Looking at *a* store is not looking at
  *the* store. The one-line safeguard is `select key from ItemTable where key
  like 'sb-%'` against the WebView's `localstorage.sqlite3`, in the same call as
  the write.
- **The damage was asymmetric, and the shape is worth knowing.** Attacks merge
  by id, so the 40 real ones came straight back on the next pull and only the
  fabricated record had to be removed. Medications are **whole-list
  last-write-wins on `updatedAt`**, so a seed list with a fresh timestamp
  replaced the real library outright — including the guardrails transcribed by
  hand off leaflets, which nothing else in the app can reconstruct.
  **Before seeding anything, ask which of the two merge strategies each key you
  are about to write uses.** A union is survivable; a whole-list write is not.
- **The recovery window is the other device's next foreground.** `localStorage`
  stays authoritative for reads, so an untouched phone still holds the real list
  — until it foregrounds, pulls the newer row, and overwrites it. The fix is an
  export taken in airplane mode, and it expires on its own.
- **Prefer a simulator you erased.** `xcrun simctl erase` before a seeding
  session costs seconds and removes the whole class of problem; a fresh install
  onto a device that already has the app does not clear its WebView store.

## Working practice — the scratch origin is not a safe sandbox (2026-08-19)

Recorded at length because it went wrong twice in one day, and the second
failure was a wrong *conclusion*, not a wrong action.

- **A second dev server on another port is a different origin, but that does
  not make it isolated.** The app is sync-aware: if that origin holds a
  Supabase session it pulls the real account down and pushes local writes back.
  Seeding test attacks there put three fabricated records into a real medical
  diary, which then synced to the live app. **Check `signedIn` *before*
  seeding, not after** — one line, and it is the whole safeguard.
- **One clean read is not proof.** After cleaning up, a check of the live
  origin showed the fakes absent and that was reported as "your account is
  clean". It wasn't: the read landed in the window between a pull and the push
  arriving, and the records reappeared later. A sync round-trip has to be
  observed settling, and the authoritative store — not a local cache — is what
  answers the question.
- **Tab ids are recycled across origins in the Browser pane.** The id `seed`
  was port 5174 early in a session and port 5173 later. Anything destructive
  must confirm `location.origin` in the *same* call, never trust the id.
- **`autoPort` on the live dev server was a latent version of the same bug.**
  A busy 5173 meant Vite silently took the next port; a different port is a
  different `localStorage`, so the app came up empty and signed out, looking
  exactly like data loss. Both configs are now `--strictPort`: failing to start
  is visible, silently moving is not.
- **Supabase sessions lapse in this pane.** Every page in it reports
  `visibilityState: "hidden"`, which is the state browsers throttle timers in,
  so the token refresh often doesn't fire and the hour-long session expires.
  That explains repeated sign-ins; it does **not** explain missing data, since
  `localStorage` is the source of truth and survives sign-out.

## The Browser pane, when it stops responding (2026-08-19)

Two failures that look like app bugs and are not. Both were diagnosed by
reading the page rather than looking at it, which is the same rule the iOS
layout work already records.

- **A 0×0 viewport.** The pane can hand a tab no dimensions at all, so the page
  keeps painting its last frame and has nowhere to route taps. The tell is a
  screen showing something that shouldn't be there — old data, the previous
  URL's page — while `innerWidth`/`innerHeight` read 0. Forcing a resize fixes
  it.
- **`visibilityState: "hidden"` while plainly on screen.** Un-maximised, the
  pane can report the page hidden; a hidden page doesn't repaint or take input.
  Maximising is what marks it visible again.
- Neither is fixable in app code, and both were confirmed by checking that
  layout was correct — pointer events, the app-height variables, no overlay —
  while input still didn't arrive.

## Chips, settled (2026-08-19)

- **Filter pills keep their drawn size and gain a 44px target.** 32×32 clears
  WCAG 2.2's 24px floor but not Apple's 44pt. `.tap-44` expands the target
  invisibly, and the row gap went `gap-2` → `gap-y-4` because the expansion
  adds 6px above and below each pill: at an 8px gap the rows' targets would
  overlap and trade one mis-tap for another. Measured after the change — 23
  pills, still drawn at 32, zero overlapping targets.
- **`ChipSelector` now uses the shared `chipClass`, like everything else.** It
  had been the one component with its own unselected style (`text-primary`
  and a background hover, against the shared `text-secondary` and colour
  hover). The defence offered for keeping it — that these are options you read
  to choose from, where a filter pill is something you glance past — **does
  not survive scrutiny, and Sunny pushed back on it**: the filter sheet's
  pills are also options you open a screen specifically to read and pick from.
  It was drift being rationalised after the fact. Recorded because the
  rationalisation was more plausible than the truth, which is exactly when
  this sort of thing survives a review.

## The notification chain, verified on device (2026-08-19)

The dose-retimed reminder was tested end to end on a real phone, which is the
only place any of this can be trusted, and everything held: permission
granted, the reminder scheduled, brought forward by the dose to `dose + 2h`,
delivered to a paired Apple Watch with vibration, answered as "No change" with
the app closed, queued into `UserDefaults`, drained on next open, and the
reading landed **stamped at the tap time** rather than the drain time. That
last part is the whole reason the Swift handler and the pending queue exist.

Run twice. The second run removed the watch, and the **phone itself vibrated
and lit its screen**, which proves phone-side delivery independently of wrist
routing; "No change" was tapped straight from the lock screen and the reading
was on the timeline a minute later. Both halves of the delivery path are
therefore verified, not inferred.

Three things the test taught that reasoning had not:

- **The readout that made it diagnosable was worth more than the fix.** Three
  notification failures in this project have looked identical from outside —
  nothing arrives — whether the cause was a missing sound file, a stale
  bundle, a permission never granted, or a schedule never made. Profile → Data
  now reads the permission and the pending queue back from the OS, and the
  first real test resolved in thirty seconds what had previously taken a
  two-hour wait per attempt.
- **A silent phone with a buzzing watch is iOS working correctly.** With a
  paired watch on the wrist and the phone locked, iOS routes the alert to the
  watch only. It also proves the bundled sound resolves, since an unresolvable
  sound name kills the wrist tap too.
- **A diagnostic that lies is worse than none.** The readout showed a
  follow-up scheduled in the past, which looked like a broken chain. It wasn't:
  `reschedule` copies the delivered notification's content, which carries
  `userInfo["cap_schedule"]`, and that — not the trigger — is what
  `getPending()` reports. The trigger was always right.

  The fix took two goes, and the second one is the lesson. Updating the
  plugin's `cap_schedule` worked, but it depended on casting the whole
  `userInfo` in one step, which can fail silently and would leave the stale
  date in place looking like an answer. The handler now also writes its own
  `nextAt` into `cap_extra` — a key we own and always set — and the readout
  prefers it. **Verified on device**: after a fresh reschedule the entry reads
  two hours ahead rather than the time it just fired.

  **A stale entry immediately after a rebuild is expected, not a symptom.**
  iOS keeps already-queued notifications across an app update, so an entry
  scheduled by the previous binary carries its old metadata until it fires or
  is replaced. Only the next reschedule can show the fix — which cost a round
  of "I rebuilt and it still shows the old time".

## Accessibility audit (2026-08-19)

Measured in the live DOM rather than read off the source — the same rule the
iOS layout work follows, and it is what turned up the ones that looked fine in
the code.

- **A closed overlay must leave the focus order, not just stop taking taps.**
  `aria-hidden` + `pointer-events-none` left every button inside tabbable, so
  a keyboard user tabbing through Today walked into a closed dialog — and
  `aria-hidden` with focusable descendants is itself the failure. `inert`
  fixes both; the delayed `visibility` flip is the fallback for iOS 15, since
  `inert` only landed in Safari 15.5, and the delay is the transition's own
  length so closing still animates.
- **A placeholder is not an accessible name.** It disappears the moment
  someone types. Eleven controls announced as "edit text, blank"; seven of
  them were self-inflicted, when the `MedicationEditor` rewrite replaced
  `<label>`s with styled `<span>`s. The lesson worth keeping: a label that
  *looks* right is not a label — `Field` now generates the id and injects it,
  so the association can't be dropped by restyling.
- **A wrapper element will happily swallow an injected id.** `NumberField`
  needs its `<div>` for the suffix, so the id landed there and the input
  stayed nameless. Anything taking an id from a parent has to forward it to
  the control.
- **`.tap-44` expands a target invisibly**, for the small icon buttons and
  inline text links that fell under WCAG 2.2's 24px floor or Apple's 44pt ask.
  **Deliberately not applied to the filter pills**: on a wrapped row with an
  8px gap it would make adjacent rows' targets overlap, which trades one
  mis-tap for another. Those need a real size or gap change — see the open
  item.
- **Heading levels are structure, not size.** Insights jumped h1 → h3;
  `InsightSection` is an h2 now and looks identical, because the size was
  always the class.
- **Check contrast against the tightest surface.** 14px secondary text
  measured 4.38:1 on `bg-elevated`, under the AA 4.5 the palette is tuned to —
  the same trap the severity colours fell into against `bg-raised`.
  `#3b3733` → `#383430` reads 4.58 and stays lighter than `bg-raised`.
- **Fixed ids inside a repeated component are a latent bug.** `SideGlyph` set
  two literal clipPath ids, so a ten-row list emitted ten copies of each; it
  only rendered correctly because every copy defined the same geometry.
  `useId` per instance.
- **A live card must not state a past figure in the present tense.** The Today
  card read "Pain severity: 9" off `attackMaxSeverity` — the worst it had
  *been* — so an attack that had eased to 3 still announced a 9. It reads
  "Severity now 4 · peak 9" now, and collapses to one number when they agree.
  Deliberately not the Logs row's time-weighted average: that summarises a
  finished episode, and mid-attack it is a partial figure that keeps moving.
- **A rewrite can quietly revert an agreed decision.** "Max in one go" had come
  back as "Maximum in one go" when the editor was restructured. Worth a
  re-read of recent decisions after any wholesale rewrite of a file.

## The palette measured against WCAG, and what it cost (2026-08-25)

A full contrast audit of all three palettes, measured on the pairs that
**actually render** rather than on the token table — a token pair nothing puts
together proves nothing. Every number, and the exemptions, are in
[`palette.md`](palette.md). What it changed:

- **Attack mode's `--color-text-secondary` was below AA on `bg-elevated`**
  (4.14:1) — which is where `InsightSection` puts a chart's own labels, so the
  frequency counts and migraine-days month labels rendered under AA whenever
  attack mode was on. Lifted to `#9a9689` (4.82). **The dark palette's own fix
  for the identical bug moved `bg-elevated` instead, and that route is closed
  here**: attack's elevated sits 1.11 from `bg-raised` and darkening it far
  enough collapses the stack before clearing 4.5. Dark had room because its
  elevated goes *lighter* than raised.
- **Non-text contrast (1.4.11) failed everywhere and structurally** — every
  author-drawn edge measured 1.15–1.8:1 against the required 3:1, in all three
  modes, by near-identical margins, because they came from one decision:
  outlines drawn one step off their own surface. Fixed with a **second token**,
  `--color-border-control`, not a brighter `--color-bg-border`: that token has
  73 call sites and only ~17 are controls, so raising it globally would have
  turned 47 decorative dividers into a visible grid — which *is* the §8.1
  regression the palette exists to avoid. Confined to controls it costs a 1px
  hairline on things meant to be pressed.
- **The tension between 1.4.11 and §8.1 was largely illusory.** 3:1 is not a
  harsh boundary and a hairline adds negligible luminance whatever its
  contrast; §8.1's concern is large bright fields and saturated hues. The trap
  was one token doing two jobs.
- **Selected chip state now carries `ChipCheck`, not just colour.** The
  selected-vs-unselected delta was 1.38 on the fill and 1.26 on the label. The
  glyph reads 4.68:1 with **no palette change**, and it satisfies §8.2's
  stricter "never by colour alone" — which matters here specifically because
  FL-41 lenses shift exactly the sage-vs-grey distinction the chips relied on.
  **Its slot is always rendered at `opacity-0`**, because a check that appears
  on tap makes the chip wider than its unselected self and a wrapped row
  reflows on every toggle. Verified: toggling one chip in an eight-chip row
  moved nothing.
- **Two pre-existing defects surfaced only by looking at the screen**, which is
  the argument for verifying with neighbours in frame rather than trusting the
  numbers. The app has two switches and they had drifted: `ProfileView`'s used
  a light thumb measuring **1.70:1 against its own accent track when on** — the
  switch's state indicator was the least visible thing on it, in the state that
  matters. And `NotificationSettings` was hand-rolling its unselected interval
  state instead of using `CHIP_OFF`.
- **Four things are left failing, with their exemptions written down** rather
  than quietly: disabled diagram regions (1.4.11 exempts inactive components),
  the 15-day threshold line (the count is printed as text beside it, and it is
  already `aria-hidden`), decorative hairlines, and the selected chip's own
  ring. 1.4.4 also still knowingly fails at the 150% ceiling.

**A methodology note worth keeping.** Two rounds were wasted on a measurement
artefact: mutating `data-theme` and reading `color` in the *same* synchronous
script returns a stale colour while custom-property lookups resolve fresh, so
the fix looked inert on a server that was serving it correctly. Split the
mutation and the read across separate calls. The compiled CSS in `dist/` is the
deterministic check when a browser reading disagrees with itself.

## The design system, mirrored into Figma (2026-08-25)

**Lidd Design System** — <https://www.figma.com/design/eIOtxkHeEPguTLY2gWdhxF>.
Variable collections only, no components: `Primitives` (38, hidden behind empty
scopes), `Color` (18 semantic × Dark/Light/Attack), `Radius`, `Typography`, plus
eight Lexend text styles and foundations pages.

- **All three modes are real Figma modes**, so one set of bound variables
  resolves three ways — the Colour page proves it with three columns pinned via
  `setExplicitVariableModeForCollection`.
- **It is a hand-maintained mirror, not a source.** `index.css` stays
  authoritative for Dark and Attack, `palette.md` for Light. Nothing syncs; a
  value changed in one place has to be changed in the other, exactly like the
  hand-mirrored SVG and Recharts constants.
- **Primitives deliberately carry no code syntax** — no CSS variable
  corresponds to `sand/450`, and inventing one would misrepresent the codebase.
  **No effect styles either**, since the app uses no drop shadows.
- Gotcha for anyone building components there: `figma.createAutoLayout()`
  defaults to a **white fill**. 69 rows across three pages had it before it was
  caught on a screenshot.


## Head diagram (2026-08-18)

- **Both views share one viewBox, aligned on the crown.** Three attempts. Cropped
  independently (`112 235 336 525` / `165 200 350 540`) they rendered at
  different scales *and* centres — the back head measured 211.7px wide against
  the front's 219.8px, 1.9px off-centre, so switching Front/Back resized and
  shifted it. Matching the box sizes and centring each **silhouette** fixed the
  scale but not the movement: the front carries a long neck and the back a wide
  nape, so centring the whole outline puts the skull elsewhere. Centring the
  **skull's** own bounding box fails one level down — the front's face path runs
  to the chin (445.8 tall), the back's stops above the nape (373.1). The crown
  is the only landmark meaning the same thing in both, and the skulls are the
  same width (321.1) in the artwork. Measured after: 0.02px apart on crown
  height, width and centre. **Re-measure both if the art is re-exported.**
- **Paint order is disabled → dividers → selected fills, and all three
  positions matter.** Dividers above the disabled fill or the jaw's boundaries
  vanish under it; below the selected fills or the dashes sit on top of a
  selected zone and make an opaque fill read as a translucent overlay on a
  grid. Selected fills are additionally stroked in their own colour: adjacent
  zone paths don't meet exactly in the exported artwork, and once the dividers
  moved underneath, that sub-pixel gap showed as a ragged dotted seam.
- **The focused zone's outline is a darker shade of its own severity**
  (`sevStroke`), never the accent. A green ring on an amber fill made the
  focused zone carry two unrelated colour signals and the ring won.
- **The mouth is no longer drawn.** The only facial feature in what is
  otherwise a set of selectable regions, so it read as decoration on a control
  — and it sat inside the disabled jaw, drawing the eye to the one part of the
  head that can't be tapped. Path data kept in `details`.
- **Open: the disabled regions are now darker than the head, which is against
  convention.** They were the *lightest* thing in the diagram at `#a39d92`, so
  the two areas you cannot touch drew the eye first. Dark reads as inert but
  inverts the usual "disabled is greyed out". Parked pending a possible redraw
  of the head.

## The head, redrawn (2026-09-02)

Sunny redrew the head and supplied `New head.svg` — four artboards: front,
back, and the laterality glyph in all three states. It replaced
`Face front - 1.svg`, `Head back - 1.svg` and `Face.svg` in one pass.

- **The zone set changed, and it was the only part worth stopping to ask
  about.** `snapshot.areas` stores the zone strings literally, so a partition
  that doesn't line up with `PAIN_AREAS` is a rename, and a rename orphans
  readings — see the 2026-07-01 entry, which cost two months and a missing
  glyph to notice. Three of the new regions cross the midline where the list
  has a left and a right, and the neck — inert before — is drawn as two
  fillable zones. Those were put to Sunny rather than guessed.
- **What she decided:** the chin splits into `Jaw left`/`Jaw right`; the low
  occipital band splits into `Nape left`/`Nape right`; the vertex does *not*
  split and becomes a sideless `Top of head`; `Neck left`/`Neck right` are
  added, on the back view only. So: 20 zones, three of them new, and **no name
  retired — nothing in the diary was orphaned.**
- **Splitting a path beat renaming a zone, and that is the transferable part.**
  The two midline regions are cut in `headDiagram.ts` at the drawn midline,
  subdividing the crossing beziers exactly rather than re-tracing them, so the
  halves are the artwork. The alternative — renaming `Jaw left`/`Jaw right` to
  a sideless `Chin` to match what was drawn — would have been a smaller diff
  and a much larger cost. **Reach for the split first.**
- **`Nose` is now a large region.** It keeps the name and the continuity of its
  readings, but the shape it names is the whole central mid-face, not a nose.
  Flagged to Sunny rather than renamed, for the reason above.
- **The dividers are the zone outlines.** This artwork has no separate set of
  section lines, so `dividers` is `zones.map((z) => z.path)` — 20 paths that
  cannot drift out of step with the shapes they border, where a hand-derived
  set would. One consequence, found on screen: every dash a selected zone must
  cover now sits exactly on its own edge, so the fill's own stroke went from 1
  to 3. At 1 the dotted boundary showed straight through the fill.
- **Facial features are drawn now, reversing the mouth decision above.** That
  decision described a mouth: the only feature in a set of selectable regions,
  sitting inside the one region you can't tap. These are different — the eyelid
  says which oval is the `Eye`, and the nostrils name the region they sit in,
  which is otherwise a large blank stretch of face. `details` had been carried
  unrendered since; it is rendered in both diagrams now.
- **The front neck's disabled region is cut along the jaw's own curve**, not
  straight across the top of the neck path. The disabled fill is painted before
  the zone fills, so the obvious closed trapezoid covered the bottom 50 units
  of the jaw — which then read as non-selectable until you tapped it.
- **The back view lost its zone labels** (`showLabels: false`). It had them at
  6 zones; at 10 it is as dense as the front, which has never had them, and the
  rule the flag encodes is "off when too many zones".
- **The artwork is drawn far more consistently than the last.** Both skulls
  measure 291.30 wide to two decimal places and the two silhouettes run within
  0.4 of each other below the crown, so the crown-alignment rule above cost
  nothing to satisfy this time. Its width is set by the **ears** — they reach
  161.9 from the skull's centre — not by the skull. **The box was re-measured
  on 2026-09-03**, when Sunny shortened the neck: `332 × 544` → `332 × 513`,
  and nothing else moved, which is the rule working — the skulls and the ears
  were untouched, so only the depth below the crown changed. The aspect landed
  at 0.647, within a thousandth of the original artwork's, so the diagram sits
  at about the height it did before the redraw.
- **The glyph and the diagram are now literally the same head.** `SideGlyph`'s
  two halves are lifted out of the third artboard's shaded states, and measure
  the same 291.3 × 436.8 skull the picker draws. They were only approximately
  the same object before.
- **The disabled fill was left alone in this pass and immediately turned out
  to be the problem** — see the entry below, the next day.

## Disabled regions, told apart by texture (2026-09-03)

Sunny, on the redrawn head: it isn't apparent which areas are disabled — the
ears, the neck on the front, the ears and jawline on the back. The 2026-08-18
entry had parked exactly this ("dark reads as inert but inverts the usual
'disabled is greyed out'... pending a possible redraw of the head"). The
redraw happened, the fill was left alone, and it was wrong within a day.

- **Tone cannot carry this, and that is the finding worth keeping.** The
  palette's dark end is compressed: `HEAD_FILL` `#2b2823` against the page
  `#1b1a18` is 1.18:1 before anything is added. Four fills were mocked and
  measured — the shipped `#26241f`, the page tone, a lifted body fill, and a
  lighter grey. Darker was invisible; lighter is the `#a39d92` mistake the
  first entry already recorded. There is no value left in the range.
- **So the signal is texture — a 45° hatch.** Categorical rather than tonal,
  which is what a compressed range needs, and it adds no brightness, so it
  doesn't break the rule that the parts you *cannot* touch must not draw the
  eye first. It also sits next to the vocabulary already here: the dividers
  are dotted, so a hatched region is a variation on a mark the diagram uses
  rather than a foreign one.
- **Two supporting changes, neither sufficient alone.** The fill drops to
  `#1b1a18`, a step below every surface the diagram sits on, so the region
  reads as a recess; and the inert outline is dimmed and thinned, because at
  full `LINE_COLOR` the ears and the neck still read as the same drawn object
  as the head. Mocked side by side, fill-only was clearly weaker than
  fill-plus-hatch — the back's jawline in particular was easy to miss.
- **Verified in both themes.** In attack mode the fill is *lighter* than that
  theme's page (`#14140f`) rather than darker, and still reads correctly,
  because the hatch is what carries it — which is the argument for texture
  restated: it survives a palette change that a tone would not.
- **Then the opposite note, the same day:** with the disabled regions finally
  reading, the outline, nose and eyes were contrasting too strongly (Sunny).
  Both notes are the same problem seen from either end — the diagram had one
  weight for nearly every mark, so nothing was ranked. It has an explicit
  order now: features quietest, then inert edges, then the silhouette, then
  the zone boundaries, then the reading. **`DIVIDER_COLOR` was held back from
  the reduction on purpose** — at 3.15:1 against the head it is sitting on the
  WCAG 1.4.11 floor for the visual information that identifies a control, and
  the zone boundaries are exactly that. The silhouette could drop without
  losing anything because every edge zone's outer boundary is drawn as a
  divider along the same line.
- **The structural half is the better half.** `disabled: string[]` is gone.
  The ground is now painted with the disabled treatment and the zones are
  painted back over it, so *"not selectable" is whatever no zone covers*. The
  explicit list had already failed twice in one day: the back's jawline was
  never added to it, and the front's neck needed a path computed along the
  jaw's curve so its fill wouldn't cover the chin. Both problems disappear —
  neither region has a path any more. **A list that has to be kept in step
  with artwork will fall out of step with it.**

## The head moved when you flipped the view (2026-09-03)

Sunny: the head seems to move on the horizontal axis when flipping between
front and back. It did — 9.6px — and **nothing was wrong with the artwork or
the viewBoxes**, which is the part worth keeping.

- **It was the side labels.** The row is `label · svg · label`, centred; the
  labels are `RIGHT`/`LEFT` on the front and `LEFT`/`RIGHT` on the back, and
  "RIGHT" is 9.63px wider than "LEFT". A centred row centres its children as a
  *group*, so the wider word pushed the head away from it — and since the words
  swap between views, the push reversed. The measured shift was 9.63px, exactly
  the difference in label width.
- **The first fix passed and was still wrong.** `flex-1` on both labels gave a
  0px shift at the default text size. At 150% it was back at 14.45px: `flex-1`
  floors each item at its own min-content, so once the row is tight enough that
  the labels stop sharing slack, the wider word takes more room again. **A
  layout fix verified at one text scale is verified at no text scales** — this
  app has five.
- **`SideLabel` reserves both words and shows one.** Each side renders the two
  labels into a single grid cell, which sizes to the wider, with the visible
  one on top aligned toward the head. The sides are then identical by
  construction at every scale, with nothing measured or hardcoded — and
  deliberately no "which word is longer" comparison, which would be a guess
  about the font rather than a fact about it.
- **Measured with `getScreenCTM`, not by eye.** Each view's own skull edges
  (18.42/309.72 front, 409.69/700.98 back, in user units) mapped to screen px
  and compared across the flip, at 87.5% / 100% / 150%: 0.01px at all three.
  Screenshots would not have separated a real 9.6px shift from the two heads
  simply being different shapes, which is why the first instinct — re-check
  the crown alignment — would have wasted the afternoon on geometry that was
  already correct to a hundredth of a unit.
- **The heatmap had the same bug in a form nobody had reported**, because
  there the two views are stacked and on screen together: it read as one head
  sitting off-centre from the other rather than as a jump. Both call sites go
  through `SideLabel` now.

## Code health (2026-08-18)

- **The lint baseline of 9 is gone; `npm run lint` reports zero.** A standing
  count is worse than it looks: a real new error arrives as "10 instead of 9"
  and reads as the usual noise, so the only way to notice one was to `git
  stash` and compare — which nobody does on the run where it would matter. The
  nine were all the deliberate patterns this file already defends (sync on
  mount and on every foreground; a period filter that is relative to now by
  definition), so they became **per-site `eslint-disable-next-line` carrying
  the reason**, not a rule switched off in the config. The rule still fires
  everywhere else, and the next instance of either pattern has to write down
  why rather than disappearing into a total.
- **A disable directive has to be the line immediately above the code.** Cost
  a round to find: with the reason continued across several `//` lines after
  the `--`, "next line" is the next *comment*, so all eight directives landed
  on nothing while looking correct. Explanation above, directive last.
- ~~Still open: the bundle is ~920KB~~ — **considered and declined
  (2026-08-19).** 921KB raw is 264KB gzipped, it is fetched once and then
  served from the service-worker cache or the native bundle, and the cost of
  splitting lands on two of the four tabs — including a list scrolled
  mid-attack. Vite's 500KB warning is a default threshold, not a verdict.
  Revisit only if first web load becomes something anyone measures.

## Working practice (2026-08-18)

*Superseded in part by "the scratch origin is not a safe sandbox" (2026-08-19)
above — the throwaway profile prescribed here is only safe when it is signed
out, which is not automatic.*

- **Never drive the live app by selector.** Verifying UI changes by calling
  `element.click()` on selectors, in a DOM being hot-reloaded underneath,
  deleted one of the user's real attacks: a selector matched something other
  than intended and the click went through the delete confirm. Recovery exists
  only because `useAttacks.sync()` merges local-first, so the phone still held
  it and re-pushed it. **Interactive verification belongs on a throwaway
  profile** — a second dev server on another port is a different origin and
  therefore a separate `localStorage`. Where possible, read state instead of
  clicking: geometry, computed styles and colours were all measurable without
  touching anything.

## Config tried and reverted

Both were plausible, neither had a measurable effect; they're recorded so they aren't tried again as fixes for the same symptoms.

- **`ios.scrollEnabled: false`** — did not stop the keyboard shifting the shell. The offset is a *visual viewport* offset, not a scroll of the WebView's `UIScrollView`.
- **`ios.backgroundColor`** — did not remove the brief pure-black frame between the launch screen and the app's first paint. That flash is still there and still unexplained.

## Tooling

- **`npm run build` never type-checked, and this file used to say it did.** It
  is a bare `vite build`, and Vite strips types without checking them, so a
  type error can sit in the tree indefinitely while every build passes — which
  is exactly what happened to `voiceParse`'s `m.indices` (fixed by adding
  `ES2022.RegExp` to `lib`, the narrow entry rather than a target bump, since
  the runtime guard is the existing `?.` and the deployment target is iOS 15).
  **`npm run typecheck` is the gate**; it should report zero.
- **`npm run ios` is `vite build && cap copy ios`.** Xcode compiles
  `ios/App/App/public/`, which only `cap copy` refreshes, so Run rebuilds the
  last-copied bundle with no error anywhere — the phone sat three rounds of
  changes behind before this was noticed. Reach for it before every device run.
- **Node 22 for the Capacitor CLI** (installed via nvm; the repo default stays on 20).
- **`pod install` needs a UTF-8 locale**, or it dies inside Ruby's Unicode normalisation.
- **Add Swift files to the target with the `xcodeproj` gem** (ships with CocoaPods), not by hand-editing `project.pbxproj`.
- **Rasterise SVG with `librsvg`** (`brew install librsvg`). `qlmanage` produces a small off-centre thumbnail on a white field.
- **Xcode now rebuilds and copies the web bundle itself** (2026-08-18), as a
  run-script phase on the `App` target ahead of Copy Bundle Resources. It ends
  a failure that had recurred all session and across sessions: Xcode compiles
  `ios/App/App/public/`, only `cap copy` refreshes it, and Run does not call
  `cap copy` — so Run rebuilt the last copied bundle, succeeded, and put stale
  UI on the phone with no error anywhere to suggest otherwise.

  **The point is that it is structural rather than remembered.** `npm run ios`
  already existed and already worked; it kept not being run, because Run in
  Xcode bypasses it and nothing about a stale build looks wrong. A rule that
  has to be followed on exactly the run where you're distracted by the bug
  you're chasing is not a fix.

  Verified the only way worth verifying — by reading the product, not by
  trusting the build: edited a source string, ran `xcodebuild` alone with no
  `npm run build` and no `cap copy`, and found the new string inside
  `App.app/public/assets/` under a fresh hash. Note the first attempt proved
  nothing, because the marker was a trailing space inside JSX text and JSX
  trims it — the bundle was byte-identical and the hash never moved. If a
  build-freshness test shows no change, check the change survives the build
  before concluding anything about the copy.

- ~~**Xcode does not reliably re-copy `public/` on an incremental build**~~ —
  superseded by the phase above; kept because the diagnostic is still the
  right one whenever a device seems to be behind. A web fix could appear not
  to work when it simply wasn't on the phone. This cost three rounds of device testing in one session, twice producing "the fix didn't work" reports against code that predated the fix. **⇧⌘K (Clean Build Folder) before running a device test**, and settle it by reading the installed bundle rather than re-reasoning about the code:

  ```bash
  grep -rl "some string from the new build" ~/Library/Developer/Xcode/DerivedData/App-*/Build/Products/Debug-iphoneos/App.app/public/assets/
  ```

  A UI string from the change is the most reliable marker, since identifiers are minified. `stat -f "%Sm"` on the `.app` gives the build time.
- **Measure, don't reason from screenshots.** Every iOS layout bug this file records was diagnosed by reading real numbers off the live DOM; several wrong fixes shipped first when that step was skipped. Safari Web Inspector against the device is the best tool; the `localStorage` + `sqlite3` probe described above works when it isn't to hand.

## Planned, agreed, not built

Ordered as agreed on 2026-08-18. The first two of the four are done; these are the rest, with the constraints already worked out so the next session doesn't re-derive them.

**Built 2026-08-18: medication guardrails and `startedOn`.** Both entries below are kept as written, because they are the record of what was decided before the code existed and every constraint in them is still binding on anything that touches this. What actually shipped, and the three things that only came out in the building, are in "Medication guardrails" above. **The remaining item in this section is the check-in notification**, which is unbuilt and deliberately so: it touches the Swift handler and the pending-action queue, and notification behaviour has failed silently on device twice — it can't be confirmed anywhere but real hardware.

- **Medication guardrails.** *Design settled 2026-08-18; **built** the same day — see "Medication guardrails" above.* Optional fields captured once in `MedicationEditor`: minimum hours between doses, max doses per day, max days per month. The wizard's existing "Took Sumatriptan 1 tablet at 20:36" note becomes "· next dose from 00:36", and a dose taken early gets a **warning, never a block**. The max-days field is the ICHD number — suggest 10 for a triptan and 15 for a simple analgesic when the user picks a type, never assume it.

  Settled in design: limits count **units** (tablets/sprays), not milligrams —
  "max dose per intake" *is* a quantity, and counting doses can't express it.
  "Per day" is a **rolling 24 hours**, how a leaflet states it, which catches
  the late-night-plus-early-morning run a calendar day silently allows.
  `Snapshot.medication` gains an optional `amount` **alongside** the existing
  free-text `dose`, never replacing it, so every historical dose still renders
  and nothing is back-filled — you can't know now whether an old "1 tablet"
  was one unit or two. Parsing a legacy `dose` must stay narrow: `"50mg"` must
  never come back as 50 units, so only a small integer followed by a real unit
  word counts and everything else falls back to 1, which under-reports and can
  therefore only warn late, never invent an overdose.

  Two things ride along. `Medication` gains a `class`, because
  `MOH_DAYS_TRIPTAN` (10) and `MOH_DAYS_SIMPLE` (15) both exist but nothing
  knew a drug's class, so **10 was being applied to everything** and simple
  analgesics were flagged five days early. And a `maxDaysPerMonth` off the
  label beats the class-derived number — Treo prints "højst 10 dage om
  måneden" on the box. Neither needs a Supabase migration: `medications` and
  `snapshots` are both `jsonb` passed through wholesale, unlike `impact`.

 **The rule this must obey:** the app repeats back what the user entered from the label. It never infers a limit, never blocks a dose, and never phrases a warning as an instruction — "you entered a 4-hour minimum; the last dose was 2 hours ago", not "do not take this yet". An app that looks like it is dosing someone is a different and much heavier thing than an app that counts.
- **`startedOn` for preventives**, in the same pass. ***Built*** — the field and its editor row; nothing reads it yet. It's what makes the ≥50%-reduction metric possible: monthly migraine days before the start date against after. Full adherence tracking is *not* required for that — adherence is what distinguishes "the drug didn't work" from "I didn't take it", which is a later question.
- ~~**The 2-hour check-in notification.**~~ — **built 2026-08-19, and not as
  designed.** The spec added a *second* notification at dose + 2h, which
  brought two problems with it: it had to be suppressed whenever it fell
  within ~30 minutes of an attack reminder, and `notifId()` is
  `attackId % 2_000_000_000`, so a second notification per attack needed the
  id space split in two.

  Sunny's question is what unpicked it — *isn't 2h also the reminder
  interval?* It is. The adaptive schedule is +2h from every reading after the
  first, so a dose check-in at +2h would have collided nearly every time and
  the suppression rule would have been the common case, not the edge one.

  So the check-in **re-times the reminder that already exists** rather than
  adding one: `medCheckInDelay` brings the next reminder forward to dose + 2h
  when that is sooner than what is already due. Same reading, one
  notification, and both original blockers disappear — nothing to suppress and
  no second id namespace. It is also a smaller change than the one specced.

  It only ever moves a reminder *earlier*, and a dose logged after its
  two-hour mark has passed gets a **10-minute catch-up** rather than nothing —
  but only while a reading would still land inside the 1–4h window
  `medicationResponse` measures in. **The device test found this.** A dose
  entered 2h07m late fell seven minutes the wrong side of the original rule,
  so it got no check-in, and the next reminder was a full 2h away — dose +
  4h07m, outside the window — meaning that dose could never be scored for
  whether it worked, which is the one thing the check-in exists to capture.
  Logging a dose a couple of hours after taking it is an ordinary thing to do,
  not an edge case.

  **Worth separating the three two-hours in this app**, because they are
  unrelated and share a number: the trial endpoint above; Sumatriptan's
  minimum gap between doses, off its leaflet; and the adaptive reminder
  cadence.

  Verified against the real module with fixed fixtures — no dose leaves the
  delay alone, a dose now against a 1h base keeps 1h, a dose 90 minutes ago
  brings a 2h reminder to 30 minutes, a dose three hours ago changes nothing,
  and the most recent dose wins. **Not verified on device**, which is the part
  that still needs doing before it can be trusted.

## Separate conversations, not scheduled

- **SNOOP red flags.** The dossier asks for a "see a clinician" nudge on thunderclap onset, new headache after 50, neurological deficit, fever, marked pattern change — and says it must never reassure. It's a safety feature and the wording carries real weight, so it needs its own discussion rather than being folded into a UI pass. **That discussion happened on 2026-08-19 and parked it to P4** — four of the five flags need fields Sunny says don't apply to them, so see the backlog entry.
- **Phase tracking** — premonitory, aura, postdrome. The app models only the pain phase. The dossier argues premonitory/postdrome capture is where a prospective diary beats recall, which makes this the largest single scope item on the list: it changes the data model, not just the flow.
- **Periodic MIDAS / HIT-6 check-ins.** `Attack.impact` is a pragmatic per-attack proxy; the dossier wants both diary counts *and* the validated questionnaires, because the 2026 REFORM study found they disagree on treatment response.

## Icon sourcing — Health Icons and Lucide, tested (2026-08-19)

Asked whether to adopt a library rather than keep drawing marks by hand.
Spiked both against the real constraint, which is **size**: domain marks in
this app render at 14–16px, beside body text.

**Health Icons** (healthicons.org) — **CC0**, ~1000 icons, `viewBox 0 0 48 48`,
shapes are **filled paths already set to `fill="currentColor"`** (not stroked,
so `strokeWidth` does not apply and weight is baked in at export). The
vocabulary is genuinely the one this app needs and no general set has:
`conditions/` alone covers headache, nausea, vomiting, pain, chills-fever,
sweating, low-vision, dry-eyes; `body/` covers eye, ear, nose, head, spine,
neurology; `devices/` has syringe, asthma-inhaler, medicine-bottle.

**They were rejected, and the spike is why.** All eight symptom marks were
converted and rendered at 14/16/18px beside the current ones, then at
16/24/40px. At **40px they are excellent** — a hunched figure, a brain, an
ear, a struck-through eye — and at 24px they still read. At **16px, the size
this app actually uses, they are dense smudges**: they are full-figure
illustrations with interior detail, and that detail becomes noise. This is
precisely the constraint CLAUDE.md already states ("at that size a nauseated
face is a grey smudge") — the spike confirmed it against real artwork rather
than assuming it.

So: **Health Icons are better icons that are wrong for this app's sizes.**
Worth revisiting only if somewhere displays an icon at 24px+; nothing does
today (the Profile menu rows are the largest at 20px).

**Lucide** is the right library when one is needed: 24×24, `fill="none"`,
`stroke="currentColor"`, round caps — *identical* to `drawnIcons.tsx`'s `svg()`
helper, so a path drops in unchanged and inherits `MED_STROKE`-style tuning.
ISC licensed. The existing chevron (`m9 18 6-6-6-6`) is already Lucide's.

**The standing rule, and note it makes the original worry moot:**

- **Generic UI affordances** (chevron, close, calendar, search) — inline the
  path from Lucide into `icons.tsx`. Never a webfont or CDN: ruled out by the
  offline bundle and the CSP, the same as the type decision.
- **Domain marks** (symptoms, reliefs, medication forms, laterality) — stay
  hand-drawn, because they must be schematic at 14–16px and no library draws
  for that size. **These are already complete**, so "no time to draw icons" is
  not actually blocking anything: all eight symptoms, twelve reliefs and six
  medication forms exist.

## Working practice — the button-shape incident (2026-08-19)

Two rounds of "these buttons don't match what we use everywhere else", on the
same screens, is what prompted this section. The cause was not carelessness in
either round, and that is why it is written down.

**Round one.** `.btn-primary` and friends applied *colour only* — the CSS
carried a comment reading "call sites add size, radius, font". So
`className="btn-primary"` was silently half a button: no radius, no padding,
no weight, and nothing failed. Every correct button in the app was correct
because somebody remembered to append four utilities. The fix was structural:
the classes now carry their own shape and disabled treatment, so the plain
case is right and overrides still win (component layer vs Tailwind's
utilities layer).

**Round two, same screens.** Giving them a shape fixed "no shape" but handed
everything the **full-width footer** size — and the HIT-6 prompt is a *card*,
sitting directly beneath the Today hero card, whose actions hug their text at
`px-5 py-2.5`. Two cards a few pixels apart, two button systems. Fixed by
naming the two sizes (`.btn-compact` for in-card actions, the default for
footers) and making `btn-compact` the **only** definition of that size — the
hero cards had been spelling the values out by hand, which is exactly what let
a later card drift from them.

**Then the 2px.** `btn-secondary` used a `border` where everything else in the
app uses a ring, so it rendered 46px against the primary's 44px wherever the
two sat together. Same rule, same reason, already documented for chips.

Three lessons, all now enforced somewhere rather than remembered:

- **When the same mistake happens twice, fix the mechanism, not the memory.**
  A note in CLAUDE.md is what had already failed. A default that is wrong
  unless you recall four extra utilities will keep producing this.
- **Verifying the change is not verifying the screen.** Round two was
  "verified" by measuring that the CSS resolved to the right computed padding.
  It did. The question was whether the card looked right *next to the card
  above it*, and the screenshot taken didn't include that card. **Compare at
  375px with neighbours in frame, and measure with `getBoundingClientRect`
  when two things are meant to match.**
- **Check the existing pattern before building, not after review.** This is
  now `.claude/skills/lidd-ui/SKILL.md`, to be invoked before any UI work: it
  lists the primitives, the two button sizes, the sheet pair, the surfaces,
  the copy register and the verification rule.

## A live account on the scratch origin, again (2026-08-19)

The `localhost:5174` origin was signed out at the start of the session and
**signed in to the real account by the end of it**, without any sign-in step in
this session. Seeded test data therefore reached the real diary a second time
(one fabricated ongoing attack; Sunny's call was that it doesn't matter and it
can stay). No data was lost — pushes upsert, and nothing calls
`deleteAttackRemote` except an explicit delete.

What this changes: **"I checked it was signed out earlier" is not a valid
basis for a later write.** The check has to happen in the same call as the
write, every time, and the session state can change between two calls minutes
apart. The existing rule already said to confirm `location.origin` in the same
call; it now has to cover the `sb-` session key too, which is what caught it
here — the guard fired and refused to clear.

Better still, and the reason this is a working-practice note rather than a
one-line fix: **a read-only check needs no seeding at all.** The final button
verification used the account's own ongoing attack to render the hero card,
wrote nothing, and was a better test than seeded data would have been.

**A third time, 2026-08-25**, and the read-only approach is now the whole
method rather than the fallback. The origin held the live session and 46
attacks; Sunny was *actively logging on the phone during the session*, so an
attack synced in and ended again mid-verification. Everything that needed a
state the account didn't happen to be in was checked with a **temporary source
flip** — forcing the other hero branch to render, screenshotting, reverting —
which writes nothing at all and needs no session check. The two things that
genuinely could not be reached that way (the trigger chips in the wizard, the
brightness pill) were left explicitly unverified and said so, which is the
right trade against a stray tap on a real diary. The origin reset itself to
signed-out and empty later the same session, which is worth knowing precisely
because it means **its state is not stable across a preview restart** — so the
check really does belong in the same call as the write.

## The backlog, in priority order (2026-08-19)

The canonical list. It was previously spread over three sections and had to
be reassembled each time anyone asked, so it lives here now and the sections
below hold the *reasoning* rather than the ordering.

**Resume here (2026-09-21).** Everything is committed and pushed, and
`main` is level with `widget` again — `widget` had become the main line of
work (33 commits: the widget, the head redraw, the Insights period work, the
date picker) and was fast-forwarded into `main`. **Work from `main` from here
on**; `widget` was kept for a while but nothing new went on it, and it was
deleted on 2026-12-02 with the other merged local branches (`today-v3`,
`tap-targets`, `code-ds-screen-1-display`, `code-ds-screen-2-reminders`) and
two unmerged ones (`code-ds-old`, an earlier pass at the phase 3 shape roles,
last commit `a6b38af`; `spike/base-ui`, a never-merge test screen, `15d8341`).
Only `main` remains. Nothing is half-built in
the working tree. **Update 2026-10-13:** the light theme (item 7) is committed and item 13 is
done. Next: look at the light theme and the first line of item 12 next time
the app goes on the phone.

*(Item numbers are identifiers, not ranks — new items take the next number
and sit in the tier they belong to.)*

**Open right now — needs Sunny, not code**

- **The medication-library scare resolved itself, and the panic was the error.**
  A seed written into a simulator that turned out to be signed in overwrote
  `hd_medications` and pushed it (see the working-practice entry above). The
  remote row was checked mid-window and reported as a loss — but medications
  are whole-list last-write-wins, and Sunny's phone had never taken the seed,
  so it pushed its own list back over it and the real library survived. **What
  was actually read was a race, and it was called a loss.** The library is one
  preventive, "my med"; Sumatriptan and Treo were never library entries and
  live only in attack history, which is exactly why `recentMeds` scans history
  as well as the library. Nothing needs restoring — though adding the two
  acute drugs properly would be a gain, since a library entry is what unlocks
  `maxPerDay`, `minHoursBetween` and the per-drug overuse threshold.
  **The lesson is about reporting, not syncing: a single read of a store that
  two devices are writing to is a snapshot of a race, and saying "your data is
  gone" on the strength of one is worse than saying nothing yet.**
- **The fabricated attack `1788250933192` is believed gone**, cleared with the
  test logs Sunny removed; it could not be found in Logs afterwards, and Logs
  lists every attack whatever its state. Not confirmed against Supabase — the
  token had expired, and re-deriving one from the live session to close out a
  self-inflicted loose end wasn't worth doing unasked.
- **Nothing shipped this session has been seen on device.** That is
  `PreventiveInsights`, HIT-6 (prompt + questionnaire + Profile row), "Edit
  details", the redrawn medication icons, the plainer wizard instructions, and
  the button-system change (which touches *every* button in the app and is the
  one most worth a look on real hardware).
- **`PreventiveInsights` has never rendered against real data** — it needs a
  preventive with a `startedOn` and enough diary history either side.
- **The HIT-6 `alter table` statements have been run** (Sunny, 2026-08-19), so
  sync should work; unverified because signing in isn't something to do on
  Sunny's behalf.
- **Editing Options 2 and 3 are undecided** — correcting a reading (with an
  `editedAt` trace) and deleting one. Option 1 shipped. See
  `docs/editing-assessment.md`.
- **`MED_STROKE` may be one notch too heavy.** A medication mark now carries
  visibly more weight than the symptom mark beside it on the same Logs card.
  Deliberate, but worth a look on device; the lever is one constant.
- **A fabricated ongoing attack is in the live diary** (2026-08-19, Forehead 9,
  Sumatriptan). Sunny's call: leave it.

**P0 — none.** Both cleared on 2026-08-19: the repo is pushed (69 commits had
existed only on one machine), and the dose-retimed reminder is verified on
device end to end.

**P1 — clinical completeness. Both items done 2026-08-19; nothing open here.**

1. ~~**`startedOn` is captured but nothing reads it.**~~ **Done 2026-08-19** —
   `preventiveEffect` in `stats.ts` and `PreventiveInsights` on the Insights
   page. The rules that keep it honest (excluded start month, excluded month
   in progress, `no-baseline` when the diary doesn't reach back) are in
   CLAUDE.md's Medications section. **Verified on screen** at 375px on the
   scratch origin with synthetic data (a preventive started 10 May against 26
   attacks either side, seeded and cleared on a signed-out 5174 following the
   working-practice rule below): 6.5 → 2.5 days a month, "62% fewer", with
   both window lengths and the short-run caveat. Verification also surfaced
   the partial-first-month behaviour now recorded in CLAUDE.md. Still unseen
   against Sunny's own account, which is only reachable from their device.
2. ~~**Periodic HIT-6.**~~ **Done 2026-08-19** — `src/utils/hit6.ts`,
   `useHit6`, `Hit6View`, a fifth Profile row with a quiet "Due" marker, and
   its own `hit6` / `hit6_updated_at` columns on `user_prefs`. **Verified on
   screen** at 375px on the scratch origin: scoring (42 and 60 against hand
   arithmetic), both bands, the incomplete-form guard, the change-since-last
   line and the history list. Verification also caught the confirmation screen
   reporting a first-ever HIT-6 as "the same as last time" — it re-derived the
   previous entry *after* saving and found the one just written. **Two things
   remain**: Sunny must run the `alter table` statements in
   `supabase/schema.sql` before any HIT-6 push will succeed, and it has not
   been seen on device. Original reasoning: the 2026 REFORM finding is that diary counts and
   questionnaires disagree, so the dossier wants both. **Scope settled
   2026-08-19:** HIT-6 only, not MIDAS — 6 questions on a 4-week recall,
   short enough to answer monthly, and its published severity bands make
   change legible. MIDAS is the name a clinic asks for, but its 3-month
   recall is exactly the bias a prospective diary exists to avoid. It lives
   as its own **Profile sub-page with a quiet "due" marker on the row**, and
   deliberately does *not* prompt on Today or fire a notification: a
   six-question form answered mid-attack, or dismissed to get rid of it, is
   worse data than one answered on purpose. (This is the opposite call from
   `ImpactPrompt`, and for the opposite reason — impact expires in 24h and
   has to be caught, HIT-6 asks about the last four weeks and doesn't.)

**P2 — known gaps with decisions already attached**

- ~~**The medication step's Qty row overflows in attack mode**~~ **Gone by 2026-11-24**: the Qty pills became a −/+ stepper whose row wraps (`DoseRow` in `MedicationEntry`). Original note: (found
  2026-10-29, in the phase 3 baseline screenshots). Attack mode's 20px body
  floor makes each "1 tablet / 2 tablets / 3 tablets" pill wrap to two lines,
  and the three pills plus the "Qty:" label no longer fit 390px: "3 tablets"
  runs off the right edge (`attack-md__42-log-step3` in `.phase3-screens/`).
  The row is a non-wrapping `flex` in `MedicationInput`. Not fixed in phase 3,
  which must not move pixels; the likely fix is `flex-wrap` on the row.
- ~~**Six controls are still under 44px at every text size**~~ **Done 2026-12-04.** Re-measured at 375px: the switch (whole-row `Switch`), the email field (48px), the text-size buttons (52px) and the area Remove (`.tap-44-y`) were already fixed, and the dimming slider no longer exists. Fixed now: every range input is 44px tall (global rule in `index.css`, track still centred), the × on a 2-hour reading takes `.tap-44`, and the `DateTimeField` boxes take `min-h-target` (38→44px, a visible change). Not seen on a real finger. Original note:: fix them in phase
  4, in the package** (Sunny's call, 2026-10-29). The reminders switch
  (`NotificationSettings`, 24px tall), the severity and dimming sliders (16px),
  the email field (42px) and the `DateTimeField` boxes (40px), the text-size
  stepper (`TextScaleControl`, 28×32px) and the Remove × on a selected area
  (16px). They are phase 4's components, so fixing them while they are
  consolidated is cheaper than fixing them here and again when they move.
  They matter more than their size suggests: people tap this app in pain,
  often with an unsteady hand. Measurements and method: the 2026-10-29
  touch-target audit (`.phase3-screens/capture.mjs`, `AUDIT=1`).
- **Check the wrapped chip rows on the phone** (2026-10-29). The chips and
  small text buttons got `.tap-44-y`, a 44px hit area grown vertically only,
  with no visual change. At the default size and up no two targets overlap.
  At the smallest text size (14px root) the rows of a wrapped chip set sit
  ~7px apart and each target grows ~6px into that gap, so neighbouring rows'
  targets overlap by up to 5.5px (the symptom, relief and trigger chips;
  2–3px for the When presets and the medication rows). The overlap lies only
  in the gap, which used to be dead space, and never covers another chip's
  own box, so no tap that used to land on a chip now lands elsewhere; in the
  gap the later row wins. Unverified on a real finger. If it mis-taps, the
  fix is a larger row gap at that size, not a smaller target.

3. ~~**The wizard's step instructions are written denser than §9.5 asks.**~~
   **Done 2026-08-19** — all 14 rewritten across `LogForm` and
   `QuickUpdateForm`. Original scope and reasoning:
   Attack mode reduces *what is on screen*; no copy actually simplifies.
   **Scope settled 2026-08-19, and it is not what §9.5 literally asks for:**
   **one register, not two.** The instructions get rewritten plainer for
   everyone rather than gaining an attack-mode variant. A second register is
   a permanent tax — every string added afterwards needs two versions or it
   silently falls back to the dense one — and nobody benefits from a denser
   sentence on a good day, so the branch would be carrying its cost to buy
   something that was never wanted. Scope is `LogForm` and `QuickUpdateForm`'s
   per-step instruction lines only: that is the one flow read end to end while
   in pain. Today is glanced at, not read.
4. ~~**Attack mode simplifies Today only.**~~ **Closed as
   considered-and-declined, 2026-08-19.** The question that settled it was
   Sunny's: *what value do any of the other tabs bring during an attack?*
   None. Insights is entirely figures to read and think about, Logs is a diary
   reviewed afterwards, Profile is settings — nothing on any of them changes
   the next hour, which is the test `TodaySummary` already applies. So
   restyled-but-not-reduced is the **correct end state** for those three, not
   an unfinished one. It did expose a real gap, which is now item 3's
   neighbour rather than this one's: **the logging wizard gets no reduction in
   attack mode either**, and unlike the other three tabs it genuinely is used
   during an attack.
5. **Reduce the logging wizard in attack mode.** Falls out of closing item 4.
   The wizard is the one flow used mid-attack and attack mode currently only
   restyles it. **Still unscoped, and deliberately not started** — reducing it
   means deciding which steps or fields disappear mid-attack, which changes
   what gets recorded. That is a product call with a data cost, so it needs
   Sunny rather than a default. Item 3 (the plainer instructions) has since
   shipped and answers part of it.
6. **Editing an existing record.** **Option 1 done 2026-08-19** — "Edit
   details" on `AttackDetail`, metadata only (`wokeWithMigraine`, `end`,
   `triggers`) via `updateAttackDetails`, whose patch type cannot express a
   snapshot change. Verified on screen: snapshots byte-identical after a save,
   `impact` never written, triggers round-tripping, and the sheet updating
   live. Verification caught two things — the end time losing its seconds on
   every save that didn't touch it, and `detailAttack` stashing the attack
   object so the sheet showed a pre-edit copy (the bug `updateAttackId` had
   already been fixed for). **Options 2 and 3 remain open**: correcting a
   reading (with an `editedAt` trace) and deleting one. Original framing —
   settle together; both are
   "change one part of an existing record". **A written assessment comes
   first** (agreed 2026-08-19): what editing actually means, what it costs
   against the never-rewrite-snapshots invariant, what it does to sync's
   last-write-wins, and where voice editing fits. No code until that is read.
   **Done — [`docs/editing-assessment.md`](editing-assessment.md), 2026-08-19.**
   It came back smaller than expected: sync is a non-issue (attacks push whole
   on last-write-wins, so editing a snapshot is as granular as adding one) and
   nothing caches a derived figure, so every stat self-heals. Recommendation is
   metadata-only first, correcting a reading second, deleting one only if
   double-logging proves real; voice editing is an entry point that cannot be
   scoped until editing exists.
   **"Edit details" pulled off an ongoing attack (2026-09-23, Sunny's call).**
   With Options 2/3 still unscoped, the button on a live attack read as an
   unfinished feature rather than a deliberate one — and mid-attack it also
   made the footer stack three buttons (Add update, Edit details, End
   attack), which is bad UX regardless of scope. It stays offered on a past
   attack, where it's two. Re-offering it on an ongoing attack is really
   the same open question as Options 2/3: it doesn't want a separate
   decision.
7. **A warm light theme.** Specified, and **wanted — moved out of "parked" on
   2026-08-19.** The cost is the reason it sat still: ~44 tokens in
   `@theme`, plus every value hand-mirrored outside CSS (`headDiagram.ts`,
   `SeverityChart`, `HeadHeatmap`, `StatsView`, `medDisplay`,
   `AreaSeverityPicker`), and the photophobia spec gives **no light-mode
   values** — they have to be derived and contrast-measured the way the dark
   ones were, not inverted.
8. **Preventive adherence and daily reminders** — parked together; `kind`
   already ships so neither needs a migration.

13. ~~**The FAB says "Log a migraine"; the sheet it opens says "Log an
    attack".**~~ **Done 2026-10-13** — `addLabel` is `Log an attack`. Same action, two nouns — the one place the attack/migraine
    rule in CLAUDE.md's Tone section is broken. The fix is decided: the FAB's
    `addLabel` becomes `Log an attack`. The spoken Siri phrase stays "log a
    migraine", which is a different register and fine. Check the label in
    `App.tsx` where `addLabel` is passed, and nowhere else.

17. **The keyboard covers the field you just tapped, inside a Sheet**
    (found 2026-10-15, on device, during the CODE Design System's Base UI
    test). Tap a text field in the lower half of a sheet and the keyboard
    opens over the bottom of it. Reproduced in **Add medication** and in the
    spike's test sheet, so it belongs to `Sheet` and the viewport handling,
    not to any one form. **Not diagnosed.** The likely area: the shell
    shrinks to `visualViewport.height` and shifts by `offsetTop` (see
    `docs/viewport-architecture.md`), but nothing then scrolls the sheet's
    own scroll region to keep the focused field clear of the keyboard.
    Measure it on the phone with Safari's Web Inspector before changing
    anything; that doc records two wrong fixes made from screenshots. Fix on
    `main`. The design system's Sheet is extracted from this one, so it
    inherits the fix.

18. **Summary screens after Past and End** (decided 2026-11-25, Sunny; not
    built). v4 draws a closing screen for all four flows (`MrgPastSavedDark`,
    `End24SummaryDark`, `Live23SavedDark`, `UpdSavedDark`). They were never
    adopted or rejected — `redesign-v4-diff.md` §C listed only each flow's
    input steps, so the flow commits built to the steps and every form still
    just calls `onClose()` after saving. **Build Past and End; not Live or
    Update.** **Past built 2026-11-25** (`PastAttackSaved.tsx`): reads the
    stored attack `startAttack` returns (App's `saveLog`, which
    `handleLogSave` wraps with the close); "Add another" remounts the form via
    `pastFormKey`; the discard dialog's Save still closes without a summary.
    It sits on `bg-base`, not the sheet's `bg-surface`, or the card vanishes.
    **End built 2026-11-25** (`AttackEndedSummary.tsx`): `ongoingAttack` is
    null the instant the end is saved, so App holds `endedAttackId` to keep
    the sheet mounted on the summary, and `openEndFlow` clears it on every
    open. Unknown end: sub-line "Started …", Ended row "Gone when you woke
    up", no length. "Open the entry" closes the sheet and opens Detail. Row
    readings shared with Past in `utils/attackSummary.ts`; card and footer in
    `AttackSummaryParts.tsx`.
    - **Past**: nothing on Today changes when an older attack is backfilled,
      so the sheet closing is the only signal; it's a read-back of recalled
      data while it's fresh; "Add another past attack" makes batch entry
      (e.g. from a paper diary) one tap instead of a FAB reopen.
    - **End**: the closing record of the whole attack, with "Open the entry"
      leading straight into the edit windows.
    - **Live and Update skipped**: an extra tap at the worst moment (§9.5),
      and the Today hero already confirms both (it flips to ongoing / shows
      the new pain). Live's board is two rows repeating what was just typed.
    - **Where the boards break settled rules — follow the rule, not the
      board:** End shows "About 11 h" for "gone when you woke up" (unknown end
      is never a length); Past has a "Stopped you" row, but impact is asked
      only in the End flow; "7 · left temple" names a zone where location is
      shown as a side; "Helped a bit" must be the derived word (A1), with
      unchecked doses said, not dropped.
    - Built as a terminal state inside each sheet: focus moves in, Done
      returns focus to the opener, attack-mode and large-text checked.

**P3 — open by choice, needs Sunny's eye**

9. ~~**Redraw the head diagram's disabled areas.**~~ **Done 2026-09-02/03.**
   Sunny redrew the whole head, not just the disabled areas, and the
   disabled regions are now told apart by a hatch rather than by tone. See
   "The head, redrawn" and "Disabled regions, told apart by texture" above.
10. ~~**The medication icons read flat and small.**~~ **Done 2026-08-19.**
    All six redrawn to use roughly the full 24-unit box, plus a `MED_STROKE`
    of 1.75 for that family alone — at 16px a 1.5 stroke is one pixel, which
    was the other half of "flat". Call sites went up one step, still in `rem`.
    Compared before/after side by side at 14/16/18px and in a real Logs row.
    **One trade-off to look at on device**: the medication mark now carries
    more weight than the symptom mark beside it on the same card. The lever is
    `MED_STROKE`, in one place. (The old entry blamed the capsule for being
    generic; generic was never the problem.)
11. `--color-text-primary` (`#cdc7bb` vs `#d7d1c6`) — only settleable on a
    real screen mid-attack.
12. **Home-screen widget follow-ups** (added 2026-09-21). The widget shipped
    and is verified on device; everything here is optional, and none of it
    is half-built. In rough order of value:
    - **Look at the mark on the phone.** Its final bottom-right placement
      landed after the last on-device check. A glance, not a task.
    - ~~**Deep links.**~~ **Done 2026-12-04**, without `@capacitor/app`:
      the reminder queue carries it (see `docs/widget.md`, "Deep links").
      Not yet tapped from a real widget. Original note: tapping the widget only opens the app on whatever tab
      it was on. Opening straight to Add update during an attack is the
      obvious gain, and it needs `@capacitor/app`, which isn't installed.
    - **The 24-hour dose count**, dropped from the medication column by
      choice. It is the only figure anywhere that answers "how much is
      already in me" without opening the app. `windowDoses` is still in the
      payload, so bringing it back is a view change, not a contract change.
    - **The "No change" button** — built, worked on device, removed the same
      day (code at `0d785c2`). Only worth rebuilding if its confirmation
      state is designed *first*; that was the real fault, not the intent or
      the queue.
    - **Direction B** (severity as the hero on a 10-step scale) was never
      built and needs nothing new in the payload, so it stays cheap to try.

**P4 — before any public release**

12. **HIT-6 is a licensed instrument.** Shipped and fine for a personal
    diary; a public release needs permission from the rights holder
    (QualityMetric). Nothing to build — a permissions question, recorded here
    so it is not discovered late.
13. **Text scale caps at 150%; WCAG 1.4.4 asks 200%.** Justified today because
    this is a single-user app. That justification disappears the moment it
    ships, and accessibility is the app's whole thesis.
14. **Aura has no structure.** There is an "Aura" symptom chip, but ICHD-3 1.2
    needs its own fields (visual / sensory / speech, gradual spread ≥5 min,
    duration 5–60 min, headache within 60 min). Roughly a third of patients,
    and a tick-box cannot support the diagnosis it is named after. **Deferred
    to pre-release by decision on 2026-08-19**: this build is Sunny's own
    diary, and structured aura fields buy nothing for a single user who knows
    whether they get aura. It becomes a requirement the moment anyone else
    uses it. (Narrower claim than the older "aura is not captured anywhere".)
15. **Headache days can't be reported.** The chronic-migraine line is headache
    on ≥15 days/month *of which ≥8 migrainous* — two counts, and the app can
    only produce one. Needs a "headache, not a migraine" log path.
    **Deferred to pre-release by decision on 2026-08-19**, alongside aura and
    for the same reason: the distinction earns its keep when the diary has to
    support someone else's diagnosis, and the design question (a one-tap day
    marker on Today, versus a type field on the wizard) is worth answering
    then rather than now.
16. **SNOOP red flags.** A "see a clinician" nudge on thunderclap onset, a
    new headache after 50, neurological deficit, fever, or a marked change in
    pattern — and the dossier is explicit it must never reassure, so there is
    no reassuring state and no green tick, only present or absent.
    **Deferred to pre-release by decision on 2026-08-19.** This was P1 and the
    only *safety* item on the list, so the reasoning matters: four of the five
    flags are not recordable today and each needs a new field — a
    sudden-onset flag on the When step, a stored date of birth, and red-flag
    symptoms told apart from ordinary ones — and Sunny's answer was that none
    of the four applies to them. Building four fields nobody will fill in, to
    drive a warning that can therefore never fire, is worse than not having
    it: it would look like a safety net that is in fact switched off. The
    fifth, **marked pattern change, is derivable from the diary alone** and is
    the cheap half — if any part of this is picked up early, that is the part.
    None of this survives a public release, where the app would be read by
    people the flags do apply to.

**Closed as considered-and-declined:** attack mode beyond Today (item 4
above), and the ~920KB bundle. 264KB gzipped,
fetched once and then cached, and splitting would put a loading state on a
list scrolled mid-attack.

## Open, needs Sunny

- ~~**Three fabricated attacks are in the live account**~~ — **resolved
  2026-08-19.** Sunny deleted all three through the app, which routes through
  `deleteAttackRemote` and so clears Supabase as well as the local copy.
  Verified the way the earlier check should have been: a sync round-trip was
  triggered and allowed to settle before reading, and the account came back
  42 attacks with none of the three ids and no "Wobbly legs" anywhere. The
  practice rules this produced are in "the scratch origin is not a safe
  sandbox" above.
- **The tablet mark is a generic capsule.** Redrawing is cheap — the shapes
  are in `drawnIcons.tsx` with nothing else depending on them. (The
  Stretching/Exercise collision is gone: Stretching was dropped from the
  relief options.)
- ~~**`SideGlyph` is interim artwork**~~ — **done 2026-08-19.** Sunny's
  `Face.svg`, inlined from the repo root. It arrives split into one path per
  half, so the schematic head and its clip paths (and the `useId` they needed)
  are gone: a side is now a per-path `fillOpacity`. The mirroring and the
  accessible label were already right and did not move.
- **Insights needs a proper design review — flagged 2026-08-25, deferred by
  Sunny to a session of its own.** Two specific things to settle, plus
  whatever else a real pass turns up:
  - **The note now sits *below* the content in every `InsightSection`**,
    swapped on Sunny's instruction. The previous order was argued for and
    that argument was never refuted — a caption saying what the figure counts
    ("migraine days" not "headache days"; an attack past midnight counting as
    two days) has to be known *before* the chart can be read, and underneath
    it becomes a footnote reached only after guessing. What changed is the
    call, not the reasoning: the captions run five or six lines and leading
    with them pushed the figure below the fold on a phone. Both halves are
    written into `InsightSection.tsx` so whoever revisits it has the case for
    either order. A third option nobody has costed: shorten the captions.
  - **The stat tiles at the top still read label-then-number**, which is now
    the opposite order from the sections below them. Defensible — a two-word
    tile label is not a caption — but it is an inconsistency on one page and
    it was noticed immediately.
  This is a *review*, not a defect list. Insights is also the tab attack mode
  still does nothing to (see Known gaps), so the two questions could usefully
  be answered together.
- **`ChipCheck` is applied to single-select controls too, and that was a
  judgement call** (2026-08-25). The mark went on every chip in the app —
  including the Insights period pills, the HIT-6 answer options and the
  medication quantity picker — so nothing runs a parallel pattern. Material
  does use a check for single-select chips, so this is defensible; but a check
  conventionally reads as "one of many" and a radio as "one of these", and if
  the single-select cases should lose it, that is a small revert confined to
  three call sites. Nobody has looked at it on a real screen yet.

- **No tone-of-voice research exists yet.** The copy was audited for internal
  consistency against the rules already recorded (never dosing advice, never
  conclude, "not answered" is not "no impact", never present a default as
  though it were stated) and it holds. A real pass needs the dossier section
  that was intended but not written.

## Known gaps

- **Headache days can't be reported, only migraine days.** ICHD-3's chronic-migraine line is headache on ≥15 days/month *of which ≥8 are migrainous* — two counts. The app has no way to log a plain non-migraine headache day, so `MigraineDaysChart` reports the second and says so. Closing this means a "headache, not a migraine" log path, which is a product decision about what the app is for.
- **Medication taken without logging an attack is invisible.** Medication exists only inside an attack's snapshots, so a dose on an unlogged day doesn't reach the day counts or the overuse figure. Decided (2026-08-18) to design for both being logged rather than add a standalone dose path, and the Insights caption says outright that such doses aren't counted.
- **Preventive adherence isn't tracked.** Parked with the preventive reminders. It's the difference between "the drug didn't work" and "I didn't take it".
- **Open: `--color-text-primary` is unresolved.** It shipped at the dossier's `#e4dfd6`, measured 13.1:1 against the page and 10.3:1 against a raised card — near max contrast, which is the harsh pairing the photophobia research warns against — and was softened to `#cdc7bb` (10.3:1 / 8.1:1, still past AAA). That's a measured improvement, not a settled value: the right number is somewhere in a band, and the only way to pick it is on a real screen mid-attack. `#d7d1c6` sits midway if `#cdc7bb` reads too soft. **Left open deliberately** (2026-08-18) — the severity colours lifted in the same pass are settled and shouldn't be reopened with it.
- **A warm light theme is specified but not built** (2026-08-18). The photophobia research is genuinely mixed on dark mode: user preference skews dark (~63% in one analysis), controlled studies find no reliable difference, and a badly-built dark theme — vibrant accents on pure black, max contrast — can make symptoms worse. The recommendation was to ship *both* a warm light and a true dark theme plus a dedicated attack mode, with the attack mode rated more valuable than the light/dark toggle itself. Attack mode and the retuned warm dark theme shipped; the light theme is parked because the app currently has one user and no wider audience to serve, and because a light theme needs a second variant for all ~44 hand-mirrored colours in the head diagram and charts. Revisit if the app is ever built for a wider group. **A full, measured light palette now exists** (`docs/palette.md`, 2026-08-25) — every token, the hand-mirrored SVG/Recharts constants, and the contrast numbers — so the specification half of this gap is closed and what remains is the wiring: a `[data-theme="light"]` block, `color-scheme`, making those constants read the active theme instead of being module-level, and a light-mode treatment for the Today hero artwork.
- **Attack mode simplifies Today, and only Today** (updated 2026-08-18). It was the theme, the 20px floor, the dim floor and the loss of animation, with no content reduction at all. `TodaySummary` now drops the two month tiles — figures you read and think about, and the largest, brightest text on the page — and the overuse warning's explanatory paragraph, keeping the warning's own line and the last-dose row: the two things bearing on a decision in the next hour. **The other three tabs are untouched.** Insights is entirely "figures to read", so reducing it means deciding what someone mid-attack would still open it for, and that hasn't been settled. The impact prompt deliberately *does* render in attack mode, against that rule: an attack usually ends while attack mode is still on, so hiding it would mean the 24h window nearly always elapses unseen, and one question with four large targets is what the mode asks for anyway.

- ~~Notification action buttons have not been round-tripped on a device~~ — **verified on device**: "Something changed" opens the wizard; "No change" with the app force-quit leaves the app closed and lands a reading stamped at the tap time, not the drain time; the follow-up reminder fires with the app still closed; snooze returns on schedule; reminders are audible and tap a paired Apple Watch. Note for future debugging: **synthetic taps on Simulator notifications still don't activate action buttons**, so a tap that produces no log line there proves nothing — this had to be done by hand on a phone.
- ~~The app icon is a placeholder~~ — **done**: the app is called **Lidd** (dill, reversed) and the icon is the dill mark on the app background. Sources live in `assets/` (`icon.png` 1024², `splash.png`/`splash-dark.png` 2732²); regenerate with `npx @capacitor/assets generate --ios` after changing them. **The icon must have no alpha channel** — the supplied artwork was RGBA with a fully-opaque background, which iOS tooling can still reject, so it's flattened to RGB on the way into `assets/`. The splashes are the same mark centred on the same `#0d0f14`.
- ~~Siri phrase recognition is unverified~~ — **verified on device**: the phrases are registered, the shortcut is findable in the Shortcuts app, and "log a migraine in Lidd" runs the intent through all four questions. It broke once on rename, for the `CFBundleName` reason above; if it ever answers "I can't help you with that" again, check the two names agree before suspecting anything else.
- **The voice summary screen has no per-section edit path.** Correcting one thing Siri got wrong (typically the medication) means either "Make changes", which walks the whole wizard, or tapping through to the step. The design adds a pencil per section on the review screen, opening that single step over the summary with Save / Discard changes, while "Make changes" stays for when Siri got everything wrong. Not built: `LogForm` drives every step off one `step` number with each step's body inline in a single conditional, so editing one in isolation means extracting the step bodies, adding state for the overlay, and snapshotting the affected `form` keys so Discard can restore them. **Settle it together with "Edit details"** on the attack detail screen — both are "change one part of an existing record", and answering one probably answers the other.
- **The typography and palette decisions have no recorded rationale, and the font was never implemented.** Searched on 2026-08-14 after the user recalled settling on **Satoshi** and choosing colours for light sensitivity: "Satoshi" appears nowhere — not in the tree, not in `git log --all -S`, not across any stored session transcript — and `--font-sans` has been `system-ui, "Segoe UI", Roboto, sans-serif` since the first commit, untouched. So the app renders in San Francisco on iOS and always has. The palette *rules* did survive (`cf621be`: no pure black/white, no purple/blue, no drop shadows, plus the fixed `#7d8599`/`#5a9e7a` zone colours), but nothing anywhere states the light-sensitivity reasoning behind them — plausible as photophobia guidance, unverified as intent. The likeliest explanation is that it predates the oldest stored transcript (2026-07-01) or happened in another tool. **Parked at the user's request**; recorded so the search isn't repeated from scratch. Switching to Satoshi would mean self-hosting a `woff2` (the CSP and offline-first bundle rule out a CDN) and confirming its licence.

## The mark's reserved width came back (2026-09-01)

`6ce20c2` deleted `LiddMark.reservedWidth` as dead, on the reading that it
existed only so the just-removed "No change" button could leave the mark room.
Half of that was right. Its own docstring recorded the other half — *"which is
how it came to overlap the label while it lived in the top-right"* — and that
half was load-bearing.

The mark is an `.overlay` on the frame. An overlay takes no layout space, so
with the constant gone nothing subtracted the mark's width from the text's:
a headline measures `minimumScaleFactor` against the whole widget and shrinks
only when the text alone overflows, never because the mark is sitting on it.
The same commit also moved the attack-free mark from `.bottomTrailing` to
`.trailing` — vertically centred, i.e. exactly the headline's own line.

Caught from Sunny's own home screen the same evening, a day before a demo: the
square family reading "Attack-free for / **Just now**" with the mark against
the headline, and the ongoing state's mark hard up against "peak 9".

**The fix is the reserve, not another placement.** The placement took three
tries and is correct; what was wrong is that nothing left room for it. So
`reservedWidth` is back at 26 and applied as trailing padding on the whole
content block — one rule, both families, every state — rather than per block,
which is how the two could drift apart in the first place. The alignment rule
(`.trailing` off an attack, `.bottomTrailing` during one) is untouched.

The 26pt costs the medium widget's dose column nothing visible: verified with
"Sumatriptan" at full size and no truncation.

**Verified in the Simulator on a real home screen**, all four states, both
families: attack-free small and medium, ongoing small, ongoing medium with a
dose, and ongoing medium with none — the last being the layout that produced
the earlier overflow bug.

**Working-practice note, and it is the more important half of this entry.**
The first simulator reached for this check (`iPhone 17 Pro`) turned out to be
**signed in** — an `sb-…-auth-token` in its `localStorage` and 53KB of real
`hd_attacks` pulled down. Seeding an ongoing attack there to preview the
widget would have pushed fabricated data into the live account, which is the
2026-08-19 incident exactly. The check that caught it was reading the
`localStorage` keys *before* writing anything. The seed went to a second,
verifiably empty simulator instead (zero rows, zero `sb-` keys).

Also worth knowing for the next person previewing a widget state: writing the
App Group container plist and rebooting is **not** sufficient on its own when
the widget's timeline is still live. The attack-free branch schedules ~30
daily entries, each carrying the snapshot captured when `getTimeline` ran, so
the widget kept rendering the old state — and kept *ticking* it — across a
reboot. Something has to ask WidgetKit to reload, which in practice means
launching the app, which republishes its own payload. That is why the state
has to come from the app's own data rather than from a hand-written plist.

## The 2026-07-01 zone rename orphaned real data (found 2026-09-01)

`PAIN_AREAS` shipped on 2026-06-26 as seven zones in **prefix** form:

```
'Forehead', 'Left temple', 'Right temple', 'Back of head',
'Top of head', 'Left eye', 'Right eye'
```

`0739f23` ("Rebuild pain-area picker from custom SVG artwork", 2026-07-01)
replaced it with the current 17 zones in **suffix** form (`Temple right`).
CLAUDE.md already warned that renaming zones strands existing
`snapshot.areas` data, which stores the exact strings — and that is what
happened, to the five days of diary that predate the rename. Nothing failed
loudly, so it went unnoticed for two months.

What it costs, per orphaned reading: `attackSide` returns `null`, so the Logs
row shows no laterality glyph; `HeadHeatmap` resolves zones by name, so the
reading contributes to nothing in Insights. `SeverityBreakdown` still lists it,
because it renders whatever key it finds — which is why the detail sheet looks
complete while the summary surfaces silently drop it.

**Found from the other end**: a missing side glyph on one Logs row. The first
read of it was that the row was wrong; it was the data. Worth remembering that
`attackSide` returning `null` is a *correct* answer that looks like a bug.

**Not migrated, and the reason is the mapping, not the effort.** `Forehead`,
`Top of head` and `Back of head` carry no side, so they cannot be mapped onto
the current zones without inventing a laterality — which is precisely what
`attackSide` refuses to do when it returns `null`. Rewriting stored snapshots
would also cut against the rule that they are the record of what was reported
at the time. If this is ever revisited, a **read-time** alias (the shape
`isRetired` already uses) is the direction, and the sideless three still have
no honest answer.

**Do not mistake these for the fabricated attacks.** Three attacks carry
non-canonical keys and they are not the same thing:

- `1782466743671` (26 Jun) — **genuine**, logged on the app's first day, in
  the naming of that day. Keep.
- `1788250933192` (1 Sep) and `1787158812587` (19 Aug) — fabricated by seeding
  scripts that used stale zone names well after the rename. The 1 Sep one is
  the id this file previously recorded as "believed gone"; it is not gone.

**Separately, `1782466743671` has a wrong end time**: recorded as 26 Jun →
15 Jul, **461.8 hours**, against ICHD-3's 4–72h definition of an attack. It is
a forgot-to-end-it record, and it is not cosmetic — it contributes 15 of July's
23 migraine days, which is the difference between an episodic month and a
chart crossing the 15-day chronic line it draws on every bar. Measured
2026-09-01: Jun 7 · **Jul 23** · Aug 13 · Sep 1. `updateAttackDetails` can
patch `end` on an ended attack, which is what that feature is for.

## Splitting date from time, and the Insights header (2026-09-02)

**One `DateTimeField`, two boxes.** Every moment in the app was picked with a
bare `<input type="datetime-local">`, repeated at five call sites. iOS renders
that as a date button *and* a time button, so changing only the time — the
common case in a diary, where the day is nearly always today — cost two taps.
The field is now a date box and a time box side by side. **The date box stays
the combined control**: tapping it offers day and time together, which is what
backdating an attack needs. Only the time was ever narrowed.

Two things fell out of building it that are worth keeping:

- **A `<input type="time">`'s `min`/`max` apply to every date**, where a
  `datetime-local`'s clamp the pair as one value. So the time's bounds are set
  only when the chosen date lands on the min or max day, with a `clamp` as the
  backstop. The call sites still clamp on submit; that stays.
- **`showPicker()` is not implemented in this WebView.** `openPicker` had been
  called from `LogForm`'s "Other" and `EndAttackDialog`'s "Earlier" since those
  features shipped, and on device it had always silently done nothing — it
  falls back to `.focus()`, which doesn't present. Found only because the
  native picker made it testable. The auto-open is now an imperative handle and
  works on iOS for the first time.

### The accessory-bar wrong turn, and the plugin that fixed it

WebKit draws a **"Reset" button and a large blue checkmark** above its own
date/time picker. The first diagnosis was that this is the keyboard's *input
accessory bar*, which `@capacitor/keyboard` can nil out by swizzling
`inputAccessoryView`. That was wrong: the controls live inside the picker's own
popover, the swizzle does nothing to them, and it was only visible on device —
the browser preview has no such chrome to hide. The dependency went in, was
verified in the Simulator, and came straight back out.

**Worth recording as a shape, not just an incident.** The mechanism was
confirmed correct (the plugin's Objective-C really does nil that property) and
the conclusion was still wrong, because the *premise* — which view draws those
buttons — was never checked. A verified mechanism attached to an unverified
premise reads exactly like a working fix right up until you look at the screen.

The dependency was not free, either: `@capacitor/keyboard` takes over keyboard
avoidance in its default `resize: 'native'` mode, which would have fought the
`visualViewport` architecture that `docs/viewport-architecture.md` exists to
protect. Pinning it to `resize: 'none'` was mandatory for a feature that turned
out not to work.

**`LiddDatePickerPlugin` is the answer.** The only route to a bare wheel is not
to use a native input at all: on iOS each box is a button that presents a real
`UIDatePicker`. Four decisions inside it, each of which had an obvious wrong
alternative — hand registration via `registerPluginInstance` (the plugin lives
in the app target, which auto-registration never sees, and `registerPluginType`
compiles and registers nothing); a custom `.overFullScreen` container rather
than a sheet (iOS 15 has no custom detents, so `.medium()` would be half a
screen for a 216pt wheel); a tap-outside gesture filtered on the card's frame,
or every spin of the wheel dismisses the thing being spun; and values crossing
as `YYYY-MM-DDTHH:mm` local wall time, so neither side converts. If the plugin
ever rejects, the field latches back to the HTML input for the session — a dead
field is the documented symptom of that registration being lost, and it should
degrade rather than stop working. **Verified on Sunny's phone.**

### "The attack count doesn't match the chart" was not a bug

Reported after deleting a batch of test logs: 7 attacks in the last 30 days,
against 10 + 1 migraine days in the chart below. Three differences stack, and
all three are by design — attacks against *days* (one attack past midnight is
two), a rolling window against *calendar months*, and a filter on an attack's
**start** against every day it touches, so an attack that began in July still
puts days in the August bar.

**A suspicion raised and withdrawn:** that a test attack left ongoing could be
inflating the chart, since `attackDayKeys` counts an unended attack up to
today. It cannot hide — the FAB gate at `App.tsx` means an ongoing attack makes
every entry point say "Add update", so the state is the loudest possible
failure, not a silent one. The check should have come before the suspicion.
The one real hole is not reachable from the UI: a **sync merge can land a
second `end: null` attack** from another device, and nothing reconciles two
ongoing attacks. Not worth chasing; worth knowing.

### Three attempts at saying which figures the period controls

1. **A "By month" group heading** over the monthly sections, with the
   period-scoped ones under their own. Removed the same day: a heading at that
   level reads as owning everything below it, *including* the period-scoped
   sections that follow — so it claimed the opposite of what it meant. Size
   alone also failed to separate it from a section's own small-caps title;
   uppercase tracking reads heavier than its point size, and a 3px step is not
   a hierarchy.
2. **Hiding the monthly sections under "7 days" and "30 days"**, proposed as
   the more accurate representation. Rejected: the page opens on 30 days, so it
   would hide the 15-day chronic-migraine line in the default state — the same
   failure already recorded against putting those sections inside the period
   branch. The figures are not less accurate under a short period; they answer
   a different question.
3. **A sentence leading the chart's own caption** — *"Whole calendar months —
   the selected period above doesn't change these."* This is what shipped, on
   Sunny's call, and it is where the page already keeps its explanations:
   below the visual, not stacked above it.

### The period control moved into the top bar

The chip row scrolled away with the page, so half way down Insights nothing
said which period the figures answered. It is now a `SegmentedControl` — the
Front/Back shape, made shared — rendered **inside `TopBar`**. That placement is
the load-bearing part: a second sticky element would have to be offset against
the header's height, which varies with the safe-area inset *and* the text-size
setting and so cannot be a constant.

**The header collapses rather than dropping the title outright.** It was
briefly title-less in every state, which reclaimed the space but meant the page
never announced itself. At the top it is the `h1` with the control beneath
(136px); scrolled away it is the control alone (64px), with the `h1` kept
`sr-only`. `useScrolledFromTop` watches **position, not direction** — the
existing `useScrollCollapse` gives its label back on any upward scroll, which a
height-changing header cannot do without growing and shrinking under every
flick — and carries two thresholds, because collapsing shortens the very scroll
range it is measuring.

**The labels are `7d / 30d / 3m / All`, measured rather than chosen.** The long
forms fit at the default text size (83px a segment) and truncate at 150%, which
would put "3 mont…" on the one control stating what every figure on the page
counts.

### Smaller calls, same session

- **The Insights inner card is an outline, not a fill.** It was `bg-elevated`,
  so a section with a note stacked three filled tones — page, card, content —
  and read as a visibly layered box. A `bg-border` hairline separates them and
  adds no tone. **Side effect worth knowing:** the chart's empty bar tracks were
  invisible against `bg-elevated` and are now visible against the section card,
  so a zero month shows an empty track. **This leaves `bg-elevated` with no
  call site**; the token stays defined for a block that genuinely nests three
  deep, and a third *fill* is the thing to justify before reaching for it.
- **Section cards took the stat tiles' `p-4`.** At `p-3` the page's two kinds
  of card held their content at different insets, which reads as two different
  apps rather than as a deliberate difference.
- **`MedicationInsights` rows are `items-center`,** not `items-baseline` — an
  18px drawn icon has no text baseline of its own and sat low against the name.
  Drugs after the first carry a hairline, drawn per row: `divide-y` measured as
  no border at all here.

### Working practice — the recycled tab, again

Mid-session the browser tab that had genuinely been on `localhost:5174` was
**recycled onto 5173**, the signed-in origin holding the real diary, while the
scratch server had quietly died and the tooling still reported it as reused. A
seed script ran against it and was refused by its own guard: the check reads
`location.origin` and looks for an `sb-` key **in the same call as the write**.
Nothing was created. This is the third entry in this file about that origin,
and the guard is the only reason it is a footnote rather than another cleanup.

### "Avg time ≥5" became "Avg length" (2026-09-02)

Sunny asked why the tile said `AVG TIME ≥5` — why 5, and why is it not
obvious. The answer was that **no reason was recorded anywhere**: not in
`stats.ts`, not in `CLAUDE.md`, not in the dossier. It arrived in the initial
commit and was never revisited. Every other number on the Insights page traces
to something — 15 days is the episodic/chronic line, 10 and 15 are the MOH
thresholds, 2 hours is the acute trial endpoint, 50% is the preventive one.
That one traced to nothing, and it matched neither anchor it could have used:
ICHD-3 criterion C wants "moderate or severe intensity", conventionally 4–6 and
7–10 on a 0–10 scale, while the app's own severity ramp bands at ≤3 / ≤7. Five
sits inside the moderate band and lands on no boundary in either system.

**Replaced with average attack length**, which needs no threshold to explain
and is the one ICHD-3 anchor the page was missing: 1.1 defines migraine as
attacks of **4–72 hours untreated**, which is exactly why the Logs row already
leads with duration. Two calls inside it: **ongoing attacks are excluded rather
than counted up to now** (an attack still running has no length yet, and
counting it would pull the mean toward whatever time the page was opened — the
same call `AttackCard` makes in showing no duration for one), and it is a
**mean**, matching the other tiles rather than the median `medicationResponse`
uses. The mean is skewed hard by a forgotten-to-end attack; that is a known
cost, and the 461-hour record already in this file is the worked example.

`minutesAboveSeverity` was deleted rather than left dead — it had no other
caller.

**The general lesson is the label, not the number.** A tile label should name
the thing being measured, not the arithmetic behind it. `AVG TIME ≥5` made the
reader ask what 5 was before the figure meant anything, which is a question no
glanceable figure should provoke.

### The stat tiles' labels, in the same pass (2026-09-02)

Following the tile above, Sunny asked whether "avg max severity" was per
attack. **The question is the finding**: it is — the mean of each attack's own
peak, which is a different figure from the mean of every reading — and nothing
on the tile said so.

Two changes, and the second was forced by measurement rather than chosen.
**"Peak", not "max"**, because the Logs row already calls this figure the peak
and one concept wants one word; that inconsistency surfaced while answering the
question rather than being the question. And **the averaging moved into the
sub** — `Avg peak severity` wrapped to two lines at 12px and took the whole top
row from 104px to 122px, which is the wrapping trap already recorded against
these labels at 14px, one step smaller. `Peak severity` / `avg per attack` fits
and says more.

`Days since` dropped "your" from its sub in the same pass.

The six tiles now share one shape: **the label names the thing, the sub says
what it is measured over** — *per attack*, *with a migraine*, *last attack*,
*from start*, *per attack*. Only "Attacks" has no sub, which is correct; it is
not per anything. That is the rule to apply to a seventh.

### Every Insights section follows the period (2026-09-02) — third pass

`MigraineDaysChart` and `MedicationInsights` had sat outside the period filter
since they were built, on the reasoning recorded above: monthly thresholds
cannot be expressed in a rolling window. Sunny's objection cuts under that
argument rather than against it — **a page where half the figures ignore the
control above them is confusing whatever each figure is doing on its own**, and
that cost is paid on every visit, where the correctness of an unscoped bar is
only noticed by someone who already understands the distinction.

**This is the third attempt at the same problem**, and the first two are worth
keeping as the shape of the mistake: both tried to *explain* the split (a "By
month" group heading, then a sentence in the caption) rather than remove it.
Explaining a confusing division is a weaker move than not having one.

How each section was scoped, and the two places it could have gone wrong:

- **The chart narrows which months are shown, not how a bar is counted.** A bar
  is always its whole calendar month, because that is the only window the
  15-day line means anything against — so "7 days" shows the month or two the
  week falls in, counted in full. Counting only in-window days would have made
  a "month" bar not a month and the chronic line meaningless. The caption now
  has to say this, or a bar reads as a count of the selected window.
- **The overuse marker is gated to month-scale windows only.** This is the real
  hazard in the request and the reason it is not a one-line change: the MOH
  thresholds are *per month*, so over 3 months or all time a count sails past
  10 without meaning anything. Marking it amber would have the app telling
  someone they are overusing medication when they are not — the one direction
  this page must never fail in. Under a month the count can only under-warn,
  which is the safe way to be wrong. The caption states the gap and says to
  pick 30 days, because a figure silently withheld reads as one the app lost.
- **`medicationDaysInWindow` filters on the snapshot's own time**, not the
  attack's start, so a dose inside the window counts even when the attack began
  before it. `medicationResponse` took the same `since` on the same key —
  otherwise the two figures in one block would be measured over different
  windows, which is precisely the drift this page keeps having to correct.
- **`PreventiveInsights` stays whole-history**, and that is not an oversight:
  it is up to three complete months before a start date against up to three
  since. It is not a view of the diary but a before/after comparison carrying
  its own two windows, and a rolling period cannot express it at all.

**Section titles dropped the period** in the same pass. They carried it while
the control scrolled away with the page; pinned in the top bar it states the
window once, and repeating it per section was a line apiece saying what is
already on screen.

### The week view, and the attack/migraine rule (2026-09-02)

Scoping the migraine-days section to the period exposed the next thing: whole
calendar months are meaningless against a 7-day window. It now **draws the last
seven days as a strip** under that period and titles itself for whichever it is
showing — "per month" over a week would be a plain lie.

**A strip, not a bar chart.** A day either had an attack on it or it did not,
so every bar would be full or empty and length would carry no information. The
15-day line goes with it: a threshold stated per month says nothing about a
week, and the caption says to pick 30 days for it rather than leaving the
absence unexplained.

**The vocabulary rule, asked for and written down.** Sunny noticed the tiles say
*attacks* while one says *migraine*, and asked what the rule was. There is one,
it had been followed consistently, and it had never been recorded — which is
why it read as arbitrary:

> **An attack is one episode** — the thing with a start, an end, a duration and
> a peak. **A migraine day is a calendar day**, the unit every ICHD threshold is
> stated in. One attack can be two migraine days.

That is the same distinction that made "7 attacks" and "11 days" look like a
contradiction earlier in the day, so it is load-bearing rather than stylistic.
The one place it is broken: the FAB's `addLabel` says "Log a migraine" while
the sheet it opens is titled "Log an attack". Flagged, not changed — the spoken
Siri phrase is deliberately "log a migraine" and the two decisions are adjacent.

### Two reads on the week strip, same afternoon (2026-09-02)

**`1+` on the month in progress.** The `+` meant "still counting"; it was read
as "one or more", which is *also* true and is exactly the problem — a glyph
carrying a distinction the reader has to reconstruct. It is gone, and the
caption names the month instead ("September is still counting, so its bar will
grow"). The protection it existed for — not comparing a part-month against
whole ones — now rests on the caption alone, which is a weaker guard and an
accepted trade for a figure that no longer looks wrong.

**The week strip read as selectable.** Drawn as filled cells it had borrowed
the segmented control's shape, and a row of rounded boxes with dates in them
says "tap one" whatever the surrounding copy claims. The marker is now a dot
under the date — an annotation rather than a state, which is what it is. Today
lost its ring for the same reason one step quieter: a ring is the same borrowed
vocabulary, and the strip is already labelled as the last seven days.

Worth pulling out as a rule, because it is the second time this shape has been
borrowed by accident: **a control's visual vocabulary carries its
interactivity.** Rounded filled cells in a row mean "choose one" in this app —
the period control, the Front/Back toggle, the chips — so anything static that
adopts them is making a promise it can't keep.

## Open — the medication response line (2026-09-02)

**Parked mid-decision, at Sunny's request, with a demo in the way.** The line
under each drug in `MedicationInsights` has had three forms in one afternoon
and none of them is agreed:

1. `Helped 1 of 3 doses · median change at 2h -3 · 2 more without a follow-up
   reading` — the original. Three statistician's clauses strung together with
   dots. Reported as not understandable, twice, by the person who commissioned
   the feature: "median change at 2h -3" never says *lower than what*, and
   "without a follow-up reading" never says what those doses cost.
2. Three full sentences, naming everything — *"Helped after 1 of the 3 doses
   that could be checked. Severity was usually 3 points lower two hours after
   taking it. 2 doses had no reading in the hours after, so they could not be
   checked."* Clear, and five lines a drug, which is too heavy for a card
   carrying two or three of them.
3. **Shipped for the demo:** `Helped after 1 of 3 doses · typically 3 points
   lower two hours on · 2 doses had no reading to compare`. The middle draft —
   back to dots, but naming severity's direction and saying the unchecked doses
   are unchecked.

**What the discussion has to settle:** whether this belongs on the card at all
at full length, or whether the card carries the headline ("helped after 1 of 3")
and the detail moves into the section caption, which is already where this page
puts anything read rather than glanced at. Nothing about the underlying figures
is in question — only how much of them a card should say.

Two things any replacement keeps: **"doses", never "times"** (the figure above
counts days, and two numbers on one card that mean different things must say
which is which), and the **passive** on the missing-reading clause — never "you
didn't log it", because a reading being absent is not someone having failed.

**Resolved by the v4 rebuild (2026-11-24, June): a fourth form, not one of the
three above.** The card itself changed shape — monthly bars per drug against
that drug's own guideline, replacing the single days+response summary this
line sat under. The v4 board draws only "checked at 2h" with no helped
language at all; an agent built that first and nearly closed this item on its
own say-so, which review correctly flagged as not its call to make. June's
actual answer: visually match the board, but keep a "helped" figure next to
"checked at 2h" — a bare count, not the three-clause sentence. What ships is
"`N` checked at 2h · `N` helped": shorter than all three parked forms, still
answering the clinical question the long form could not drop. The two things
any replacement was to keep — "doses" never "times", and the passive on the
missing-reading clause — both carried over unchanged.

**The line under the bars now counts the bars' own months (2026-11-25, Sunny).**
It had counted the period's rolling window while the bars counted whole
calendar months, so on 3m the bars started 1 Aug and the line ~27 Aug. Sitting
directly under the bars, the line read as their total and didn't add up (Treo:
8 days in the bars, "4 doses" below). A "Since 27 Aug" label was considered and
rejected — honest, but it leaves two different counts stacked in one card for
the reader to reconcile. The line is now "`N` days · `N` doses · `N` checked at
2h · `N` helped" from the 1st of the first month drawn; days is exactly the
bars' sum, doses kept beside it because two in one day is a different exposure.
Cost accepted: this card no longer matches the period control to the day —
and on All, where the bars stop at 12 months, by much more than a day. Review
caught that the cards were still chosen over all time, so a drug last taken
over a year ago drew twelve empty bars over "0 days · 0 doses". Sunny's call:
**on All, medication shows the last 12 months only** — a drug needs a dose in
the months drawn to get a card, cards are ordered by days in those months, and
the info text says so. Kept over showing all-time drugs because an empty card
answers nothing, and a lifetime figure beside 12 bars is the same mismatch
this entry exists to remove.

## Today, v3 (2026-10-26)

Today was rebuilt from the v3 canvas (`docs/today-v3-handoff.md`, rows v3.3 and v3.4, hero B). It is a redesign of what shipped, not a new screen: the same components, restyled, plus four new blocks. One commit per section of the handoff. The how is in `docs/today-cards.md`; this is what changed and why.

- **Drawn hero art replaced the two JPEGs.** The photographs were composed for the dark page and read as a dark rectangle in light mode; the CSS filter on `.hero-artwork` was a stopgap and went with them. Two SVGs filled from `--color-ill-1` / `--color-ill-2` follow the theme by construction. The tokens are new in all three palettes; attack uses dark's values while that palette is redesigned.
- **"Attack-free for" is gone.** *(Reversed 2026-11-25, Sunny: the hero headline is now "X days attack-free", no detail line — the card's job is how long it has been since the last attack, not whether today has one. Kept below as the case against.)* It read as a score to keep, which §9.2 rules out. The hero now reads "Good evening / 4 days / since your last attack". The 2026-08-25 "no detail line" call is reversed because the line is no longer a date restating the headline.
- **The ongoing hero shows direction, not just numbers.** The headline is the elapsed time alone. A trajectory line answers "is it getting better", which the old now/peak pair couldn't. The detail line adds the side.
- **The attack mode button moved into the hero on Today only** (Sunny's call). The handoff proposed removing the floating pill everywhere; Sunny kept it on the other three tabs. The hero is no longer `isolate`, so the button can sit above the dim scrim like the floating pill did. It keeps `AttackModeIcon` rather than the prototype's moon (one symbol, one meaning).
- **Today's cards lost their border and moved to a 20px radius** (Sunny's call), so Today and Insights differ until Insights gets the same pass. This reverses the 2026-09-23 calls that gave Today's tiles and rows the Insights border.
- **The week strip came back to Today, conditionally, with filled circles.** It shows only when two or more **attacks** overlap the last seven days (Sunny's call: attacks, not days, though a 24h+ attack still marks both days on the strip). The filled circles **reverse the 2026-09-02 dots decision, on Today only** (Sunny's call). That decision held that rounded fills read as tappable; this card is static, and a diamond inside each migraine day keeps the state from resting on colour. Insights keeps its dots.
- **A two-hour check-in card.** It shows after a dose until a reading lands in the 1–4h window `medicationResponse` measures, using the same constants. Building it surfaced a **reminder bug**: `medCheckInDelay` re-timed from the last dose without asking whether that dose was already answered, so a reading logged in-app at 2h05m drew a 10-minute catch-up reminder asking the same question. It now returns the normal cadence once `doseCheckIn` reports "answered".
- **Today counts the last 30 days, not "this month".** A calendar month resets on the 1st whatever happened on the 31st. Insights keeps calendar months.
- **Medication is counted per class, against class limits.** The single "Medication days" tile summed every drug into one number with no threshold to read it against. It is now T / C / P bars (10 / 10 / 15), plus "Any of these" against ICHD-3 8.2.6's mixed-use 10 when two or more classes are in use. `MOH_DAYS_COMBINATION` and `MOH_DAYS_MIXED` joined the constants; `mohDaysFor` now uses the former. A drug with no type is named with a link to set one, rather than silently left out.
- **The second tile is attacks, not headache days** (Sunny's call). The prototype's headache tile would need a headache-day record the app doesn't have; recorded as a possible future piece rather than built.
- **Not built, by the handoff:** the post-attack "How do you feel now?" card (Phase 2), which needs a new `Attack` field and would share `ImpactPrompt`'s 24h window. Whether to merge the two is open.

**Verified** at 375px on a signed-out 5175 origin (5174 was signed in during this work): every section in dark; light mode for the hero, week card and check-in; attack mode toggling from the hero and staying above the scrim; the 150% text size; the acceptance cases as util calls (a lone midnight-spanning attack shows no week card; two triptans on one day add one triptan day; an answered dose gets no second reminder). **Not verified:** on a device, VoiceOver in practice (labels checked in the DOM only), and the art's look in a dark room at phone brightness.

**Working practice:** `migraine-app-verify` (5175, strictPort) was added to `.claude/launch.json` because 5174 is now signed in to the real account. The rule hasn't changed: check for an `sb-` key inside the same call as any seed.

## Settings and the nav, v3 (2026-10-26)

Built after Today v3 from the v3.1 prototype (`Lidd redesign explorations/lidd-v3.1-artboards.html`, the Settings screens and tab bar), with Sunny's answers on what the sketch left open.

- **The fourth tab is "Settings" with a gear** (Sunny's call), reversing 2026-08-25's "Profile, with a person". It is Lucide's `settings` cog. The prototype draws its gear as a dot with eight rays, which is the sun, already the theme switch's mark.
- **The bar takes the v3 look.** It has its own tone (a `color-mix` of `bg-base` and `bg-surface`, so no new token and attack mode follows), 22px marks, the active tab in accent plus semibold instead of a top rule, and a 58px FAB in the bar instead of raised on a ring.
- **The menu keeps the app's own rows**, regrouped as the v3 grouped list. Of the prototype's rows, "Empty & error states (preview)" and "Restart prototype" are prototype tools. The **Doctor report** is a feature of its own (report contents, PDF, sharing) and wasn't built here.
- **Accessibility became "Display & attack mode"**: theme and font as radio tiles (ring plus a radio mark, never colour alone), then switches.
- **Atkinson Hyperlegible Next as an opt-in face.** It was rejected as the *default* on 2026-08-18, never as an option, and the dossier's stack asks for it as an option. It's the variable "Next" cut because the original's 400/700 pair would slab every 500/600 label, the reason Lexend is variable. Downloaded with Sunny's OK from `@fontsource-variable/atkinson-hyperlegible-next` 5.3.0; only the Latin woff2 (34KB) and its OFL licence are in the repo, with no dependency added.
- **"Attack mode when I start an attack"**, off by default. Logging an attack that's still going turns attack mode on; a retrospective log doesn't.
- **"Use iPhone text size"** reads `-apple-system-body` (Apple WebKit only), scales iOS's 17px default to the app's 16px, and **clamps to the same 14–24px** the five steps cover. Dynamic Type's accessibility sizes reach 53px, and the 150% ceiling stays for the reason it was set. Re-read on every return to the foreground. Off Apple WebKit it stays 16px.
- **The medication editor follows** (same day): Quantity and Unit are radio chips rather than dropdowns, since six quantities and seven units fit on screen and a visible choice is one tap where a picker is three. Type is four badge tiles (T / C / P / –) where tapping the chosen one again clears it, the "not set" answer a radio group can't otherwise give. Inputs use a control ring, not a border. Required fields, More info and the guideline-only-as-placeholder rule are unchanged. Verified on 5175 in dark and light: adding an acute and a preventive medication, editing one, and clearing a type.

**Verified** at 375px on 5175, signed out: the menu, the Display page in dark and light, Atkinson loading and taking over the body face, the system-size switch falling back to 16px on desktop Chromium and restoring the chosen step when turned off, and auto attack mode turning on after logging an ongoing attack through the real wizard. **Not verified:** the text size against real Dynamic Type on a device, and Atkinson's look on device.

## Logs and attack detail, v3 (2026-10-26)

Rebuilt from the v3.1 artboards' Logs and Attack detail frames on Sunny's ask: "logs: length, peak, side, did it help".

- **The row carries exactly those four**, each in one place: length in the title, peak as the badge, side as the head (and in words), did it help as the subtitle. It reverses the 2026-08 row (duration plus time-weighted average as the headline, medication and symptom chips, impact, a sparkline). That row was being read rather than scanned, and it never said whether the treatment worked, which is the most actionable fact about acute treatment.
- **"Did it help" uses the one two-hour rule.** `followUpReading` and `doseHelped` were lifted out of `medicationResponse` so Insights, Today's check-in and the row can't disagree. It takes the first dose of each drug, because the trial endpoint is about that dose; a later dose is usually the answer to the first not working. A missing reading is said as missing, never as "didn't help", which would be a claim about the drug the diary can't support.
- **The badge is neutral, not severity-coloured**, as in the design; the number carries the value. This departs from the shared-ramp rule on the old row.
- **Date headers only while the sort is by date.** Under severity, length or impact, headers would scatter, so the row carries its own date instead.
- **Attack detail keeps Delete in the top bar and its X**, though the v3.1 frame has a back arrow and a Delete button in the body. The X is the bottom-sheet contrast this app keeps, and Delete away from the footer is the mis-tap rule. The breakdown and timeline stay below the new cards, since the design's frame has no equivalent and dropping them would hide the readings.

**Verified** at 375px on 5175, signed out: all four verdicts on seeded attacks, date headers (Today, Yesterday, dates), and the detail sheet's cards. **Not verified:** on a device; a medication's class badge on the detail sheet (5175 had no library at the time, so it showed the form icon).

## The v3 redesign folder, and building to it (2026-10-26)

**`docs/redesign-v3/index.html` is the redesign's source of truth** (screens in `screens/`, the interactive prototype in `prototype/`), on Sunny's instruction. The Logs and medication screens had first been built from the older v3.1 artboards and didn't match; they were rebuilt from this folder the same day. It supersedes the v3.1 artboards and `docs/today-v3-handoff.md` where they disagree.

- **The floating attack mode pill is gone from every tab** (Sunny's call), reversing the earlier "Today only" answer. Attack mode lives in Today's hero, the first-run top bar, and Settings → Display & attack mode. `useScrollCollapse` went with it, and the bottom reserve is 7rem on every tab.
- **My medications and the editor follow v3.9.** The kind was briefly an editable switch (For an attack / Every day); see the next section. Form tiles set the unit, one dose is a stepper, Type is five tiles, and the limits fold into one optional card that is never pre-filled. Only a name and a strength are required, where the old editor needed four fields, two of them dropdowns that started empty.
- **Gepant added as a type** (Sunny's call; the design's own note flagged it). Gepants have no medication-overuse guideline, so a G medicine sits in no T/C/P bar and draws no default warning. `mohDaysFor` now returns `null` for it unless the user entered their own monthly limit, and every caller handles that.
- **Logs and attack detail follow v3.10.** Each row has duration, a shaded peak, the side, the date, a type badge per drug with helped / didn't help / no reading, and the ICHD symptoms. The detail sheet has tiles, a pain chart with lettered dose lines, a card per drug with its two-hour outcome, where it hurt, symptoms, the last three updates, and impact. The detail is now a drill-down: it enters from the right behind a back chevron, with a bin in the header.
- **Departures from the design, each for a recorded rule:**
  - An area missing from the last update shows "–" (*not recorded*), not "gone": the update wizard starts blank, so the app can't tell "it stopped" from "only the worst was logged".
  - The peak shade is capped at 40% sage, so its number holds at least 4.59:1 in all three themes.
  - "Max in one go" survives only where a value is already stored.
  - Delete has a confirmation but no Undo yet.
  - The attack mode mark stays the arcs, not the prototype's moon.
- **Not built from these sections:** the Logs overlap/merge banner, onboarding's one-dose step, Undo toasts, and the zone display names ("Behind left eye"). The app still prints its stored zone names ("Eye left").

**Verified** at 375px on 5175, signed out: the pill on no tab but Today, the medication list and both editor states, a save round-trip, the Logs rows with all four verdicts, and the detail sheet for a helped, a no-change, an ongoing and an untreated attack. **Not verified:** on a device, light mode for the new Logs and detail screens (only contrast was computed), and VoiceOver beyond the labels in the DOM.

## "Every day" removed from My medications (2026-10-26)

On Sunny's instruction: the *Every day* list, its *Add a daily medication* button, the editor's *For an attack / Every day* switch and the preventive *Started* field are gone. Every new medication is `acute`.

- **Nothing stored is deleted.** `kind: 'preventive'` stays in the type and in the data, so a preventive saved before this keeps its row in `hd_medications` and in Supabase. It's just not shown on the page. It was never offered in the wizard, so logging is unchanged.
- **Insights' Preventives section went too** (Sunny, same day), with `preventiveEffect` and its constants in `stats.ts`. Nothing new could feed it, and a section fed only by entries the app no longer offers would be a dead end. Its rules are kept in CLAUDE.md's Medications section in case preventives come back.

**Verified** at 375px on 5175, signed out, with one acute and one preventive seeded: the page lists only the acute one, and the editor opens on Name with no switch. Seed cleared afterwards.

## Flow 1 restructure, FAB menu, and reminders moved to Settings (2026-10-28)

From June's design session redrawing Flow 1 (log-attack-now) against her own hand-drawn mocks, converging on one merged "Final Flow" through four rounds of feedback. This entry is the build spec coming out of that session — **built 2026-10-28**, along with the 2a/2b deltas in the entry after next; CLAUDE.md has what shipped. Two things went slightly past the letter of it, both recorded there: the dose-time row also offers **"When it started"** (otherwise a past attack, whose relative presets all fall outside it, would have only "Pick a time" — and a dose at onset is the old default and the most useful answer), and presets are bounded by the attack's **end** as well as its start. Claude Code should read this before touching `LogForm.tsx`, `BottomNav.tsx`, `HomeCard.tsx`, `OngoingAttackBanner.tsx`, `AttackModePill.tsx`, `MedicationInput.tsx`, or `ProfileView.tsx`.

**Terminology: "attack", not "headache" or "it's over".** The session's own FAB-menu copy draft read "Log a headache now" / "Add a past headache" / "it's over" — which contradicts both June's own stated call in the same message ("attack seems the most neutral and allows for all data to be collected") and the existing rule in CLAUDE.md's Tone and copy section (attack = episode, migraine = the condition measured in days; nothing in the data model is a "headache"). The Siri-register exception ("log a migraine" spoken, "Log an attack" written) doesn't extend here — that split works because voice and UI are different surfaces; a FAB menu and the screen it opens are the same surface one tap apart, so a second vocabulary right next to the first reads as drift, not warmth. **Decision: every new string uses "attack"** — "Log an attack", "Add a past attack", "Add an update", "End attack" (not "it's over", for the same reason — it would be a fourth label for an action three places already call "End attack").

**Flow 1 steps, new order:**
1. **When** — already its own step 1 in the shipped wizard (`startMode`), so this is a refinement, not a rebuild. Add two presets so the row reads Just now / 30 min ago / 1 h ago / 2 h ago / Pick a time (currently only Just now / 1 hour ago / Other). Change the preset row from `aria-pressed` toggle buttons to a proper single-select: `role="radiogroup"` on the row, `role="radio"` + `aria-checked` per chip, with the `.rdot` ring-dot indicator established in the design session — the same fix item 3 below needs, and worth doing once, shared. "Woke up with migraine" stays an independent toggle (it already is, structurally — `wokeWithMigraine` is a separate boolean, not folded into `startMode` — this was the thing June was redrawing in the mock and the shipped app already has it right). Keep it as a `role="group"`/`aria-pressed` checkbox-style chip, not a radio.
2. **Pain areas ("Where & how bad")** — unchanged in structure; the required-field asterisk + "Required — everything after this step is optional" convention is already shipped.
3. **Medication ("Taken anything")** — **fix a real bug, not just a design one**: `MedicationInput`'s chip row uses `aria-pressed` for a selection that is in fact single-choice (`selected?.name === med.name`), identical to the visual/semantic treatment relief methods and symptoms use for genuine multi-select. This is exactly the inconsistency June caught comparing her mock against mine. Switch the medication row to `role="radiogroup"`/`role="radio"`/`aria-checked` with `.rdot`, matching item 1.
   **New sub-feature: a conditional dose-time card.** When a medication (not "Nothing yet") is picked, reveal "When did you take it?" with its own small preset row (Just now / 30 min ago / 1 h ago / Pick a time) and a hint that it resets the next check-in to 2h from that time. **This needs real plumbing, not just UI** — `Snapshot.medication` carries no time of its own; dose time is currently always the snapshot's own `time`. The existing precedent for a dose at a different moment than the surrounding reading is in voice parsing: "every dose is its own reading... `LogForm` turns each timed dose into its own snapshot." Build the new dose-time card the same way — picking anything but "Just now" creates an **additional, earlier snapshot** carrying just that medication, rather than inventing a new field on `Snapshot.medication`. Verify against `medCheckInDelay`/`checkDose` in `src/utils/medGuardrails.ts` before wiring this in, since those read `lastDoseAt` off whichever snapshot the dose landed on.

   **The dose-time options must be bounded by the attack's own start time — a dose cannot precede the attack it treats** (June's instruction). If the attack is recorded as started 1 hour ago, "2 h ago" (were it offered) or any preset earlier than the attack's own start has to be hidden or disabled from the dose-time row, not just offered and left for the user to pick something nonsensical. This means `MedicationInput` needs the attack's own start time (or minutes-ago) passed in as a prop so it can filter its preset list against it; for "Pick a time", clamp the `DateTimeField`'s `min` to the attack start, the same clamping pattern `QuickUpdateForm` already uses (its update-time picker is bounded to the last snapshot's time as `min`). This applies however the attack's own start was set — a fixed preset or a manually picked time — so filter against the resolved start timestamp, not the preset label.
4. **"Anything else"** — merge Relief methods into the Symptoms step (two labelled `ChipSelector` sections, "Symptoms — pick any" then "Relief methods — pick any", both multi-select/checkmark). This is the fix for round 3's "veeeery busy" feedback on the medication step, where Relief methods first got moved off of it — the net result for the shipped step order is one fewer step, not two unchanged ones in a new place.
5. **Triggers — kept.** Checked against the actual code rather than assumed: Triggers are **not** collected in `EndAttackDialog` (that dialog only ever asked for end time, even before the 2026-08-19 impact removal) — June's recollection was pointing at a real fallback, just the wrong screen. The real fallback is `AttackDetail`'s **Edit details** (`EditDetailsView`), which already edits `triggers` on an existing attack, ongoing or ended, independent of the wizard. Since no instruction was given to cut Triggers from Flow 1 (only a question about where else it lives), it stays as a step — Edit details is the safety net if it's ever cut later, not a reason to cut it now.

   **There is a related but separate thing in the v3.10 prototype** (`docs/redesign-v3/prototype/V310Prototype.dc.html`), worth naming so it doesn't get confused with the above: a redrawn two-step End-attack flow ("When did it end?" + "How do you feel now?" on step 1, "Anything different the day before?" — Short sleep / Stressful / Missed meal / Alcohol / Period / Weather — plus a "Sleep last night: [5h 10m]" readout on step 2, then Save attack / Skip and save). It writes to a **new `factors` field, not `Attack.triggers`** — a different, overlapping-but-distinct vocabulary (the prototype's own mock data stores it as a comma-joined string, e.g. `'Stressful, short sleep'`). It also feeds a **pattern-insight screen** further into the prototype (`factorCounts`: "Short sleep: before 4 of 10 attacks (40%)") that is exactly the kind of correlation claim the regulatory entry below is about — if this is ever built, that screen needs the same "a personal pattern, not a definite cause" treatment the research dossier's own worked example uses, and the prototype's existing info-tooltip copy on this screen ("For your own patterns over time. Not a cause.") already gets that right, so carry it over rather than rewriting it. **None of this is built, and unlike most of `docs/redesign-v3/index.html`'s other sections, the End-attack flow has no built/agreed/on-hold status tag at all** — "How do you feel now?" is explicitly flagged elsewhere in the same doc as "phase 2 and not agreed yet," but the rest of this two-step flow was never audited one way or the other. **Out of scope for this pass** — it's a redesign of ending an attack, not of Flow 1, and it hasn't been through the kind of review Flow 1 just went through. Flagging it here as a known next candidate, not folding it into the prompt below.
6. **Note — removed, from both wizards.** June's own usage: "in my test app I never used the notes" — cut from `LogForm`'s Flow 1 step and from `QuickUpdateForm`'s step 6 (`QuickUpdateForm.tsx`'s `STEP_LABELS`/`STEP_SUBHEADS`/`TOTAL_STEPS` all reference it directly). **The `note: string | null` field on `Snapshot` stays in the type** — this is a UI removal, not a data-model one: old notes already logged must keep rendering in `AttackDetail`'s timeline (`SnapshotRow`'s `NOTE:` section), the same "never orphan what's already stored" rule the pain-area rename and the preventive-removal both followed.
7. **Reminders — removed as a step.** See below.

Net effect: `LogForm.tsx`'s step count drops to a flat **5** for every attack (ongoing or past) — When, Pain areas, Medication, Anything else, Triggers — once Note and Reminders (the only things that varied or padded the count) are both gone, replacing the `endMode === 'ongoing' ? 8 : 7` branch entirely. `QuickUpdateForm.tsx`'s `TOTAL_STEPS` drops from 6 to **5** the same way (Update time, Pain areas, Medication, Relief methods, Symptoms) — its own Relief/Symptoms merge was never asked for and stays out of scope here, only Note goes.

**FAB becomes a two-item menu, not a direct tap.** `BottomNav`'s FAB currently fires `onAdd` straight into `LogForm` or `QuickUpdateForm` depending on `ongoingAttack`. New behaviour:
- **No attack ongoing:** "Log an attack" (opens `LogForm`, `endMode` defaulting to `'ongoing'` as today) / "Add a past attack" (opens the *same* `LogForm`, `endMode` defaulting to `'manual'` and auto-opening the date picker — `form.endMode === 'manual'` already triggers `endInputRef.current?.open()`, so this is a default-value change plus reusing existing auto-open wiring, not a new flow). **June's original spec had a separate, more detailed Flow 3** (day/start/end as approximate-or-exact, "at its worst" snapshot, did-it-help y/a-bit/no, last-two-days context) drafted in a design canvas, but it never went through the same convergence rounds Flow 1 did — it's a first draft, not a signed-off final screen set. Scope it out of this pass; launching `LogForm` in past-mode is the pragmatic v1 for "Add a past attack", and Flow 3's bespoke shape is a separate, later piece of work.
- **Attack ongoing:** "Add an update" (opens `QuickUpdateForm`, as today) / "End attack" (opens `EndAttackDialog`, as today — was previously only reachable via the hero's own button). **"Add a past attack" is deliberately not offered here** (June's call): someone mid-attack shouldn't have to think about a different, past episode — that can wait. The ongoing menu only ever shows the two actions that bear on the attack already happening.
- This needs a new small anchored menu component (no existing popover pattern in the app to reuse — `Sheet`/`ConfirmDialog` are both full-overlay, heavier than this needs). Build it with the `lidd-ui` skill loaded first. `BottomNav`'s `addLabel` prop stops describing a single action once the FAB opens a menu instead of firing one directly — rework its accessible name accordingly (something like a static "Log or update an attack" works for a `aria-haspopup="menu"` trigger; don't try to keep a single dynamic string accurate for two menu items).

**`OngoingAttackBanner` gets its "Add an update" button back, alongside "End attack".** This **reverses the 2026-10-26 call** recorded in the component's own comment ("Add update used to sit here as the primary... two solid-accent targets in one viewport... Ending an attack is the thing the nav can't express, so it is what stays"). That reasoning held while the FAB was a single direct tap to "Add update" — once the FAB opens a menu, tapping it to add an update costs an extra tap (open menu, then pick), so the card's own shortcut earns its place back. This was also June's original spec from the first message of the whole session: "Ongoing-attack card keeps its own 'Add update' and 'End attack' buttons alongside the + menu, deliberately duplicated — the card is the fast path, the + menu is the consistent one." Both buttons `btn-secondary btn-compact`, side by side — neither is promoted to solid accent; that reasoning (the FAB owns the one accent target on Today) still holds.

**Attack mode button: moved to the hero's top-left corner, icon only, no visible label.** `HomeCard`'s `topAction` is `absolute right-4` — change to `left-4`. `AttackModePill` currently renders a pill (`rounded-full px-3.5` with icon + `<span>{label}</span>`) — change the off/on states to a plain circular icon button (`h-11 w-11 rounded-full`, centred `AttackModeIcon`, no visible text), keeping `aria-label`/`aria-pressed` so the control stays named for a screen reader even with nothing printed. Apply the same icon-only treatment to the `TopBar` control-slot instance (the first-run state, before any hero exists) for consistency — that one doesn't need to move corners, its position inside `TopBar` is a different layout. **This only touches placement and the label — not a redesign of what attack mode looks or does once it's on.** `docs/redesign-v3/index.html` flags attack mode's on-state look as "exploration only... June is redesigning this separately, do not build" and says the only built part is the button's position in the hero; this change updates that built part (position, and now the label) and leaves the on-state tint (`bg-accent/20`) untouched.

**Reminders move from the wizard to Settings.** Drop `LogForm.tsx`'s step 8 entirely — no more `NotificationSettings` inside the wizard, no more `'Reminders'` in `STEP_SUBHEADS`. Add a new row to `ProfileView.tsx`'s second `MENU_GROUPS` array (alongside Display & attack mode / Account & sync / Data) — "Reminders", opening a new `ProfileSubPage` that renders the *same* `NotificationSettings` component, wired to `defaultNotifConfig` / `setDefaultNotifConfig` from `useUserPrefs` — both already exist and already back `hd_notification_default`, so this is a relocation of an existing control, not new state. Every new attack keeps using whatever that default is at the moment it's logged, same as today (`LogForm`'s `defaults` prop already is this value). **This does drop per-attack reminder overrides** (today a specific attack's reminders can differ from the saved default, chosen per-log) — **confirmed acceptable by June, who never used a per-attack override in her own use of the app.** No fallback needed; if it's ever wanted back, `AttackDetail`'s "+ Add details" is the natural place, not the wizard.

## Regulatory flag: interpretive copy and MDR risk, for public launch (2026-10-28)

Not legal advice — flagging a direction to be careful about, not a ruling. [Likely], not [Certain]: the EU's Medical Device Regulation (MDR) scope question for software turns on *intended purpose*, specifically whether the app provides information used for diagnosis, prevention, monitoring, prediction, prognosis, treatment or alleviation of a disease. A tool that **records and displays** what the user entered is almost certainly outside that (it's a diary). A tool that **interprets** the data on the user's behalf — draws a conclusion, flags a risk, predicts an outcome — moves toward "software as a medical device" territory, which brings CE marking, a quality management system, and clinical evidence obligations that a single-developer personal-use app doesn't currently carry and that this repo has never scoped for.

The line in practice, concretely: **"Medication days this month: 9" is a report** — a count of what was entered, against a number the user can look up themselves. **"You're at risk of medication-overuse headache" is advice** — the app has concluded something about the user's health and told them. The gap between those two sentences is most of the gap between "diary" and "device."

**The app already mostly gets this right, and the existing rule in CLAUDE.md is the right one for this reason too, not only for tone.** `MedicationInsights`' wording states the count and the ICHD threshold and stops — "worth raising with your doctor rather than acting on alone" — which is a report plus a pointer to a professional, not a conclusion. The dossier's own §9.3/§9.4 rules ("supportive, not diagnostic... the app observes and reflects, it never tells someone what's wrong") were written for tone and happen to be exactly the regulatory-safe pattern too. Worth naming explicitly as a second reason to hold that line, not just a style preference that could get traded away under time pressure.

**Two places this needs watching going forward, not fixing now:**
- **Any future "insight" or correlation feature** (the dossier's own worked example: "On days you logged poor sleep, you were more likely to record a migraine. This is a personal pattern, not a definite cause.") has to keep that second sentence, or something doing its job. Stating a correlation as a bare fact reads as the app telling the user what causes their migraines — a conclusion the app isn't positioned to draw and shouldn't claim to.
- **The new Flow 1 restructure and the reminders move to Settings** (previous entry) introduce new user-facing copy (dose-time hints, a reminders settings page). None of it is interpretive by nature, but it's worth a pass against the do/don't table in dossier §9.4 before shipping, same as any other new string.

This only matters if/when Lidd goes beyond personal use — flagged now because it's cheaper to keep writing reports-not-conclusions by habit than to retrofit it later.

## Flows 2a, 2b, and 3 checked against the Flow 1 benchmark (2026-10-28)

Same exercise as the Flow 1 entry above, same day: read the actual shipped code for QuickUpdateForm (2a) and EndAttackDialog (2b), and compared Flow 3's own spec (never built — see below) against the conventions Flow 1 just converged on. The point of "benchmark" here is specific: single-select uses `role="radiogroup"`/`role="radio"`/`aria-checked`, multi-select uses `role="group"`/`aria-pressed`, a time or date bound by another moment in the same attack is clamped rather than just offered, "attack" is the only noun, and a step that can wait until the user chooses to look is optional with a stated reason, not just missing a required mark.

### 2a — Add an update (`QuickUpdateForm.tsx`)

**Mostly already matches, because it shares components with Flow 1.** It uses the same `MedicationInput` as `LogForm`, so the radio-vs-checkbox fix specified for Flow 1 step 2 fixes this flow too, automatically, by fixing one file. Same for the pain-areas required mark and the blank-form `ConfirmDialog` — both already correct and already shared.

**Two real deltas, both following directly from "the other flows should follow similar patterns":**
- **Merge Relief methods into Symptoms here too.** `QuickUpdateForm.tsx` calls `ChipSelector` for reliefs and symptoms as two separate steps (lines 356 and 363) — this is the identical "busy screen" shape Flow 1 had before round 3's feedback, just not yet fixed here. This reverses the "out of scope, not asked for" call in the first Flow 1 entry above — that call was made before this instruction to treat Flow 1 as the house pattern for the other flows, not after.
- **Drop the Note step**, per the same instruction already given for both wizards (see the Flow 1 entry) — this file's own `STEP_LABELS` still lists it.

Net: `TOTAL_STEPS` goes from 6 to **4** — Update time, Pain areas, Medication, Anything else (symptoms + relief) — once both land, not 5 as estimated in the first pass (which only accounted for dropping Note).

### 2b — End attack (`EndAttackDialog.tsx`)

**The shipped dialog is simple and has the same ARIA bug the rest of this audit keeps finding.** "Just now" / "Earlier" are mutually exclusive (`mode: 'now' | 'manual'`) but use `aria-pressed` on both buttons — identical in kind to the Medication chip bug and the old When-step preset bug, just a third place it was written the same way. Fix: `role="radiogroup"` on the pair, `role="radio"`/`aria-checked` per button, matching the pattern now established everywhere else.

**One thing already right and worth citing as the precedent for the medication dose-time bounding spec'd in the Flow 1 entry**: the end-time `DateTimeField` already clamps `min` to the attack's last snapshot time, with "Must be after {time}" stated under it, and `confirm()` clamps again on submit in case the picker's minute precision rounds under the true sub-minute minimum. This is exactly the shape the medication dose-time card needs against the attack's start — not a new idea, a second application of one already shipped here.

**The factors/day-before screen stays out of scope**, per the previous entry — nothing above changes that call; this dialog remains the single "when did it end" question it was deliberately narrowed to on 2026-08-19, for the reasons recorded then (a form in an alert's shell, a judgement forced into the same breath as closing the attack down).

### 3 — Add a past attack

**There is no shipped code to audit — Flow 3 was never built**, so this is a comparison of June's original spec against where this project landed, not a code read. The spec (day, start and end as approximate-or-exact, woke up with it, a precision flag; where and how bad at its worst as one snapshot; medication taken and roughly when, did it help — yes/a bit/no; pain quality, symptoms, visual changes on one screen; impact, last two days, note) drove a first-draft screen set in a design canvas that never went through the convergence rounds Flow 1 did (see the first Flow 1 entry's scoping call: launch `LogForm` in past-mode as v1, not a dedicated flow).

**Checked that call against the spec in more detail, and most of it holds up once Flow 1's restructure lands:**
- Start **and** end time are already both captured on `LogForm`'s step 1 via `endMode` (`'ongoing' | 'just_now' | 'manual'`) — a past attack already states when it ended, not just when it started.
- "Pain quality" (throbbing/pressing/stabbing in the original spec) isn't a separate field anywhere in the data model — `Throbbing` is already one of `DEFAULT_SYMPTOMS`, so this was folded into Symptoms rather than given its own screen. Not a gap; a different shape than spec'd, already shipped that way for every flow.
- Where/how-bad "at its worst, one snapshot" is just `LogForm`'s existing single Pain-areas reading — a past attack logged in one sitting only has one reading to give.

**Resolved, same day, on June's own observation**: "did it help" is the same question the 2-hour check-in already asks — the live mechanism just has real elapsed time to answer it with, where a backfilled attack doesn't. **The fix is not a new "did it help: yes / a bit / no" field.** It's an optional "...and about 2 hours after?" severity prompt, right after the dose-time card, reusing the existing 0–10 severity control — answering it creates a second snapshot at dose-time + 2h, which is exactly what `doseHelped`/`followUpReading` (`src/utils/medGuardrails.ts`, `stats.ts`) already reads to compute "helped" for a live attack. Same code path both ways; no new concept, no new field. This is also the regulatorily cleaner shape per the entry above — a severity number is a report, a self-rendered "helped/didn't" verdict is closer to a conclusion, even though both are self-reported.

Two conditions on when it shows: **only when the attack isn't ongoing** (`endMode !== 'ongoing'` — a live attack keeps getting only the computed answer, never asked directly), and **only when dose-time + 2h actually falls before the attack's own recorded end** (or before now, if the end is still being set in the same step). If it doesn't — e.g. backfilling an attack that ended 90 minutes after the dose — there's no honest 2-hour mark to ask about, so the prompt is silently skipped rather than shown and explained away.

## Phase 7, step 1: Lidd's theme file, the old-name mapping, the contrast check (2026-11-16)

Built against the package's throwaway integration branch `lidd-phase7-integration` (`contrast-app-modes` + `font-weight-roles`, never pushed, never to `main`). Nothing in a screen changed.

- **`src/theme.css`** gives a value to every package colour role in dark, light and attack, and `color-scheme` in each (dark `dark`, light `light`, attack `dark`). The old `html { color-scheme: dark }` rule is gone, so there is one place. Dark sits under `:root, :root[data-theme='dark']` so the package's more specific dark block can never override it. Light and attack are written `:root[data-theme='light']` / `:root[data-theme='attack']`, not the bare `[data-theme]` form, because the contrast check only reads the `:root` form.
- **The map (plan section 3), as built:** `surface` = bg-base, `surface-raised` = bg-surface, `content` / `content-muted` = text-primary / text-secondary, `accent` and `focus` = accent, `on-accent` = bg-base, `selected` = accent at 20% over bg-surface as an opaque colour (`#383d35` dark, `#cdcec2` light, `#31382d` attack), `on-selected` = accent-light, `line` = border-control, `divider` = bg-border, `error` = severity-high (a separate value, not a reference), `on-error` = bg-base, `scrim` = black 45% (dark and attack), the text colour at 40% (light). The scrim is not a contrast pair; the light value is mine, not the plan's.
- **Font weights:** the linked package folder did not have the roles. The integration branch does. Lidd sets control 500, heading 500, title 700 (its buttons and sheet titles are `font-medium`, the Top bar title `font-bold`). Control and heading are the same number in Lidd; the package keeps two roles.
- **The mapping block** is in `index.css`'s `@theme`: bg-base, bg-surface, bg-border, border-control, text-primary, text-secondary, accent-light, and the two button-secondary tokens are `var(--role)`. **Decided per call site:** `bg-raised` and `bg-elevated` are not mapped (Lidd has four surface tones, the package two; no role carries their value) and stay Lidd-only. `bg-raised` is not replaced by `selected` anywhere: a selected chip is `bg-accent/20`, an alpha, which is another thing than the card-on-card tone. `accent-light` points at `on-selected`, so its hex lives once.
- **Contrast:** `npm run contrast` (mode table in `src/contrast.json`) passes in all three modes with no value changed from Lidd's. `docs/palette.md` needs no edit.
- **Not imported:** the package's `utilities.css` (its `tap-44-y` is `--spacing-target`-based and scales with text; Lidd's is a fixed 44px and keeps serving package components until Chip is adopted).
- **Comparison with the baseline** (`.phase3-screens/phase7-before`, 313 shots, and `phase7-xs-before`, 120): every compared screen is pixel-identical. Note for later runs: this worktree needs `.env.local` (linked, ignored by git) or the Settings page has no Account row and differs.

## Phase 7, screen 1: Settings menu and Display & attack mode (2026-11-16)

**The plan's list was wrong and is corrected** (plan-phase-7, row 187): screen 1 is **Switch and List row only**. Lidd's `TextScaleControl` is used only in `LogForm` and `QuickUpdateForm` headers (screen 9), and Lidd's `SegmentedControl` only in the Insights period control in the Top bar (screen 6, with Top bar on screen 3). Neither is on the Display page. The Display page's own five-step text-size picker (an "A" at each size over an XS to XL label) is neither package component: the package Segmented control carries a label only, and the package Text-size control is a stepper. **It stays Lidd's and is a recorded gap**, not a screen: the choice (a package change, a stepper in its place, or Lidd keeps the picker) is open.

**What changed:** the Settings menu rows are a package `List` of `ListRow`s (leading icon, "Due" as the row's value, chevron); the three switch rows on Display are `List` > bare `ListRow` > `Switch`. Lidd's `SwitchRow` and `SwitchTrack` are deleted. `SettingsGroup` and `Chevron` stay in `settingsUi.tsx` because My medications (screen 8) still uses them. `OptionTile` stays (no package tile).

**Intended differences** (to be approved by June when she sees them): rows are 44px, not 56px; row label 17px, not 16px; the leading icon 24px, not 20px; the chevron is the package's; a group's corners are 20px (`radius-card`), not 16px; the switch is 48x28 with an outlined off state, not 44x24 with a solid one; pressed tint instead of hover tint.

**Open gaps, not fixed and not accepted (reviewer items 111 to 118: build on the package as it is, no Lidd-local workaround):**
1. **The List card is drawn in `surface`.** In Lidd that is the page colour, so on the Settings tab the card is no lighter than the page and shows only as an outline, and on the Display sub-page (a `bg-surface` sheet) it is darker than the sheet where Lidd's was lighter. Lidd's own groups are lighter cards. A package change (a raised fill for the card) or an accepted difference.
2. **The Switch has no hint line.** The two hints on Display ("Turns it on as soon as you log an attack that's still going.", "Follows the size set in your iPhone's settings, from XS to XL.") are passed as a block `span` inside the Switch's children, which is what the package API allows. They are read as part of the switch's name, as before. A hint prop, or an accepted limit.
3. The text-size picker (above).

**Font weights:** `OptionTile`'s `font-semibold` (selected tile) is emphasis on a Lidd-only control, not a control, heading or title role, so it **stays Lidd-local** at 600. The `font-bold` at `ProfileView.tsx:269` is the "7" in the live preview card, a headline numeral (bold is reserved for those in Lidd), so it also stays Lidd-local.

**Scrim, for before screen 3:** the theme's scrim is black at 45% (dark, attack) and the text colour at 40% (light). Lidd's Sheet and dialogs draw `bg-base` at 70%. Fix the theme value before screen 3 and check the light one. The Swift picker's 45% is not changed.

## Phase 7, screen 2: Settings > Reminders (2026-11-16)

`NotificationSettings` is a package `List` > bare `ListRow` > `Switch` for Enable reminders, then two `ChipGroup type="one"` rows (Timing, Interval) of package `Chip`s. The card Lidd drew around the whole control (`bg-raised/60` with a border) is gone: the List is the card for the switch, and the chips sit on the sheet. `ChipCheck` and `chipClass` are not used here any more; they stay for the screens that still use them.

**Intended differences:** the chips hug their label instead of filling the row, each carries the package's radio mark in place of the check, one height (32px at 100%, 44px hit area kept at every size) and one gap; the Enable reminders row is a List card with the 48x28 switch; the labels are 17px. Selected state, the stored `hd_notification_default` values and toggling were checked by hand in Chromium at the smallest and the 150% text size (Fixed, 2h and the switch write the expected config; the Display attack mode switch sets `data-theme="attack"`).

**The same two open gaps as screen 1 apply here** (the List card is drawn in `surface`, which is the page colour in Lidd, so it reads as an outline on this `bg-surface` sheet; no hint line on the Switch, which this screen does not need).

## Phase 7, screens 1 and 2: review items 123 to 127 (2026-11-16)

**Switch hint line is a temporary workaround, not a fix.** The package `Switch` has no hint slot, so the two hints on Display & attack mode (and "Use iPhone text size") are a block `span` passed as the Switch's children. The package allows children, but it puts them inside the control's label, so **VoiceOver reads the hint as part of the switch's name** ("Attack mode when I start an attack, Turns it on as soon as you log an attack that's still going"), where Lidd's old row announced it separately. Open gap, to be settled by a package change (`switch-hint`, cut from package `main`) or by accepting it. Not decided.

**List card colour, open gap.** The page now shows two card styles side by side: package `List` cards drawn in `surface` (darker than the sheet) and Lidd's own tiles and the Preview card in `bg-raised` (lighter). Package change (`list-card-surface`, cut from package `main`) or accept. Not decided.

**Text-size picker, open gap.** The five-step picker stays Lidd's. The only open question is whether a package component is wanted for it; otherwise it stays Lidd's.

**Intended difference added: the switch shape.** 48x28 with an outlined off state, where Lidd's was 44x24 with a solid off track. The contrast script checks tokens, not the drawing, so the off switch has to be looked at on the phone. Not checked on the phone.

**Pressed tint** replaces the hover tint on List rows. No recording was made; it is dropped from the list June approves rather than shown from a still image.

## Phase 7, row 0: AppRoot mounted, Lidd's own frame code removed (2026-11-16)

`App` now renders inside the package `AppRoot` (package `lidd-phase7-integration`, `01966af`, local only). In the same commit `src/hooks/useViewportHeight.ts` is deleted, the `translateY(var(--app-offset))` on App's root is gone, and that root is `height: 100%` of AppRoot's frame; Lidd's `Sheet` panel was the one other reader of `--app-height` and is `100%` too. Nothing else read `--app-height` or `--app-offset` in `src/` (the other hits are comments in `index.css` and prose in `docs/viewport-architecture.md` and `CLAUDE.md`, left as they are; `CLAUDE.md`'s Known limit untouched). Lidd has no toast layer, so `ToastHost` is unused. Pixel diff of all 433 baseline shots against the pre-change run: zero.

**Lost with the hook, not replaced:** the `window.screen` fallback for the cold-PWA-relaunch short viewport (`docs/viewport-architecture.md`). `AppRoot` measures a `100dvh` probe and has no such fallback. Not checked on a device. **Not checked on the phone at all**: keyboard behaviour, and whether `visualViewport.offsetTop` is above 0 at rest in the native shell (the translucent status bar case), which would translate the frame at rest.

## Phase 7: scrim role reproduces Lidd's veil (2026-11-16)

`--color-scrim` in `theme.css` is now `color-mix(in oklab, var(--color-surface) 70%, transparent)` in dark, light and attack: exactly what `bg-bg-base/70` draws behind Lidd's Sheet, `ConfirmDialog` and `EndAttackDialog`. The package's 45% black stays with the Swift date picker only. **Light changes visibly if a package component draws it**: the package's light scrim was the text colour at 40% (a dark veil over a light page); Lidd's veil in light has always been the light page colour at 70%, so the role now matches Lidd, not the package default. Nothing in Lidd reads the role yet (Lidd's own Sheet and dialogs still use `bg-base/70`), so no Lidd screen changes today. A hex alpha (`b3` = 0.702) was tried first and moved 13,154 pixels behind a dialog in dark; color-mix is the same expression Tailwind writes, so the alpha is exactly 0.7.

## Phase 7: June's answers to the screens 1 and 2 review sheet (2026-11-16)

These close the three open gaps and the intended-differences list from the entries above. Her words are quoted; anything else here is a note by the builder.

- **List card colour.** She first asked: "in this context what is a package?" Her answer: **"Accept the difference"**. The package `List` card stays drawn in `surface`, next to Lidd's lighter tiles and Preview card. No package change (`list-card-surface` is not started).
- **Switch hint.** She listened to VoiceOver read the Display page row: "Attack mode when I start an attack turns it on as soon you log an attack thats still going switch button off double tap to toggle setting". Her choice: **"Accept it as read now"**. So the hint inside the Switch's children is **accepted, not temporary**; the earlier entry that calls it a temporary workaround is superseded. No package change (`switch-hint` is not started). VoiceOver still reads the hint as part of the switch's name, which is what she heard.
- **Off switch on the phone, Display & attack mode** (the 48x28 outlined off state; the contrast script checks tokens, not the drawing): dark **"Yes"**, light **"Yes"**, attack **"Yes"**.
- **Text-size picker.** **"Add to the kit"**. The package session handles it; until it exists the picker stays Lidd's.
- **Keyboard plugin.** **"Take the plugin"**. Her words: "a close button needs to be available in the plug if the keboard does not close when tapping outside of it", and **"lets go with native"** (the plugin's `resize: 'native'`). Requirement below; nothing is built.

### Requirement: the keyboard plugin (not built, waiting for June's go-ahead)

For the history, Lidd's own record (the "accessory-bar wrong turn" entry above) says `@capacitor/keyboard` came out because it **did not fix the date picker's Reset button and check**, which live inside the picker's own popover. That is a different job from this one; this is not a reversal of that finding.

What Lidd needs:
1. The `@capacitor/keyboard` dependency, with `resize: 'native'` set in `capacitor.config.ts` (`plugins.Keyboard.resize`), and the shell change that goes with it. **[Superseded 2026-11-16: the setting is now `'none'`; see "Keyboard plugin: resize 'none'" below. The earlier wording stays as written.]** The package branch `native-build` trial `7337c38` ("keyboard plugin trial (resize native), shell only, never to main") is the only run so far; Lidd has not taken it.
2. **The close control is the plugin's own keyboard bar (the arrows and the check), switched on with `setAccessoryBarVisible`. Lidd does not draw its own button.** She asked whether that bar meets her condition ("a close button needs to be available in the plug if the keboard does not close when tapping outside of it") and answered: **"yes it does"** (source: the package's `docs/decisions.md`, "Keyboard plugin with the close bar switched on: native result", and review item 144).
   - *Superseded wording, kept for the record:* an earlier version of this item said "a close-keyboard control that Lidd draws, which calls the plugin's `hide`". That is no longer the requirement.
   - Note the shape of the earlier wrong turn in this file (the accessory-bar entry above) was the opposite: there the bar was to be hidden to get rid of the date picker's Reset button and check, which live in the picker's own popover and were not touched. Here the bar is wanted on.
3. The `ios/` side changes (plugin pod via `cap sync`) are Swift/Xcode project territory and are done with the project's own rules, not by hand-editing `project.pbxproj`.

What is **not known yet**:
- The native result for the shell Lidd ships. Only the trial `7337c38` has been run, on the package's own shell, not on Lidd's.
- How `resize: 'native'` interacts with `AppRoot`. `AppRoot` now follows `visualViewport` (height and offset) itself; in `native` mode the webview itself shrinks, so the two could both act (the double-subtract the old `docs/viewport-architecture.md` describes). The package decisions note says native resize was designed so the Sheet adds nothing and never compensates twice, but "not checked in the native build" for Lidd's frame.
- ~~Whether the close control is needed at all once native resize is on.~~ Answered: the plugin's own bar is the close control (June: "yes it does"; see item 2). What stays open is where the existing `Sheet`'s footer and the wizards' pinned footers sit with the keyboard up.

Next: wait for June's go-ahead before any of this is built.

### Built: the keyboard plugin (2026-11-16) [the `'native'` setting named below is superseded by `'none'`; see the entry at the end]

June, 2026-11-16: **"go ahead with building the plugin"**. Built on `code-ds` in one commit, `48f2d83`, so it reverts with one `git revert 48f2d83`:
- `@capacitor/keyboard` ^8.0.6 added (`package.json`, lockfile), `plugins.Keyboard.resize: 'native'` in `capacitor.config.ts`.
- `src/utils/keyboardBar.ts` calls `Keyboard.setAccessoryBarVisible({ isVisible: true })`, native only, once at startup from `src/main.tsx`. No button of Lidd's own.
- `cap sync ios` (Node 22, UTF-8 locale) added the pod to `ios/App/Podfile` and `Podfile.lock`. `project.pbxproj` is unchanged, so no signing-team change to undo.
- `AppRoot` and the package are untouched.

**On `AppRoot` and `resize: 'native'` (read from the code, not run):** `AppRoot` only shrinks its frame when `visualViewport.height` is below a `100dvh` probe. In native mode the webview itself shrinks, so the probe shrinks with it and the two should agree, leaving `AppRoot` nothing to subtract. That is a reading of the code and of the package's own note, not a result: if iOS keeps `100dvh` at full height while the visual viewport shrinks, the frame would shrink on top of the native resize, which is the double subtract. If the phone shows that, it gets reported, not fixed here.

**Not run on a phone.** The typecheck, lint and contrast check pass and the web build still builds; none of that exercises the keyboard. Not verified: the bar appears, the check closes the keyboard, a field in a Sheet and one on the page stay visible, and the date picker's own popover is unchanged.

### Keyboard plugin: June's phone results (2026-11-16, `code-ds` `b28ac44`, plugin commit `48f2d83`)

In her words:
- **Add medication sheet, Name field:** Name and Save both above the keyboard: **"yes, i can see both"**; the sheet **"stayed still"**; the keyboard's bar with two arrows and a check appeared. Tapping the check: **"keyboard closes, sheet stays in place, does not move"**.
- **Confirm dialog** (Delete this medication?) with the keyboard open: **"dialog fully on screen and both buttons fully visible, the kb did slide out before the dialog opened"**.
- **Force-quit and reopen:** Save visible, **"yes they are, but the save button takes a second to slide in"**. On a second open without a cold launch: **"yes, it still takes a second to slide in"**.
- **Without the plugin (`c65e431`)** she said the sheet was **"perfectly still"**. She was not asked about the Save button there, so whether it slid then is **not known**.
- **Her choice about the slide:** **"Ask the Lidd session to look"**. Cause and options are in the next entry; nothing has been changed.

**Toast does not exist in Lidd yet.** Lidd has no toast layer (it never had one), so "Toast 3" cannot be checked here and waits for the screen that adopts the package's Toast.

### Keyboard plugin: resize 'none' (2026-11-16) **[Superseded 2026-11-17: the setting is `'native'` again; see "Back to 'native'" at the end. The text below stays as written.]**

**Why it came up.** With `resize: 'native'` in Lidd's build the Save button on the Add medication sheet took about a second to slide in, on a cold launch and on a second open. The build without the plugin (`c65e431`) she called **"perfectly still"**; she was not asked then about Save, so whether it slid there is not known. The cause was not measured on the phone; the likely one is the webview shortening in one step and the footer, which sits at the bottom of the sheet, jumping to the new bottom. Options A to E were put to her.

**Her choice: "lets do A".** Option A: `plugins.Keyboard.resize` is `'none'`, so the webview is not resized and `AppRoot` follows the visible area as before; `setAccessoryBarVisible({ isVisible: true })` stays, so the keyboard's bar with the check is still on. It supersedes her earlier **"lets go with native"** for the resize setting only; "Take the plugin" and the bar (**"yes it does"**) are unchanged. Built as its own commit, which reverts with one `git revert`.

**What `AppRoot` does on `'none'` (read from the code, not run).** The layout viewport stays full height and WebKit reports the visible part through `visualViewport` (smaller height, and an offset). `AppRoot` sees `vv.height` below its `100dvh` probe, sets `--app-frame-height` to `vv.height` and translates the frame by `vv.offsetTop`: this was said to be the path that ran at `c65e431` [certain from the code]. **Corrected 2026-11-17: the phone result contradicts this, see "Option A failed on the phone" below. What the code shows is only what `AppRoot` does when `visualViewport` changes; it does not show that `visualViewport` changes.** That the bar's own height is inside `vv.height`, so Save is not covered by the bar, is [likely]. That `'none'` leaves WKWebView untouched in every other way is [guessing]. **Not run on a phone.**

**Phone steps, in order:** see the report of this commit; the five checks are the Add medication sheet and Name field (Name and Save both visible, sheet still, does Save slide), the bar and its check, the Delete confirm with the keyboard open, and a cold launch after force-quit.

**Answers to the two display follow-ups, recorded:**
- **Offsets on `attack-md__34-display__3` and `attack-xs__34-display__3` against the baseline:** one uniform shift, not a layout change. Measured with the old build (`e976f86`) beside HEAD, scrolled to the bottom: every element below the "Use iPhone text size" row sits 0.62 to 0.63 CSS px lower (caption, picker box, sample card, brightness heading, Overlay, caption), and none changed height. The page above them is about 30.4 px shorter (screen 1's 44 px rows), and `scrollHeight` rounds to a whole number (2074 to 2043 for a real 30.4), so a bottom-scrolled view slides 0.6 px. In attack mode the 20 px body floor makes the smallest size render the same as default, so the two shots are alike.
- **`attack-xl__03-end-attack-dialog` repeated on HEAD:** 12 runs, 12 filled, 0 blank, 0 split, all pixel-identical to the clean image. The one blank frame seen earlier was inside a long full capture and did not recur; its cause is unknown.

### Option A failed on the phone (2026-11-17)

June ran `f9f1763` (resize `'none'`, bar on) on her iPhone. Her words: **"i cannot see the save button"**. Her screenshot: the Add medication sheet, Name field focused, keyboard and the plugin's bar open. The sheet is still full height. The Name field, the Form tiles and the One dose row show; the next section and Save are behind the bar and the keyboard. Nothing moved up. Without the plugin (`c65e431`) she could see Save with the keyboard open. So option A does not behave like `c65e431`, and the claim above that the `AppRoot` path "ran at `c65e431`" for `'none'` was wrong in what it implied. Her choice: **"Ask the Lidd session to find out why"**.

**What differs between `c65e431` and `f9f1763`, from `node_modules/@capacitor/keyboard/ios/Sources/KeyboardPlugin/Keyboard.m` (8.0.6).** Read, not run.
- **`load()` removes WKWebView's own keyboard observers whatever `resize` is.** It calls `[nc removeObserver:self.webView name:...]` for `UIKeyboardWillHide`, `WillShow`, `WillChangeFrame` and `DidChangeFrame`, unconditionally, before and apart from the resize switch [certain that the code does this; it is not inside any `if` on the resize mode]. At `c65e431` there was no plugin, so the webview kept those observers.
- **Likely consequence:** the webview's own response to the keyboard (insetting its scroll view and letting WebKit shrink `visualViewport` / set `offsetTop`) is switched off, and in `'none'` the plugin does nothing in its place (`_updateFrame` has no `ResizeNone` case), so the page is never told the keyboard is there [likely]. `AppRoot` only acts when `visualViewport` changes, so it would have nothing to follow. This fits the screenshot exactly (nothing moved, content behind the keyboard). It is the usual Ionic behaviour of `resize: 'none'`: the keyboard covers the page.
- **`'native'` worked because the plugin itself resized the webview** (`setFrame` shorter by the keyboard height), so Save was visible, and slid late because it waits `duration + 0.2` s (`onKeyboardWillShow`) before `_updateFrame` [certain from the code that the delay exists; that it is the ~1 s June saw is likely].
- **`resetScrollView` sets `contentInset` to zero** on every keyboard event in all modes, which also stops the webview scrolling content up to the field [certain from the code; effect on the phone is likely].
- **The bar being on (`setAccessoryBarVisible`) swaps `inputAccessoryView` only.** It makes the keyboard region about 44 pt taller; it does not by itself stop `visualViewport` changing [likely that it is not the cause: the removed observers explain the symptom without it; not tested with the bar off].
- **Not known:** whether `visualViewport.height` changes at all on her phone in this build [guessing that it does not]; whether `window.innerHeight` does. That is what the numbers in the next step are for. Nothing was changed: `resize`, `AppRoot` and the package are as they were.


**Probe build did not show the readout (June, 2026-11-17).** Her words: "either i did not get the right build or another issue, but there was no bar on the kb." Her screenshot (phone clock 09.51) shows the Add medication sheet full height, Name focused, the keyboard's own bar (two arrows, a chevron and the check) **present**, and the lower part of the sheet behind the bar and keyboard. The three probe lines were **not** on screen, so this was not a probe build. The reason is in `ios/App/scripts/build-web.sh`: Xcode's "Build web assets" phase runs `npm run build` itself, so a `VITE_VIEWPORT_PROBE=1` set in the terminal for `npm run ios` is overwritten when Xcode builds, and the flag never reaches the bundle [certain from the script; Xcode also does not inherit a terminal's variables]. The fix is to put the flag in the gitignored `.env.local`, which Vite reads in every build. The screenshot itself is consistent with the likely cause above (page not told the keyboard is up) but does not measure it. The same day Xcode showed "The process has been terminated by the operating system because it is using too much memory" (debug session code 9, 2026-11-16 21:35 UTC) [certain that the message appeared; its cause is not known, a debugger-attached run is a guess].

**Measured on the phone, resize `'none'`, bar on (June, 2026-11-17, probe build, steps 1 to 6; the `'native'` run, step 7, not yet done).** Unit is CSS px as the page reports it.
- **Cold launch, Today, before any focus:** `iH 844  vv 844/0/x1  dvh 844  frame 844  var unset  tf none  plugin none  kbH 0`.
- **Add medication, Name focused, keyboard and bar up:** `rest` unchanged; `kb` and `now`: `iH 844  vv 844/0/x1  dvh 844  frame 844  var unset  tf none  plugin none  kbH 376`. Every figure the page can see is identical to rest. Only the plugin's own `keyboardHeight` changed (0 to 376).
- **After the check on the bar:** keyboard down, `kbH 0`, the sheet whole with Save visible, still full height.
- **Reading.** With the plugin on `'none'`, `window.innerHeight` and `visualViewport` do not move when the keyboard opens, so `AppRoot`'s test (`vv.height < probe - 1 || vv.offsetTop > 0`) is never true and it correctly leaves the frame alone [certain from the numbers and the code]. The page is not told, which confirms the source reading above: the plugin's removal of WKWebView's own keyboard observers leaves nothing that shrinks the visual viewport [likely now; the removal is certain from the source, that it is the cause is the best fit for these numbers, not separately tested]. The frame is 844 tall with a 376-tall keyboard (and the bar) over its lower part.
- **So `'none'` cannot work without something telling the page the keyboard height.** The plugin does report it (`kbH 376`). Nothing was changed. Ways forward, none built: back to `'native'` (works, Save slid in about a second late); `'none'` plus `AppRoot` (or Lidd) setting the frame height from the plugin's `keyboardWillShow` height, which touches the package or adds Lidd code that follows the keyboard itself, the thing `AppRoot` was meant to be the only one doing [guessing that it would be stable]; or dropping the plugin and the bar, back to `c65e431`. That is June's call.

### Back to 'native' (2026-11-17)

**Her words, in order.** On the Save slide with `'native'`: she asked for A, **"lets do A"** (resize `'none'`). On A in the phone: **"i cannot see the save button"** (Save behind the keyboard). Then, about a field low in the Add medication sheet ("Max in 24 hours"): **"the field is obstructed. and i can also not scroll the page up to see the field."** Her view on Save was that it is fine for Save to sit under the keyboard in this flow, because fields below the scroll point may be mandatory. Asked what the Lidd session recommends: **"what do you recommend?"**, followed by agreement with going back to `'native'`.

**Decision: `plugins.Keyboard.resize` is `'native'`; the bar (`setAccessoryBarVisible`) stays on.** Why `'none'` was rejected: the phone numbers above show `innerHeight`, `visualViewport` and the frame unchanged with the keyboard up (only the plugin's `kbH` moved), so the page is never told, and a field low in a sheet is covered and cannot be scrolled to. `'native'` shortens the webview itself, so the sheet's scroll area ends where the keyboard begins.

**Still true, not decided by her:** with `'native'` the Save button slides in about a second after the keyboard (the plugin waits the animation time plus 0.2 s before resizing). She has **not** said she accepts that; it is the known cost of this setting and stays open for her. Her remark that Save under the keyboard is acceptable here is about the layout, not about the slide.

**Built** as its own commit (the config and this entry). `AppRoot` and the package are untouched. **Not run on a phone.** The temporary probe (`VITE_VIEWPORT_PROBE=1`) is still in the tree for one run on `'native'`.

**Measured on the phone, resize `'native'`, bar on, probe build (June, 2026-11-17, 10.11 to 10.12).**
- **Cold launch, before focus:** `iH 844  vv 844/0/x1  dvh 844  frame 844  var unset  tf none  plugin native  kbH 0`.
- **Name focused, keyboard and bar up:** `iH 468  vv 468/0/x1  dvh 468  frame 468  var unset  tf none  plugin native  kbH 376`. 844 minus 376 is 468: the plugin shortened the webview, so the page's own height, `visualViewport` and the frame all follow it. `AppRoot` sets nothing (`var unset`, `tf none`) because the visible area and the full height are both 468 [certain from the numbers].
- **Screenshot, Name focused:** the Add medication sheet fits above the bar and keyboard, and the Save button and its line ("Add a name and the strength to save") are visible.
- **"Max in 24 hours" focused:** the sheet had been scrolled to the leaflet limits; the field is on screen above the keyboard and focused, with Save below it still on screen.
- **After the check on the bar:** `now` returns to 844 and `kbH 0`; `kb` keeps the last keyboard-up values. The sheet is whole again with Save visible.
- **Not reported by her in this run:** whether Save still slid in late. The slide stays open; she has not said she accepts it.
- **Flag removal.** `.env.local` in this worktree is a **symlink to `/Users/sunny/migraine-app/.env.local`**, so `sed -i` on it fails ("in-place editing only works for regular files", her terminal), and the flag line (line 7 of 7) lives in the file the main checkout uses too. Nothing was removed by the Lidd session. Remove it by naming the real file.

**June accepts the Save slide, with a condition (2026-11-17).** Her words: **"the save slide is fine, i accept it. as long as it can be overrules in specific case by case scenarios (for flows where the user needs to see all inputs required before a save is prompted"** (as typed). So the slide that comes with `resize: 'native'` is accepted as the cost of the setting. The condition: a flow where the person has to see every required input before Save is offered must be able to override it, case by case. **Nothing was built for the override.** Whether it can be done today is not known: the resize mode is set once for the whole app in `capacitor.config.ts`, and the plugin has a runtime `setResizeMode` call (seen in `Keyboard.m`, not tried in Lidd) that could in principle change it per screen [guessing that it would be reliable]. The first flow that needs it should be named when it comes up, and this entry is where its design is recorded.

## The medication flows (2026-11-17/18)

Four flows rebuilt from `medications.html` on Lidd's own parts: add, overview with monthly guides, edit, remove. The full reasoning and every answer is in [`plan-medication-flows.md`](plan-medication-flows.md); this entry is what is worth knowing before undoing any of it.

- **Lidd's own parts, not the CODE package** (June, "stop moving lidd"). The package gaps the plan listed were closed by not needing them.
- **Keyboard: `'none'` while a flow is open, `'native'` always restored.** Measured on the phone, not reasoned: 948 ms on `'native'`, never on `'body'`, 78 ms on `'none'` with `keyboardWillShow`'s height. The earlier rejection of `'none'` ("a low field is covered") held only because nothing shortened the flow by that height; the flow now does, and centres the field in its own body. A throwaway probe branch (`keyboard-spike`, never pushed) took the numbers and is gone.
- **`scrollIntoView` and an unguarded `focus()` scroll the app shell.** Both once left the whole app scrolled up under the status bar (a heading focused while its sheet was still sliding in). Every programmatic focus passes `preventScroll`; fields are centred in the flow's own body.
- **An open sheet makes what is behind it inert** because VoiceOver in a WKWebView did not honour `aria-modal`; focus goes in on open and back to the opener on close. A heading is the first thing focused on every screen, the text screens included (June chose this over autofocusing the field).
- **The global focus ring beat `outline-none`** (it is unlayered, Tailwind's utility is layered). `[tabindex="-1"]:focus-visible { outline: none }` is the fix.
- **Remove deletes only the library entry.** No recovery copy, no Undo, no snapshot rewrite (the earlier plan for all three was dropped on June's answers). The `deleted` names list is the one thing that remembers, and it filters chips, the voice list, Today's warnings and Insights' marker, never a dose.
- **An old record's dose text is not rewritten by an edit that does not change it.** `strength`/`quantity` are seeded from the text for the form's fields only.
- **Same-name versions collapse into one chip in the log step.** Known, and deferred to the log attack redesign (June). The add flow allows the versions; `recentMeds` is per name.
- **Held for June:** the guides wording, the Q10 switch wording, "Any medicine" (edit form) against "Any attack medicine" (guides screen), and three draft lines in the remove flow.
- **`medication-flows` carries the `code-ds` link** (`file:../code-design-system-main`), which Vercel cannot resolve, so every preview of the branch fails. It must not be merged to `main` as it is.

## Export in the iOS app (2026-11-18)

**Symptom (June, 2026-11-17):** Settings → Data → Export backup did nothing in the native app. **Cause:** `exportData` clicked an `<a download>` on a blob URL, which a WKWebView silently ignores. **Fix:** on the native build the file is written to the cache directory with `@capacitor/filesystem` and handed to the share sheet with `@capacitor/share` (Save to Files keeps it); the web build keeps the browser download, branched on `Capacitor.isNativePlatform()` like everything else here. **A failure is never silent:** `DataPanel` awaits the export and shows an amber line if it rejects; a dismissed share sheet is not a failure. The write has its own boundary and only an error from `Share.share` is read as "cancelled" (the plugin rejects with exactly "Share canceled", `SharePlugin.swift` line 63 in 8.0.3; its two other rejections contain no "cancel"), so a failed write can never be swallowed as a cancel. A second tap while the sheet is open is ignored, since the plugin would reject it and show a false failure. Plugins are the 8.x line, matching `@capacitor/core`. **Verified on June's phone (2026-11-18):** the share sheet opens, Save to Files keeps a readable JSON file, dismissing the sheet shows nothing, and Import restores from that file.

## "Days in a row" / "Days since" removed from Insights (2026-11-24)

**June's call, direct instruction.** The top-of-page pair of tiles — `consecutiveMigraineDays` and `daysSinceLastMigraine`, the ones the §9.2 comment on those functions went out of its way to defend as "plain observations, not streaks" — is gone from Insights entirely, not reworded or restyled.

Removed with it, since both were built solely for this pair and had no other caller: the two util functions (`stats.ts`), their local date helpers `calendarDay`/`prevDay` (also orphaned once the pair was gone), and `StatsView.tsx`'s `StatCard` component. The "No attacks in this period" empty message that lived in the same block stays — it answers a real question (a selected period with zero attacks) that nothing else on the page covers, since every other section quietly returns `null` on no data rather than saying so.

This reverses the specific defence in the old comment ("these two figures are still worth showing... so the numbers stay and the game goes"), on June's authority, not because the §9.2 reasoning was wrong — it wasn't — but because the figures themselves were judged not worth the space regardless of how carefully worded. `CLAUDE.md`'s "stat tile labels at 12px" exception goes with it: `StatCard` was its only call site.

## Ongoing hero: "Add an update" promoted to primary (2026-11-24)

**Reverses the 2026-10-28 call** (above, "`OngoingAttackBanner` gets its 'Add an update' button back") that kept both hero buttons `btn-secondary`, reasoned as "the FAB owns the one accent target on Today." June flagged the two buttons as still not matching the redesign visually; checked against `docs/redesign-v4/screens/01-today/TodayOngoingDark.html`, whose `.btn.pri`/`.btn.sec` classes put "Add update" on `#7FA187` (accent fill) and "End attack" on an outline — confirmed, not assumed, and June confirmed going ahead with it when asked, since it reopens the exact competition the 2026-08-25 and 2026-10-28 entries were written to avoid.

`OngoingAttackBanner.tsx`'s "Add an update" button is now `btn-primary btn-compact`; "End attack" stays `btn-secondary btn-compact`. The FAB is no longer the only accent-filled target on Today — if that competition becomes a real problem again, this is the entry that explains why it came back.

## Flow-header circle buttons, and the in-wizard text-size stepper removed (2026-11-24)

June's report, two faults on the same screenshot (`LiveAttackForm`'s "Where does it hurt?" step):

- **The 40px circle Back/Close buttons read as no background at all.** The v4 header pattern's own fill (`#262421`) was copied correctly (`bg-bg-surface`), but every one of these flow sheets is itself `bg-bg-surface` (`Sheet.tsx`'s root) — the reference board draws its `.hbtn` on the page (`#1B1A18`), not on a same-toned sheet, so the one color that was right on paper had zero contrast in the app. Fixed in `LiveAttackForm`, `PastAttackForm`, `UpdateAttackForm` and `EndAttackForm` (the four that had already adopted this header): circle fill moves one surface up to `bg-bg-raised`, hover to `bg-bg-elevated` — the first real call site for that token (`CLAUDE.md`'s "reserved, no current call site" note is now stale and should be dropped next time that file is touched). `QuickUpdateForm` and `LogForm` still carry the older plain-icon header (no fill at all) and weren't touched here — a separate rollout gap, not this bug.
- **The per-screen "− A A +" text-size stepper (`TextScaleControl`) is gone from all six logging wizards**, on June's direct instruction — the v4 flow header has no such control, and it duplicated a control Settings already owns outright: `ProfileView.tsx`'s `TextSizePage` (Settings → Display & attack mode → Text size) is a complete, separate five-step XS–XL picker, built independently of this component and unaffected by its removal. `textScale`/`onTextScale` props are gone from `LogForm`, `QuickUpdateForm`, `LiveAttackForm`, `PastAttackForm`, `UpdateAttackForm` and `EndAttackForm`, and from `App.tsx`'s calls into them — `DisplayPanel` is the only remaining caller. `TextScaleControl.tsx` itself is deleted: once these six stopped rendering it, nothing else did.

## `ImpactPrompt` removed from Today, reversing A3's condition (1) (2026-11-25)

**Reverses the 24h-fallback condition of `docs/redesign-v4-diff.md`'s A3** (2026-11-22, above): June asked for the Today card ("How much did your last attack stop you doing things?") gone outright, now that `EndAttackForm` asks the same question live as its own step. Flagged back to June before making the change, since A3 had explicitly kept this card as a fallback for an attack ended while slept-through or skipped, or logged after the fact via `PastAttackForm` — neither of which goes through `EndAttackForm`. June confirmed removing it anyway.

**Net effect: impact can now only ever be set at the moment `EndAttackForm` ends a live attack.** An attack that ends while slept-through/skipped, or one backfilled as already-over, never gets asked and stays permanently unanswered — there is no second chance from `AttackDetail` either, since nothing writes `impact` there. `attackAwaitingImpact` (`utils/impact.ts`) and `ImpactPrompt.tsx` are deleted; `useAttacks`' `setImpact` (the only other writer) is deleted with them — `endAttack` is now the sole writer of `Attack.impact`. `PastAttackForm`'s own past-attack comment and `App.tsx`'s `handleLogSave` comment (`LogForm`'s past-attack path), which both justified staying silent on impact by pointing at this fallback, are reworded to say it's simply never asked. `docs/redesign-v4-diff.md` A3/A5 and `docs/today-cards.md` updated in place to match; `docs/today-v3-handoff.md` (a dated handoff snapshot) left as-is.

## Typical attack: "attack days" replaced by "woke up with it" (2026-11-25)

**Departs from the v4 board** (`docs/redesign-v4-diff.md` §C, Insights 09), which draws the fourth Typical attack cell as "attack days". June questioned it: attack days counts *how often*, not what an attack is like, and the same figure is already the Attack days chart at the top of Insights (and the range line's attack count sits just above). It was filling the grid's fourth slot. Replaced with **"woke up with it"**, shown as "x of n" over the attacks in the period, counted from `Attack.wokeWithMigraine`. Chosen over usual start time (muddied by woken-with attacks, whose first reading is the logging time), usual side (overlaps Where it hurt) and time at the peak (only as good as how often readings are logged). An attack logged without the flag counts as not woken with — there is no "unknown" state to leave out. No stored data or sync change.

## Typical attack: "to the peak" counts only attacks that built (2026-11-25)

June asked why "to the peak" read **0 min**. Every attack whose first reading was already its worst (logged once it was bad, or flat: 5 then 5) counted as zero, which is most of them, so the figure measured when people log rather than how an attack builds. Two plain bugs as well: ongoing attacks were counted although the info text said they were left out, and the average was rounded to 0.1 h before becoming minutes (6-minute steps, anything under 3 minutes read "0 min"). `avgTimeToPeak` now averages only ended, not-woken-with attacks whose peak came after the first reading, returns unrounded minutes, and returns `null` (cell hidden, blank-cell filler takes the slot) below `TIME_TO_PEAK_MIN_ATTACKS` (3) such attacks. The info text says so. Rejected: showing "x of n worst at the first reading" instead — true, but a fact about the diary more than the attacks.

## Typical attack: "took something" as a fifth figure (2026-11-25)

With "to the peak" hidden until three attacks built (entry above), June asked what could fill the gap. Answer: nothing that swaps in — a slot whose meaning changes with the data makes the card read differently between 30d and 3m. Instead **"took something"** ("x of n", attacks in the period with any dose logged, ongoing included; blank and retired names skipped, as `medicationFrequency` does) is a permanent fifth figure: the share of attacks treated at all is something no per-drug Medication card says. The grid went from `auto-fit` to a fixed two columns, since five cells in an auto-fit row of four left three divider-coloured holes; the blank filler now closes any odd count. Considered and passed over: usual side (overlaps Where it hurt), usual start time (muddied by woken-with attacks), "worst when first logged" (a fact about the diary).

## Pain over time matches the v4 board, in purple, from 1 (2026-11-25)

Sunny asked for the board's version: icon tile (rising line, `chart-2` tint), **chart-2 purple** line and dots, horizontal gridlines, straight segments, 12px axis labels. **The purple knowingly overrides A7's "never for pain intensity"** and the code comment that kept this line on the accent colour for that reason — the board draws it purple, and it is a trend of peaks, not a severity-coded mark. Sunny's reasoning: nobody opens Insights mid-attack or while light-sensitive, so photophobia isn't the constraint here that it is on Today. **The y axis runs 1–10** (ticks 1 / 5 / 10): no reading can be 0, so the 0 row was room for a value that never occurs. **Points are placed by the day the attack started** on a time axis spanning the period (as the board does), so the old "12 most recent" cap is gone — it existed only because each point took its own category slot. Attacks more than a week apart are not joined (`TREND_BREAK_MS`; the board joins 5 days and breaks 17). Date labels: the period's two ends plus any 1st of a month at least a quarter of the span from both (12% collided at 375px). The chart carries a `role="img"` label listing each point, as the board does — up to 12; past that it says the range of peaks ("Between 5 and 9", or "All 7") and the latest, since a long list is a minute of VoiceOver. Points are sorted by start before drawing (the attack list is in entry order, so a backfilled attack would draw the line backwards), and the tooltip has no cursor line (it snapped to the gap-breaking nulls). Light value for chart-2 is index.css's `#69559d`; not checked on screen in light mode.

## Medication cards: "x days" removed from the summary line (2026-11-25)

Sunny: the days figure under each drug's monthly bars was only the bars' sum (6 + 1 + 1 + 0 = 8), so it repeated the bars and cluttered the card. Removed. Doses, "checked at 2h", "helped" and the unmeasured-dose line stay. Cards are still ordered by days in the months drawn (`shownDays`), just no longer printed.

## Where it hurt: purple heat, no outline, bigger counts (2026-11-25)

Sunny: the section gets the v4 board's head-profile icon tile (`chart-2` tint), and the heatmap moves from the neutral text tint to **one purple** (`chart-2`), the most-logged area at 100% and fading evenly by count down to an area logged once (30% floor; all full when every area has the same count). Still one hue, never the severity ramp — the 2026-09-23 "how often is not how bad" reasoning stands, only the hue changed. **The head, ears and neck lose their outline strokes** and are set off the card by fill alone: `bg-elevated` per theme, since the picker's `headFill` is within a shade of the card here. The picker (`AreaSeverityPicker`) keeps its outline and `headFill` — it's a control, and its silhouette and dividers carry WCAG 1.4.11. Counts go from 20/22 to 28 (viewBox units). Light mode not checked on screen. **Front neck dropped from the heatmap** the same day: it was never a zone, only inert ground (the path in both `base` and `inert`), so it could never show anything. The back's neck stays — there it is two real zones. The front's viewBox is then trimmed to the chin plus 10 units (`-1.93 163.45 332 457`, heatmap only — the picker keeps the shared box).

## Insights colours mean a subject (2026-11-25)

Sunny: the section colours had no logic — pain areas purple, attack days green, painkillers also purple, Typical attack gold beside a gold "two days before". The v4 board's own assignment is per-section with no stated rule. Now **each colour is a subject, the same on every section** (icon tile and data both):

| Colour | Subject | Sections |
|---|---|---|
| green (accent) | how often | Attack days |
| blue (`chart-1`) | what you took or did | Medication (every drug card), What you tried |
| purple (`chart-2`) | pain | Typical attack, Pain over time, Where it hurt |
| rose (`chart-3`) | what it was like | Symptoms |
| gold (`chart-4`) | what came before | In the two days before |

`chart-5` (tan) is now unused. **Medication cards no longer colour by class** (triptan blue, combination tan, painkiller purple, gepant gold): that spent four colours on one section and put painkillers in pain's purple; the class is written under the drug name already. What you tried moves from green to blue (it's something you did, like a dose); Typical attack from gold to purple (peak, length, time to the peak). Attack days' chronic-band bar keeps `severity-high` — a threshold, not a subject. A new section takes its subject's colour, never a free one. The table lives as a comment above `CHART_COLORS` in `StatsView.tsx`. Departs from the board's tile colours for Typical attack (tan) and What you tried (green).

## Logs row rebuilt as "D2" (2026-11-25)

Sunny's calls, from a run of throwaway mockups (deleted once this shipped), compared against the v4 board and the v3.10 row:

- **Whether a medicine helped left the row.** It's a question about a pattern (Insights answers it per drug) or about one dose (Detail answers it). A ✓/–/? per drug answered neither and was the busiest thing on the row. The row now says only *whether* something was taken: a tablet mark and the dose count (doses, not drugs — dose count is what overuse is about).
- **No start/end times and no "peak" label.** The length is what matters; the times were noise beside it, and a label repeated on every row says nothing. The ongoing row keeps "now" because there the number is current pain, not the worst.
- **The worst pain is a solid severity fill**, replacing `peakShade`'s single-hue tint. The coloured box makes attacks easier to tell apart when scanning, which the tint, chosen to echo the logging flow, did not. Page-colour text on each band measures 6.0–7.3:1 in dark. `peakShade` stays for AttackDetail's "Where it hurt".
- **Side is drawn, not written**, so the whole marks row is icons. *Open:* the glyph is mirrored like the picker (subject's left = screen right); in a list with no picker beside it, that may read backwards — check on device.
- **Symptoms: criterion C only, at most three marks, fixed order, `+N` for the rest.** Nausea and vomiting are one criterion, so one mark. Fixed order gives each mark a place you learn to look; the key under the list names them once. Seven logged symptoms read as three marks and "+4", not seven icons. *Open:* aura arguably earns a fourth slot (with/without aura is a separate diagnosis) — not added.
- **Month headers** replace day headers, as the board draws them; the ongoing attack sits above the first one.
- *Rejected along the way:* medicine names with outcome words (too long), medicine-form icons with a corner mark (smudges at 16px), type letters with outcome as fill, a dose timeline and a pain sparkline per row (both read well but cost width the marks needed), a two-tier card with dividers, and a severity stripe down the card edge.
- **Revised on device the same day.** The chips were a `bg-base` recess and read as dark holes in the card; they now sit one surface up (`bg-raised`, `bg-elevated` on the ongoing card). And criterion-C-only symptoms meant an attack with just dizziness read "+1" with nothing drawn — a count of something you couldn't see. The three slots now go to criterion C first, in order, then to other symptoms with their own icons; only what doesn't fit is counted.
- **The side left the row too** (Sunny, same day). The head glyph couldn't be read without a label (the open point above about mirroring was right), and the alternatives — back of the head, L/R letters, a half-filled circle — each traded one confusion for another. More to the point, one attack's side says little: unilateral is one of four ICHD-3 pain features, two of which are needed, and what matters clinically is a pattern (always the same side), which no one reads off a list. Insights' Where it hurt shows it, the Side filter asks for it, and Detail keeps it per attack.
- **The symptom key under the list went too** (Sunny, same day), so the "names them once" above no longer holds. The marks are left to be learned from use; each row's spoken label still names its symptoms in words, so VoiceOver loses nothing. If the marks turn out to need explaining, the place for it is an info line, not a key on every visit.
- **Large text (below 20rem) moves the number into the first row** beside the length, which centres on it, and drops the chevron so the length isn't run under the number at XL — the whole card is the button. A row with no marks keeps the number across both rows, as the date and length are.

## The "looks too short" flag (2026-11-25)

Built from the v4 boards (Logs banner, `DetailFlagged`), on the A4 (iii) decision of 2026-11-22: a confirmed flag as metadata only.

- **The rule is `looksTooShort`:** ended, known length (not "gone when you woke up"), under five minutes, not confirmed. An ongoing attack is never flagged.
- **Flagging excludes nothing.** A short attack still counts everywhere it did. The flag asks a question; deleting is the user's answer if it was a mistake, and Confirm is the answer if it wasn't. Making the app quietly drop sub-5-minute attacks from Insights would be deciding for them.
- **The banner counts the whole diary, not the filtered view**, so a filter can't hide that something may need a look. Review opens the newest; once that's confirmed or deleted, the banner moves to the next.
- **The Logs banner is outlined and quiet, the Detail card is amber.** The list only points; the attack's own page is where the question is asked. Amber is the `warning-surface` token from the B clean batch, added here with its light value (`#efe4d3`); measured: text 8.7 / 5.4:1 dark, 9.4 / 5.9:1 light, 8.4 / 4.9:1 attack mode.
- **Reworded from the board the same day** (Sunny). "Looks too short to be real / Attacks under 5 minutes are often started by mistake" doubted the record and leaned on "mistake". Now the fact and a choice: Logs says "1 attack under 5 minutes"; Detail says "Under 5 minutes / If it was started by accident, you can delete it." with **Keep it** in place of Confirm (§9.3: user in control, no implied fault).

## Attack detail rebuilt (2026-11-25)

The v4 board (07) reviewed against the shipped screen, then mocked up and reworked with Sunny comment by comment before building.

- **The board drew things the data didn't say**, all changed: a dashed line down to 0 at the end; "At the end" for a reading hours earlier (now "Last logged", with the time); "no reading in the 2 hours after" beside a reading that was; "gone when you woke up" with a measured length.
- **"Edit this attack" is gone** (reverses the metadata edit screen). The button and the tappable rows were two ways in to the same fields. Rows only; woke-with-it got a row of its own.
- **Editing now has limits: 48 h for what it was like, 7 days for the end or wake time**, from the later of the end and when it was logged. Reverses the open-ended editing in `editing-assessment.md`. "Only fill what was skipped" was rejected: it blocks fixing a mis-tap (reliable) and allows filling a blank weeks later (memory). The numbers are judgement, not a clinical figure. Delete is never limited; Add update isn't either, because a missing dose makes the overuse count wrong. For an unknown end the clock can start a few hours early — the app doesn't store when the End flow was finished.
- **Symptoms and reliefs only gain entries**, as a new `addedLater` reading. Correcting one would rewrite a snapshot. Because the end can then move, such a reading's time is ignored everywhere (`isDetailOnly`) rather than moved with it; the review found it otherwise blocked an earlier end, dragged down the average and showed as an empty update. Sync also normalises server times to `Z`, and rows with a wake time are pushed separately so a missing `woke_at` column can't fail the rest.
- **Ended in sleep, not a guessed duration.** An estimate would look measured and feed the average and the 4–72 h figure. `wokeAt` is a new field: an upper bound, shown as "up to Xh", left out of length figures. It replaces setting an exact end time on such an attack.
- **Every dose has a row** (a second dose of a drug used to have none), and says how long after it the second score was read, instead of "at 2 hours" for anything 1–4 h later.
- **What it was like sits above Where it hurt**, symptoms and reliefs as chips: the old "Also had" text line wasn't recognised as a symptom summary. A block at the top was rejected.
  - *2026-11-29 (Sunny):* the chips sit on the right like every other value; stacking them under the label put Symptoms and Tried on the left while the other rows read right. Stacking every row was rejected as left-heavy. The label floats, so the first line of chips never runs over it; later lines take the full width, under the label.
- **Where it hurt uses solid severity boxes**, like the Logs row; `peakShade` is gone. The side glyph is two sages here (grey looked dead), still labelled.
- **Footer buttons side by side**, wrapping at large text. The v4 pattern library says never two side by side; kept because both labels are short and the screen is long.
- *Not done:* per-area trend lines in Where it hurt; clamping long voice notes; the Logs filter still uses "A little / A lot" for impact.


## Settings rows lose their sub-text (2026-11-25)

- **One line per row, a trailing state only where there is one.** Reverses the v4 board's stacked sub-text (and the 2026-11-23 "value under the label" call in `SettingsRow`, which still holds for every other `value` row). Sunny: the list read busy, and most of the lines described the page behind the row rather than saying anything — "2 medicines", "Export, import, delete", "Attack mode off" (the pill already shows and switches that).
- **Kept as a trailing word:** Reminders **On/Off** and Account & sync **On/Off** — the two things that change what happens in the background, and the only place either shows at a glance. Headache impact keeps its **Due**. The 2026-11-23 wrapping problem doesn't return: the long label (Display & attack mode) has no trailing value, and trailing values never wrap.
- **No email on the menu.** It moved to the Account sub-page only; the menu gets screenshotted.

## Closing a half-filled wizard: three answers, three weights (2026-11-25)

`MrgPastStopDark` stacks three full-width buttons — filled green "Keep going", outlined "Save and close", solid red "Discard". On the phone that read as three equal choices with the destructive one the loudest thing on screen, and the title asked "Discard?" while the first answer was "Keep going". Now one `DiscardDraftDialog` (Update and Past flows): title "Save what you have?", **Save and close** is the only filled button (X was tapped, so leaving is the likely intent, and this way loses nothing), **Keep going** is outlined (same as tapping the scrim), **Discard** is a danger-coloured text button set apart by space. *Rejected:* a second confirm on Discard (friction mid-attack, and the distance already guards the mis-tap); dropping Keep going to the scrim alone (an invisible affordance).

Reminders' Fixed picker, which has no board, became rows in the Adaptive card's own shape rather than a chip row, and the "every 1 hours" sentence went with it.

## Delete all data: this phone only, for now (2026-11-25)

Sunny, asked whether the v4 board's "removed from this phone and from your account" should be built as drawn: **"Phone only for now."** The diff doc's D3 (deleting the account's Supabase rows too) stays unbuilt.

- **What it removes:** every `hd_` key, the same set Export writes. It also cancels each attack's pending reminder and clears delivered ones.
- **The page reloads first, and the delete runs at boot** (`runPendingDelete` in `main.tsx`, before React renders). Deleting in place lost a race: every hook holds its list in React state, and a sync pull already in flight resolves into `commit(remote)`, which writes `hd_attacks` back. Found in review of d5f4b07.
- **Signed in, it signs out first, on this device only (`scope: 'local'`).** Otherwise the reload's sync pulls everything straight back. The default `'global'` would also have signed out every other device, which a phone-only delete must not do.
- **Offline, supabase-js returns an error instead of throwing, and keeps the stored session.** So `signOutThisDevice` clears the `sb-` keys itself whatever the server says. If one is somehow still there, nothing is deleted and the dialog says so in amber. Found in review of 2cf7e47: the first version would say "deleted" and then sync the whole diary back. The server call is time-boxed to 3 s: with an expired token offline it retries for ~30 s, with the dialog locked.
- **The copy promises only what is true.** "What has synced stays in your account". When sync is in error or mid-push it says instead that recent changes haven't synced and would be lost.
- **The dialog is locked while deleting.** The first version left "Keep my data" live during the sign-out, so it could close the sheet while the delete still ran.
- *Revisit:* the App Store would require an in-app account deletion (see Platform). That is D3, and it needs a remote delete in `sync.ts`.

## Today's attack mode control: quiet pill off, a band on, sunglasses mark (2026-11-25)

Sunny picked direction B of four mocked in `docs/redesign-v4/proposals/AttackModeSwitchProposals.html` (A the v4 board's labelled switch, C an offer only during an attack, D a panel with the dim slider). This takes up A10's backlogged "labelled switch" in a different form.

- **Superseded the same day for the on state — see the next entry.** The band at the top of the hero (95bb96f) is gone.
- **The problem was the on state.** The icon-only circle (2026-10-28) had to be learned, and on was only a sage ring: once the screen had gone dim and warm, nothing said why or how to undo it. On is now a full-width `bg-selected-fill` band, "Attack mode on" and a **Turn off** button (`aria-label="Turn off attack mode"`).
- **Off stays small**: the mark plus "Attack mode" in a pill that hugs its text, so it doesn't come back as the second headline the 2026-10-28 change removed.
- **`HomeCard` measures its top action** (`ResizeObserver`) and keeps the text 24px below it, because at attack mode's 20px root the band wraps to two lines and ran into the "Attack ongoing" label. The 110px floor is unchanged, so the off state moves nothing.
- **Focus follows the swap**: the pressed control unmounts, so focus moves to its replacement rather than dropping to `body`.
- **The icon is sunglasses** (Sunny didn't like the arcs). Candidates drawn: sunglasses, a resting eye (rejected: a closed eye means "hide" on iOS), a lowered blind, a half-lit circle (reads as a theme switch). Still not a sun, moon, open eye or mask, which all mean something else here.
- **Not done:** "turns off once the attack ends" (A10 ii) — the band is where that line would go once it exists. The first-run `TopBar` instance uses the same component; checked only by code, not on screen.

## "Attack mode on" moves to the bottom nav, every tab (2026-11-25)

Sunny: with everything scaled up in attack mode, the band at the top of the hero made the top of the screen very heavy. Four bottom placements were mocked in `docs/redesign-v4/proposals/AttackModeBandBottomProposals.html` (A floating band on Today, B the same on every tab, C a chip over the +, D a strip joined to the nav); **Sunny picked D**.

- **On: `AttackModeStrip` inside `BottomNav`**, above the tabs, `bg-selected-fill`, the bar's top edge in accent. Part of the bar, not floating, so the nav's z-40 already clears the dim scrim. On every tab, because as part of the nav it would look odd to vanish on a tab switch — this brings back "a way out from anywhere" only while it's on; when off, nothing floats anywhere, as decided in v3.
- **Pinned in px**: text `min(1.0625rem, 18px)`, Turn off 44px, strip 56px, so it stays one line at the 20px attack-mode root and the 150% text size. The scroll reserve grows by 57px (strip + hairline) while on.
- **Off stays at the top**: the pill in the hero's corner (or the first-run `TopBar`), rendering nothing while on. The control jumps between the two when toggled; that happens at the moment the whole screen changes anyway. `HomeCard` went back to its fixed 110px top — the measuring added for the band isn't needed.
- **Focus hands off**: turning on puts focus on Turn off; turning off returns it to the pill on Today, or to the current tab's nav button elsewhere (Today stays mounted behind other tabs, so the pill only takes focus when it's visible).
- **Not verified:** on device, and the first-run `TopBar` state on screen.

## Second consistency pass (2026-11-26)

- **Attack mode turns itself off when the attack ends** (A10 ii), when "When I log an attack" is on. It waits until the End sheet closes (Done, the X, or opening the entry), so the colours don't change under the summary while you're still reading it. Code: `autoOffPendingRef` in `App.tsx`. The caption now gives the whole board line. If attack mode is on and the setting is off, nothing changes.
- **Scrim in light mode is a dark veil**: `--color-scrim` is the text colour at 35%. Every overlay used `bg-bg-base/70`, a page-coloured veil. That dims in dark mode but makes a light page lighter, so in light mode a sheet barely separated from the page behind it. All seven overlays now use `bg-scrim`. Dark and attack mode are unchanged.
- **Insights section cards use `rounded-card`** (20px). `--radius-group` is gone. The board says 18px, which doesn't match any token, and the same tab already used 20px for its tiles and medication cards.
- **Disabled Settings rows and switches dim their colours** (`.row-dims`, unlayered so it wins over the rows' own text colours). They no longer fade the whole row to 50%.
- **Detail and Settings rows are built from the same pieces** (`ROW_BOX`, `ROW_PRESS`, `Chevron` in `settingsUi.tsx`). Each keeps its own layout: a Settings row leads to another screen, so its status sits under the label; a Detail row *is* the recorded answer, so the answer sits on the right. Height (56), insets (16/12), hover, focus, the disabled look and the 16px chevron are now shared. Detail was 56/16/10 with its own 20px chevron.
- **`--radius-control-sm` is retired.** Refresh is `btn-secondary btn-compact`, which also takes its text from 12px up to 14px, the caption minimum. Clear all, Cancel and "Add a different medication" now use `.btn-tertiary`'s own 12px radius.
- **The low-data teaser on Insights is a list, not tags.** Each line uses the same icon tile and subject colour as that section's heading. The old pill-shaped tags looked like chips but did nothing when tapped. `CalendarMark` is exported from `MigraineDaysChart` for this.

## Error states (2026-11-26)

Built from the mock-ups. All of them use one component, `StatusNotice`: the warning surface with an amber mark, a headline saying what happened, one line on what is still true, and at most one action. None of them uses the alarm colour, because in every case nothing has been lost.

- **Backup file refused** (Data). `readBackupFile` now returns a reason code (`not-backup` / `newer`) instead of a sentence. The page supplies the wording. It used to show a bare "Unrecognised backup file." in `severity-high`. A file is "newer" when its `version` is higher than `BACKUP_VERSION`. It is refused rather than partly read, because this build could misread its keys and then save over them.
- **Sync paused** (Account). "Not synced since 14:20" (weekday and time if it wasn't today), plus **Try now**. Try now fires `lidd:sync-now` (`utils/syncNow.ts`), which all four sync hooks now listen for, alongside focus and visibility. The Settings Account row shows "Not synced" in amber (`trailingTone="warning"`).
- **Signed out on this phone** (Account). `useAuth` treats a `SIGNED_OUT` event as coming from elsewhere when a session existed and the app didn't start the sign-out itself (`ownSignOut`). That covers being signed out everywhere from another device, or a refresh token dying. The flag is stored in `lidd_signed_out_notice`. It isn't `hd_`, because it describes this phone's session rather than diary data. It clears on the next sign-in or with **Stay signed out**. The Settings row shows "Signed out" in amber.
- **Sign-in errors** use Lidd's own wording (`signInErrorText`) instead of Supabase's raw messages. Supabase returns the same error for a wrong code and an expired one, so the copy covers both. **Send a new code** appears once a code has failed. The field's error colour belongs to code-ds's TextField, which is vendored and not edited, so it stays terracotta, not amber.
- **Review fixes (same day).**
  - **Remote sign-outs caught at launch** only when the stored token is really gone. An offline launch with an expired token keeps it and is not flagged (second review). A stored `sb-*-auth-token` at launch (`storedSessionAtLaunch`, read before supabase-js recovers it) that `getSession` no longer returns counts as ended elsewhere. supabase-js removes a revoked session before our listener is attached, so the event alone missed the most common case. Checked by planting a session the server rejects.
  - **The own-sign-out flag is reset in `finally`.** `signOut` returns whether it worked, and Account says when it didn't. Before, an offline sign-out did nothing silently and stopped every later remote sign-out from being announced.
  - **Sign-outs started in another tab are ignored.** `lidd_own_sign_out_at` is a 30-second stamp in shared storage, cleared when a sign-out fails. The notice now says "this device", not "this phone".
  - **"Not synced since" uses `lidd_all_synced_at`.** That's when everything last synced, kept across launches. It replaces the newest in-memory stamp. It is stored as `{uid, at}` and only read back for that account. It is never cleared on a null session, because the first render and an offline launch also have none. The first render after the account changes is skipped (second review).
  - **Sync retries on `online`**, so the notice's "catches up once it's back online" is now true.
  - **"Send a new code" confirms it sent**, and the rate limit at the verify step has its own wording.
  - **Only Lidd's own wrapper (`app: 'migraine-tracker'`) can be "newer".** Any other versioned JSON is "not a backup".
  - **Third review.**
    - A login still stored at launch counts as a session even when `getSession` returns none (offline, expired token). A later rejection by the server is then announced.
    - The all-synced time is written only after this account's own sync is seen *starting*. That way a previous account's sync still running at the switch can't stamp the new account.
    - `signOut` counts as done when no stored login is left, even if supabase-js also reports the refresh error.

## Live and Update end on a toast, not a saved screen (2026-11-26)

Past and End finish on a summary, because once they close the attack is no longer on screen, so nothing else confirms it was saved. Live and Update return to the Today hero, which already shows the attack. A saved screen there would add a tap in the middle of an attack. So they show the existing `Toast` instead:

- **Wording.** "Attack logged." / "Update saved." / "Saved as no change.", plus "Next check-in at 15:20." when a reminder is coming.
- **The time.** The time comes from the same delay the scheduler used. `firstDelay` is now shared by `startAttack` and the toast; `nextDelay` covers updates.
- **When the time is left out.** `reminderAt` gives no time when reminders are off, the attack has ended, or notifications aren't allowed. A time promised then would never arrive.
- **Placement.** The toast clears attack mode's strip (`lift`, 57px), because Live is often logged with attack mode on.
- **What the toast doesn't say.** Nothing about how the attack is going (§9.5).

## Logging flows trimmed (2026-11-27)

Sunny's notes from the phone, all decided the same day.

- **Settings tab is Lucide's cog** (v4 A12). The spoked gear shipped by mistake, and a dot with rays reads as a sun, which in this app means brightness.
- **No "Nothing changed" in the Update flow.** The v4 board has none. The reminder's quick reply still writes a `notification_no_change` reading; `QuickUpdateForm` keeps its own path.
- **"Nothing unusual" is one shared chip** (`NothingUnusualChip`), sized like the chips beside it and on its own row below "Add custom…".
- **Pain areas stack newest first** under the head, in one card: the focused area with its 1–10 grid, the others as one-line rows (name, value, "was X") that open when tapped. Before, only the focused area was listed. Reverses nothing; matches `UpdNowMapDark`.
- **The head drawing is 170px wide** (was 195px), to make room for that list. The narrowest front zone measures 33px across; don't go smaller without testing taps on a phone.
- **Add a past attack has six steps, one topic each.** When → Where → Medication → What was it like? (Felt like + Also had) → What did you try? → The two days before (note behind "+ Add a note"). The board's five steps put three lists on one screen and the two days before with a note on the next; both read as too much at once. *Rejected:* seven steps with Felt like and Also had apart — both describe the pain, and a seventh screen costs more than it saves.
- **Closing a half-filled wizard: two buttons and a close.** Replaces the three-answer sheet above. **Discard** (secondary, neutral) and **Save** (primary) share a row; **Keep going** is the sheet's own × plus the scrim. The earlier objection was to the scrim *alone*; the × is the visible way back. *Rejected:* saving straight away on × with an Undo toast; Sunny chose the two-button sheet.
- **"Throbbing" is no longer a symptom.** It's the first "Felt like" option, so the "What was it like?" step offered it twice. Taken out of `DEFAULT_SYMPTOMS` and added to `UNOFFERED_ENTRIES`, so it leaves every stored symptom list too (the union sync would hand a plain deletion back) but attacks already logged with it keep it on Detail and in Insights. Supersedes the 2026-08 note that folded pain quality into Symptoms; `painQuality` is its own field now (A4).
- **"Felt like" is asked in the Update flow too**, on its last step above Also had. Once "Throbbing" left the symptom list, End and Detail were the only places to say it, so mid-attack it went unrecorded. It's attack-level, so the chips start from what the attack already has (unlike the reading's own fields, which start blank), and only a change is written — in the same commit as the new readings (`addSnapshots`' `painQuality` param), since a separate `updateAttackDetails` call would drop them. On an ended attack it's offered only inside Detail's 48-hour answers window.
- **Insights has a "Felt like" section**, purple (pain), right after Pain over time. One count per attack per answer, **out of the attacks that answered it**, not every attack in the period: the field is newer than most of the diary and optional, so an unanswered attack isn't "none of these". The info text names both numbers. Historic "Throbbing" *symptoms* aren't folded in; they still count under Symptoms. No board glyph exists, so it's a plain wave, distinct from Symptoms' pulse trace and from `ThrobbingIcon`.
- **Update flow, review fix:** the Felt like save compares against the value the chips started from, not the live attack, so a sync landing mid-sheet can't have its newer answer overwritten.

## In-attack flows ask the core, then offer the rest (2026-11-27)

Sunny's call, from the phone. Live asked no symptoms, reliefs or Felt like (the v4 board left them to End), while Update asked all three on a fixed last step. Both are filled in during an attack, so the difference had no reason behind it.

- **Live and Update now share one shape.** The core steps make a complete reading: when, pain areas with severity, medication (and Update's "Did it help?" when a dose is old enough). Then **"Up for a few more questions?"** with **Save** (primary) and **A few more** (secondary). "A few more" opens one screen with Felt like, Also had and What have you tried? (`MoreQuestions.tsx`, shared by both).
- **Why an offer, not a fixed step.** How much someone can answer depends on how bad the attack is, and they know that better than the app does. Saving at the offer loses nothing: End asks the same three, and Detail keeps them open for 48 h.
- **The step counter covers the core only.** The offer and the extra questions show no "Step N of M", so a count never grows from 4 to 6 halfway through.
- **Update's time is its own first step.** It used to share a screen with the head diagram. A2's "keep the update-time step" still holds.
- **Live now asks before discarding.** Once an area is rated, its × opens the same Save / Discard sheet Update and Past use. Before, it closed without asking. Escape on a hardware keyboard still closes the sheet without asking, the limitation `DiscardDraftDialog.tsx` already records for Update and Past. A second Save tap is ignored (`submittedRef`), since the save waits on the permission prompt before the sheet closes.
- Past and End are unchanged. Neither is filled in mid-attack, so they keep asking inline.
- **Revised 2026-11-29 (June, from the phone).** The offer's buttons read **"Yes, a few more"** / **"No, save now"**, so each one answers the question; they stack when both won't fit on one row. "A few more" no longer opens one screen: the three questions get **a page each**, "What does it feel like?" → "Any other symptoms?" → "What have you tried?", with Save on the last. On one page the three chip groups read as a wall, and someone who chose to answer more doesn't mind two extra Next taps. Update skips the Felt like page where it used to hide the section (an ended attack past Detail's answers window). Update also skips "Did it help?" when every dose is still too soon to tell. A dose under 2 h old can't become askable inside the sheet, so the step had nothing to do.

## Overuse warnings removed from Today (2026-11-30)

**Sunny's call: no overuse warning on Today, in any mode.** That covers the amber banner ("7 of 10 acute medication days in the last 30 days. Frequent use can sometimes lead to more headaches. Maybe worth a chat with your doctor."), the count that rode inside the dose card, and attack mode's per-drug rows. The 2026-11-25 review (light-mode pass, section 2.3) listed overuse warnings first among the things that likely cross the MDR line: counting one person's medication days against ICHD-3 limits, warning at 70%, and naming what frequent use can lead to is software interpreting their data for a treatment decision, not a diary displaying it. Hiding it only mid-attack was the other option offered and was not taken: if it crosses the line, it crosses it whenever it shows.

**Still in the app, not decided here:**
- **The dose card's 24-hour count and next-dose line** ("2 of 3 in the last 24h", "Next dose from 14:20, by the gap you entered"), which the same review also flagged as dosing support.
- **The guideline counts elsewhere:** Insights' medication section (days per medicine against the guideline for its type) and the Guides page in Settings ("Guideline days a month before overuse can start"). Not touched by this change.

`TodaySummary` lost `guides` and `deleted` with it, since only the warnings read them, and the old `MedRow` is gone (the per-drug rows were its last use).

**The counters went too (same day, Sunny's call after review).** `classDaysInWindow`, `medicationDaysLastWindow`, `countingFor`, `countingOf` and their `ClassDays` / `DoseCounting` types fed only the Today warnings, so nothing on screen read them any more; they and their eight med-checks are removed, and `figures.mts` no longer prints them. Insights counts with `medicationDaysInWindow` / `medicationDaysByMonth`, which stay. If a per-class count is ever needed again, `git show b9baa60^:src/utils/stats.ts` has the last version.


## The diary stays on the phone (2026-12-02)

**Supabase sync removed; the diary moved from `localStorage` into a file.** The decision is the launch plan's options 1 and 2: no database, no accounts. The phone's own backup carries the diary, and Export gives a file the person can keep anywhere.

**Why.** For a public release, keeping sync meant an in-app account deletion (Apple 5.1.1(v)), a privacy policy covering health data on a server, and running and securing that server alone. With nothing leaving the phone, the App Privacy answer can be "Data Not Collected". Having an app write health data to iCloud itself (iCloud Drive, CloudKit) was ruled out because Apple's 5.1.3(ii) says apps "may not store personal health information in iCloud", and Apple has not said whether that covers an app's private CloudKit database. The phone's own backup is iOS backing up the app, not the app storing anything.

**Why a file.** Capacitor's docs say iOS may clear a web view's `localStorage`, and with sync gone nothing else would hold the diary. How it works is in `docs/data-model.md`, "Where the diary lives".

**What went:** sign-in, Account & sync (row and page), the "Not synced since" notice, sync in the four data hooks, `lib/supabase.ts`, `lib/sync.ts`, `useAuth`, `syncNow`, `medPrefsMerge` and its 27 med-checks, `supabase/schema.sql`, `.env.local.example`, the package. Delete all data no longer signs out first. The Supabase project itself was left alone: it still holds a copy of the diary as of the last sync, and deleting it is a separate decision.

**What came:** Data says where the diary is ("Everything stays on this phone, and its iCloud or computer backup includes it. Nothing is uploaded.") and shows "Last exported" and a date once there has been an export: no reminder, nothing before the first one.

**Not yet checked:** a real restore from an iCloud or computer backup onto a phone. The simulator proved the copy, the writes and surviving a wiped web view, not the backup itself. That is on the launch checklist.

**Revisit if** cross-device sync is ever wanted again: it needs a server and the release work above, or Apple's answer on CloudKit.

## Regulatory decisions applied (2026-12-02)

**The rule (Sunny):** a team of one can't take on a regulated release, so anything that could need a regulator's approval is changed or removed, and Sunny decides each one. The recommended options were taken for all five on the launch checklist:

- **"Next dose from 14:20, by the gap you entered"** (Today, widget): removed. Working out when a medicine may next be taken from the user's limits is a dosage calculator in Apple 1.4.2's terms, and dosing help under medical device rules.
- **"2 of 3 in the last 24h"** (Today, widget): now a plain total, shown only when there was more than the one dose ("3 tablets in the last 24h"). The widget payload keeps `maxPerDay`/`nextAllowedAt` but always sends null.
- **"helped" / "a bit" / "didn't help"** (Detail, the saved and ended summaries, Update/End rows, Insights' "N helped"): replaced by the two readings, "Pain 7 → 3, 2 h later". Judging whether a treatment worked is the interpretation that makes software a device. The Update/End step asks "How bad was it, about 2 hours after?" instead of "Did it help?". `doseHelped`, `doseOutcomeWord` and `MedResponse.helped` are gone.
- **HIT-6:** removed for v1 (licensed). Stored answers kept.
- **Red-flag warnings (SNOOP):** not built. A general "When to see a doctor" page in About instead, which never reads the diary.

**Kept, Sunny's call:** Insights' guideline counts and the Guides page, Siri, the widget, reminders. They report and don't conclude.

**The log flow's limit warnings, decided the same day (Sunny: "Plain count only"):** `DoseLimitNote` became `DoseCountNote`, which says only "2 tablets in 24 hours, counting this one", for any medicine in the library. Gone: "2 of 3", "That would put you past the 3 in 24 hours you entered", "You entered a limit of 2 in one go", "You entered a 4-hour gap between doses" and "That's the limit you entered — worth checking it…". The limits stay in the library as the person's own notes, and My medications still lists them; no screen compares a dose with them. `checkDose` is no longer read by any screen (kept for `scripts/med-checks`).

**Add medicine's "usual dose is more than the max" note, removed the same day.** Sunny's rule for it: remove if it's a regulatory issue, keep if it won't trip the release. It isn't a dosage calculator, but it held a dose against the person's max and sent them to the leaflet, the same kind of check removed from the log flow, and no one could say for certain it was clear. Removing it costs little (Edit medicine never had it), so it went, with `usualDoseExceedsMax` and its check. No screen now compares a dose with the library's limits.

## Text stays at 150% for launch (2026-12-03)

**Sunny's call: 150% is fine; 200% is not needed for v1.** This closes P4 item 13 ("Text scale caps at 150%; WCAG 1.4.4 asks 200%") for the release. The app knowingly doesn't meet WCAG 1.4.4 at 200%; `docs/palette.md` already records that. Revisit if a user asks for larger text, or if the app goes somewhere accessibility conformance is required.

## Wording pass: report, don't conclude (2026-12-03)

One read of the user-facing strings for anything that concludes about health or advises: Insights' notes and section captions, the medication card and Guides, Today's cards, the log/update/end flows, the widget, notification actions and the Siri dialog. **Nothing needed changing** after the 2026-12-02 removals. What remains states counts and the guideline number, says what a figure does and doesn't count ("This counts use, not whether it helped", "Not something shown to bring one on"), and points to a doctor or pharmacist ("worth raising with your doctor rather than acting on alone", "Check these with your doctor"). Guides' "Guideline days a month before overuse can start" stays: it is the guideline itself, which Sunny kept.

## Light mode ships in v1 (2026-12-03)

**Sunny: light mode before launch.** It was already built (the light palette in `docs/palette.md`, the roles in `src/theme.css`, the hand-mirrored SVG/Recharts colours reading `useUiTheme`, Display's Light/Dark control). Checked on the simulator in light: Today including the hero artwork, Logs and the severity tiles, Attack detail and its pain chart, Insights (bars, the head heat map from 1× to 25×, the medication card), Settings and Display. Nothing needed fixing there. **Second pass the same day, flows and dialogs:** Log an attack (all three steps, the head picker, the medication step), its "Save what you have?" dialog, the ongoing Today and dose card, Add an update, End attack through "Attack ended", Attack detail's "Under 5 minutes" card and delete dialog, Add a medicine, Data with its Export screen and Delete-all sheet, and Logs' Filter & sort. **One fault, fixed:** the native time/date wheel (`LiddDatePickerPlugin.swift`) was hard-set dark ("the app is dark-only"), a dark slab over the light app. It now takes the app's theme from the web layer: light card and light wheel in light mode, dark in dark and attack mode. Third pass: Add a past attack (all six steps, the date and time picker in light, "Added to your log") and the Siri review ("Here's what Siri heard", reached by leaving a sample entry in the app's preferences). Both fine. **One cosmetic flash, not fixed:** on a wizard step change the native view behind the web view can show for one frame, white in light mode. It is the light-mode twin of the "brief pure-black frame" already recorded under Config tried and reverted (`ios.backgroundColor` didn't help). Not seen: the toast.

**The widget stays dark** in both app themes, as its own comment says: it gets none of the app's protections (no dimming, no attack mode), so it sits at the quiet end on its own. Revisit only if a light home screen makes it look wrong on a real phone.

## Data safety before submitting (2026-12-03)

- **Today now reminds about export.** Reverses 2026-12-02's "no reminder, only a date": with no server, a lost phone or cleared browser is a lost diary, and the pre-submission list asked for it. Kept quiet: one card, between attacks, put off for 30 days.
- **Import is a true replace.** It said "replaces" but left keys the file didn't have.
- **Data version and migrations** exist before 1.0 so 1.1 has something to upgrade from. Rules in `data-model.md`.


## First run: two screens, then Today (2026-12-03)

The six-screen onboarding draft (three intro slides, medicines, monthly guides, "You're set") was cut to **Welcome → Your medicines (optional) → Today** (`src/components/Onboarding.tsx`). Why: people often install during or just after an attack, and six taps before any value is too many; the intro slides explained what Today's, Logs' and Insights' empty states already explain; the "see what actually helps" slide implied a drug worked (supportive, not diagnostic).

- **Welcome** gives three equal ways out: *Get started*, *Having an attack? Log it now* (opens the live log), *Restore from a backup* (opens Settings → Data, the existing import). The privacy line ("Stays on this phone. No account.") is here, not buried on a third slide. Restore matters because the diary only lives on the device: a reinstall lands here.
- **Not in onboarding:** monthly guides (asked for from Insights, when there are doses to count), the notification prompt (at the first logged attack, as before), a "You're set" screen (close to congratulation), and a FAB tip (Today's empty state already has the Log an attack button; two calls to the same action was the draft's weakness).
- **Shown only** when `hd_onboarded` is unset *and* the diary holds no attacks and no medicines, decided once at launch. Existing users and restored diaries never see it.
- A layer at z-40 inside the app root (never `fixed`), so every `Sheet` (z-50) opens above it and the real flows are reused.
