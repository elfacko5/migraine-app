import WidgetKit
import SwiftUI
import UIKit

// The home-screen widget.
//
// It carries what Today carries and for the same reason: only what bears on
// the next hour. Where an attack is now, and where the last dose left things.
// The monthly figures deliberately stay on Insights — a migraine-day count
// pinned to a home screen and seen thirty times a day is a score for a health
// outcome, which §9.2 of the dossier is explicit about not building.
//
// **Nothing here computes a figure.** Every number was worked out in
// `src/utils/widgetSnapshot.ts` by the same functions Today calls, so the two
// cannot drift into disagreeing — and a widget disagreeing with the app is
// invisible from inside the app, which is what makes it worth this much care.
// The one thing the extension owns is *positioning* the readings it is given
// into a line; what each reading's severity is was decided on the web side.

// MARK: - Palette
//
// The tokens from `src/index.css`, by hand — a SwiftUI view can no more read a
// CSS variable than an SVG presentation attribute can, which is the same
// arrangement `headDiagram.ts` and the Recharts call sites already live with.
// Change a token there and these change with it.
//
// The widget gets none of the app's protections: no BrightnessOverlay, no
// attack-mode theme, no text-size control. So it stays at the quiet end on its
// own — warm charcoal card, never a large accent fill, and no #fff.
private extension Color {
    init(hex: UInt32) {
        self.init(
            .sRGB,
            red: Double((hex >> 16) & 0xff) / 255,
            green: Double((hex >> 8) & 0xff) / 255,
            blue: Double(hex & 0xff) / 255,
            opacity: 1
        )
    }

    static let liddBase = Color(hex: 0x1b1a18)
    static let liddSurface = Color(hex: 0x262421)
    static let liddRaised = Color(hex: 0x302d29)
    /// `--color-divider` (was `bg-border`) — the hero sparkline's baseline.
    static let liddDivider = Color(hex: 0x3a3733)
    static let liddPrimary = Color(hex: 0xcdc7bb)
    static let liddSecondary = Color(hex: 0xa39d92)
    static let liddAccent = Color(hex: 0x7fa187)
    /// `--color-border-control` — the outline of something you *press*, as
    /// opposed to a hairline between two things you read. WCAG 1.4.11 wants
    /// 3:1 for what identifies a control, and this is the value that measures
    /// it against the tightest surface a control sits on.
    static let liddControlBorder = Color(hex: 0x7d7669)

    /// The app's shared severity ramp — the same three bands and the same
    /// values as `sevTextClass` in `src/utils/severity.ts` and `sevFill` in
    /// `headDiagram.ts`. Mirrored by hand like the rest of the palette; all
    /// four have to change together.
    static func liddSeverity(_ n: Int) -> Color {
        if n <= 3 { return Color(hex: 0x8fb096) }
        if n <= 7 { return Color(hex: 0xc39257) }
        return Color(hex: 0xc68880)
    }
}

// MARK: - Type
//
// Lexend, the app's own face, bundled into the extension as three static
// instances cut from `src/assets/fonts/Lexend-Variable.woff2` — CoreText
// cannot read woff2, and the extension cannot reach the web bundle's copy in
// any case. Instanced rather than shipped as one variable file because
// selecting a weight axis at runtime needs `kCTFontVariationAttribute` and a
// descriptor dance, where three PostScript names are a lookup that either
// works or visibly doesn't.
//
// **400 / 500 / 600 only, and no lighter.** Thin strokes shimmer for
// light-sensitive eyes, which is the same reason the app ships no weight below
// 400; 600 is a real weight here rather than a synthesised jump to 700, which
// is what the variable file bought the app in the first place.
//
// `relativeTo:` is what keeps the labels scaling with the reader's Dynamic
// Type setting. The widget has no text-size control of its own, so the OS
// setting is the only one it answers to — and the figures deliberately opt out
// of it (see `StateBlock`), being numerals in a layout with no room to grow.
private enum LiddFont {
    static let regular = "Lexend-Regular"
    static let medium = "Lexend-Medium"
    static let semibold = "Lexend-SemiBold"

    /// A fixed size that does not scale. For the headline numerals only.
    static func fixed(_ size: CGFloat, _ name: String = semibold) -> Font {
        .custom(name, fixedSize: size)
    }

    static func caption(_ name: String = regular) -> Font { .custom(name, size: 12, relativeTo: .caption) }
    static func footnote(_ name: String = regular) -> Font { .custom(name, size: 13, relativeTo: .footnote) }
    static func subheadline(_ name: String = regular) -> Font { .custom(name, size: 15, relativeTo: .subheadline) }
    static func headline() -> Font { .custom(semibold, size: 17, relativeTo: .headline) }
}

// MARK: - Timeline

struct LiddEntry: TimelineEntry {
    let date: Date
    let snapshot: LiddSnapshot?
}

struct LiddProvider: TimelineProvider {
    func placeholder(in context: Context) -> LiddEntry {
        LiddEntry(date: Date(), snapshot: nil)
    }

    func getSnapshot(in context: Context, completion: @escaping (LiddEntry) -> Void) {
        completion(LiddEntry(date: Date(), snapshot: LiddWidgetShared.loadSnapshot()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<LiddEntry>) -> Void) {
        let now = Date()
        let snapshot = LiddWidgetShared.loadSnapshot()

        // One entry now, plus one at each moment a figure on screen stops
        // being true by itself. The app republishes on every write and on
        // backgrounding, so these are only for the stretches where nothing
        // happens and the display would otherwise go quietly wrong.
        var dates: [Date] = [now]

        // One entry at each moment the elapsed wording changes. These are
        // pre-rendered by WidgetKit rather than costing a refresh each, which
        // is what makes minute-granularity affordable — and a figure already
        // in days changes daily, so a long attack-free stretch needs a handful
        // of entries to stay correct for weeks.
        if let started = LiddDate.parse(snapshot?.ongoing?.startedAt) {
            var next = LiddElapsed.nextShortChange(since: started, after: now)
            for _ in 0..<90 {
                dates.append(next)
                next = LiddElapsed.nextShortChange(since: started, after: next)
            }
        } else if let ended = LiddDate.parse(snapshot?.lastEndedAt) {
            var next = LiddElapsed.nextLongChange(since: ended, after: now)
            for _ in 0..<30 {
                dates.append(next)
                next = LiddElapsed.nextLongChange(since: ended, after: next)
            }
        }

        // Dose figures that change by themselves: the minimum-gap line, and
        // the 24 h count each time a dose ages out of the window.
        if let dose = snapshot?.dose {
            if let next = LiddDate.parse(dose.nextAllowedAt), next > now { dates.append(next) }
            for event in dose.windowDoses {
                if let at = LiddDate.parse(event.at) {
                    let out = at.addingTimeInterval(86_400)
                    if out > now { dates.append(out) }
                }
            }
        }

        let entries = Array(Set(dates)).sorted().prefix(120).map {
            LiddEntry(date: $0, snapshot: snapshot)
        }
        // Come back for a fresh timeline once the entries run out, so a widget
        // whose app has not been opened for days keeps going rather than
        // sitting on its last entry indefinitely.
        let policy: TimelineReloadPolicy = entries.last.map { .after($0.date) } ?? .after(now.addingTimeInterval(60 * 60))
        completion(Timeline(entries: Array(entries), policy: policy))
    }
}

// MARK: - Views
//
// **The v4 card (2026-11-29).** The W1/W2 boards restyled the widget into the
// app's card language: an uppercase eyebrow naming the state, a headline
// figure whose units step down in size and tone, and severity as the solid
// filled number the Logs row already uses (`sevFillClass`, `text-bg-base`).
// The widget *is* the card here — a home screen has no page under it — so it
// takes `bg-surface`, not the page's `bg-base`.
//
// What the boards drew and this deliberately leaves out: the attack-free
// "last 4 weeks" grid and calendar, the "↓ from 9" comparison and the monthly
// "4/10 triptan days" figure. All three are monthly figures on a surface seen
// thirty times a day — the §9.2 reason the widget carries none (decisions.md,
// "Home-screen widget"). The buttons wait for deep links.
//
// What it keeps that the boards dropped on the smaller families: the
// trajectory line (direction C, which the redesign diff lists as code-ahead).

private func timeOfDay(_ date: Date) -> String {
    let f = DateFormatter()
    f.timeStyle = .short
    f.dateStyle = .none
    return f.string(from: date)
}

/// "Tue 17 Nov", in the reader's locale order.
private func shortDate(_ date: Date) -> String {
    let f = DateFormatter()
    f.setLocalizedDateFormatFromTemplate("EEE d MMM")
    return f.string(from: date)
}

/// Whole units print bare, halves keep their decimal — "1", "1.5".
private func unitsText(_ n: Double) -> String {
    n.rounded() == n ? String(Int(n)) : String(format: "%.1f", n)
}

/// The state's name, above everything else — the board's eyebrow.
///
/// 12pt uppercase, tracked: the same exception the Insights stat tile labels
/// take to the 14pt caption floor, for the same kind of label. It names the
/// card rather than being read as a sentence, which is what lets it be small.
/// The dot marks the live state only, in the accent because it is the brand's
/// mark of "this is happening", not a severity.
private struct Eyebrow: View {
    let text: String
    var live: Bool = false

    var body: some View {
        HStack(spacing: 5) {
            if live {
                Circle()
                    .fill(Color.liddAccent)
                    .frame(width: 6, height: 6)
                    .accessibilityHidden(true)
            }
            Text(text.uppercased())
                .font(.custom(LiddFont.semibold, size: 12, relativeTo: .caption))
                .tracking(0.5)
                .foregroundColor(.liddSecondary)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
    }
}

/// A headline figure built from (number, unit) pairs: numbers large in the
/// primary tone, units a step down in the secondary — "1 h 12 min", "12 days".
/// Concatenated `Text`, so it stays one line that scales down as one.
private struct Figure: View {
    let parts: [(String, String)]
    var size: CGFloat = 30

    var body: some View {
        parts.enumerated().reduce(Text("")) { text, item in
            let (index, part) = item
            return text
                + Text(index == 0 ? part.0 : " \(part.0)")
                    .font(LiddFont.fixed(size))
                    .foregroundColor(.liddPrimary)
                + Text(part.1.isEmpty ? "" : " \(part.1)")
                    .font(.custom(LiddFont.medium, fixedSize: (size * 0.55).rounded()))
                    .foregroundColor(.liddSecondary)
        }
        .lineLimit(1)
        .minimumScaleFactor(0.6)
    }
}

/// The solid severity number — `SevBox` / `sevFillClass` with `text-bg-base`.
private struct SevBox: View {
    let severity: Int
    var body: some View {
        Text("\(severity)")
            .font(LiddFont.fixed(15))
            .foregroundColor(.liddBase)
            .frame(minWidth: 24, minHeight: 24)
            .background(
                RoundedRectangle(cornerRadius: 6, style: .continuous)
                    .fill(Color.liddSeverity(severity))
            )
    }
}

/// The attack's trajectory: every reading so far, in order — drawn the way
/// the Today hero draws it (`HeroSparkline`): an accent line over a hairline
/// baseline, with a dot marking "now".
///
/// **Accent, not the severity ramp** (June, 2026-11-29: "match to what's in
/// app"). It was the ramp at the attack's peak, so an attack that reached 9
/// drew a terracotta line on the widget and a sage one in the app for the same
/// readings. The solid severity number beside it still carries magnitude.
///
/// - **The y-domain is pinned to 0…10.** Fitted to its own range, a run of
///   3→4 would draw the identical shape to one of 2→9.
/// - **Readings are spaced evenly**, not by timestamp, as in the app.
private struct TrajectoryLine: View {
    let series: [LiddSnapshot.Ongoing.Reading]
    let height: CGFloat

    var body: some View {
        GeometryReader { geo in
            let dot: CGFloat = 8
            let inset = dot / 2
            let w = geo.size.width - inset * 2
            // The baseline sits at the bottom; the line keeps clear of it.
            let h = geo.size.height - inset * 2 - 2
            let points: [CGPoint] = series.enumerated().map { index, reading in
                let x = series.count == 1 ? w / 2 : w * CGFloat(index) / CGFloat(series.count - 1)
                let clamped = min(max(reading.severity, 0), 10)
                return CGPoint(x: inset + x, y: inset + h * (1 - CGFloat(clamped) / 10))
            }
            ZStack(alignment: .topLeading) {
                Path { path in
                    path.move(to: CGPoint(x: 0, y: geo.size.height - 0.75))
                    path.addLine(to: CGPoint(x: geo.size.width, y: geo.size.height - 0.75))
                }
                .stroke(Color.liddDivider, lineWidth: 1.5)
                Path { path in
                    guard let first = points.first else { return }
                    path.move(to: first)
                    for point in points.dropFirst() { path.addLine(to: point) }
                }
                .stroke(Color.liddAccent, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                if let last = points.last {
                    Circle()
                        .fill(Color.liddAccent)
                        .frame(width: dot, height: dot)
                        .position(last)
                }
            }
        }
        .frame(height: height)
        // Every value it encodes is printed beside it.
        .accessibilityHidden(true)
    }
}

private struct StateBlock: View {
    let snapshot: LiddSnapshot?
    /// The moment this timeline entry represents — never `Date()`. A view that
    /// read the clock itself would be right when first rendered and wrong for
    /// every pre-rendered entry after it.
    let entryDate: Date
    /// True on the medium family off an attack, where the figure owns the
    /// full width. An ongoing attack never qualifies: label, duration, line and
    /// pain row overflow ~126pt of content height at the larger size.
    var prominent: Bool = false

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            if let ongoing = snapshot?.ongoing, let started = LiddDate.parse(ongoing.startedAt) {
                Eyebrow(text: "Attack ongoing", live: true)
                // The app's own figure, computed for this entry's moment — see
                // `LiddElapsed`. Never `Text(_:style:.relative)`, which ticks
                // seconds under the hour.
                elapsed(since: started)
                Spacer(minLength: 8)
                if ongoing.series.count > 1 {
                    // Dropped on a single reading, which has no trajectory.
                    TrajectoryLine(series: ongoing.series, height: 28)
                        .padding(.bottom, 6)
                }
                HStack(spacing: 7) {
                    SevBox(severity: ongoing.severityNow)
                    // The peak on its own line: "pain now · peak 6" on one
                    // line truncated on the small family. A live card must
                    // never let the present figure stand for the worst one,
                    // so the peak is what this keeps, not what it cuts.
                    VStack(alignment: .leading, spacing: 0) {
                        Text("pain now")
                            .font(LiddFont.footnote())
                            .foregroundColor(.liddSecondary)
                        if ongoing.severityNow != ongoing.severityPeak {
                            Text("peak \(ongoing.severityPeak)")
                                .font(LiddFont.caption())
                                .foregroundColor(.liddSecondary)
                        }
                    }
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                }
            } else if let ended = LiddDate.parse(snapshot?.lastEndedAt) {
                // `AttackFreeCard`'s word, in the eyebrow's form.
                Eyebrow(text: "Attack-free")
                if let parts = LiddElapsed.longParts(since: ended, at: entryDate) {
                    Figure(parts: [parts], size: prominent ? 40 : 30)
                } else {
                    Text("Just now")
                        .font(LiddFont.fixed(prominent ? 30 : 24))
                        .foregroundColor(.liddPrimary)
                }
                Spacer(minLength: 8)
                Text("Last one")
                    .font(LiddFont.footnote())
                    .foregroundColor(.liddSecondary)
                Text(shortDate(ended))
                    .font(.custom(LiddFont.medium, size: 15, relativeTo: .subheadline))
                    .foregroundColor(.liddPrimary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
            } else if snapshot?.hasAnyAttack == true {
                // An attack is logged but none has ended — a diary that only
                // holds a retrospective log with no end time. There is no
                // duration to state, and inventing one would be worse.
                Eyebrow(text: "Lidd")
                Text("Nothing ongoing")
                    .font(LiddFont.headline())
                    .foregroundColor(.liddPrimary)
            } else {
                Eyebrow(text: "Lidd")
                Text(snapshot == nil ? "Open Lidd to set this up" : "Nothing logged yet")
                    .font(LiddFont.subheadline())
                    .foregroundColor(.liddPrimary)
                    .lineLimit(2)
            }
        }
    }

    /// "1 h 12 min" / "45 min" / "3 h" / "Just now" — `formatElapsed`'s
    /// values in the board's spaced units.
    @ViewBuilder
    private func elapsed(since started: Date) -> some View {
        let totalMin = max(0, Int(entryDate.timeIntervalSince(started) / 60))
        let h = totalMin / 60
        let m = totalMin % 60
        if h == 0 && m == 0 {
            Text("Just now")
                .font(LiddFont.fixed(24))
                .foregroundColor(.liddPrimary)
        } else {
            Figure(parts: (h > 0 ? [("\(h)", "h")] : []) + (m > 0 ? [("\(m)", "min")] : []))
        }
    }
}

/// The medium family's second column during an attack: the last dose, and
/// where it leaves the next 24 hours.
private struct DoseBlock: View {
    let dose: LiddSnapshot.Dose
    let now: Date

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Eyebrow(text: "Last taken")
                .padding(.bottom, 2)
            Text(dose.name)
                .font(.custom(LiddFont.medium, fixedSize: 16))
                .foregroundColor(.liddPrimary)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            if let taken = LiddDate.parse(dose.takenAt) {
                Text(timeOfDay(taken))
                    .font(LiddFont.footnote())
                    .foregroundColor(.liddSecondary)
                    .lineLimit(1)
            }
            Spacer(minLength: 6)
            if let next = LiddDate.parse(dose.nextAllowedAt), next > now {
                // The user's own number, stated. Never an instruction.
                Text("Next dose from \(timeOfDay(next))")
                    .font(LiddFont.footnote())
                    .foregroundColor(.liddSecondary)
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .padding(.bottom, 4)
            }
            // Back from the 2026-09 trim (backlog item 12): the only figure
            // anywhere that answers "how much is already in me" without opening
            // the app. "1 of 2" only when the user entered a max — the widget
            // states a limit only when it was given one — and the same "of …
            // in 24 h" shape `MedicationInput` uses.
            let units = dose.unitsInWindow(at: now)
            Text(dose.maxPerDay.map { "\(unitsText(units)) of \(unitsText($0))" } ?? unitsText(units))
                .font(LiddFont.fixed(17))
                .foregroundColor(.liddPrimary)
                .lineLimit(1)
            Text("in 24 h")
                .font(LiddFont.caption())
                .foregroundColor(.liddSecondary)
                .lineLimit(1)
        }
    }
}

/// The app's mark, in the bottom-right corner — the one corner empty in every
/// state (Sunny, 2026-09-01). A template silhouette in the accent sage: the
/// brand's own colour on the brand's own mark, not a control.
private struct LiddMark: View {
    /// The gutter the content leaves clear for it. The mark is an overlay and
    /// takes no layout space, so without this the text runs underneath it.
    static let reservedWidth: CGFloat = 26

    var size: CGFloat = 19
    var body: some View {
        if let image = UIImage(named: "LiddMark") {
            Image(uiImage: image)
                .renderingMode(.template)
                .resizable()
                .aspectRatio(contentMode: .fit)
                .frame(width: size, height: size)
                .foregroundColor(.liddAccent)
                .opacity(0.85)
                .accessibilityHidden(true)
        }
    }
}

struct LiddWidgetView: View {
    @Environment(\.widgetFamily) private var family
    let entry: LiddEntry

    var body: some View {
        content
            .padding(.trailing, LiddMark.reservedWidth)
            // Top-left in every state, mark fixed bottom-right: a diagonal,
            // not a stack floating in the middle (Sunny, 2026-09-01).
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .overlay(alignment: .bottomTrailing) { LiddMark() }
            .liddContainerBackground()
    }

    @ViewBuilder
    private var content: some View {
        if family == .systemMedium, let dose = entry.snapshot?.dose {
            HStack(alignment: .top, spacing: 14) {
                StateBlock(snapshot: entry.snapshot, entryDate: entry.date)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
                Rectangle()
                    .fill(Color.liddRaised)
                    .frame(width: 1)
                DoseBlock(dose: dose, now: entry.date)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            }
        } else if family == .systemMedium {
            StateBlock(
                snapshot: entry.snapshot,
                entryDate: entry.date,
                prominent: entry.snapshot?.ongoing == nil
            )
        } else {
            StateBlock(snapshot: entry.snapshot, entryDate: entry.date)
        }
    }
}

private extension View {
    /// iOS 17 stopped letting a widget paint its own background directly and
    /// wants `containerBackground`, which is also what the Lock Screen and
    /// StandBy tint against. Below 17 the padding has to be drawn by hand,
    /// since the system supplied it only from 17 onward.
    @ViewBuilder
    func liddContainerBackground() -> some View {
        if #available(iOS 17.0, *) {
            self.containerBackground(Color.liddSurface, for: .widget)
        } else {
            self.padding(16).background(Color.liddSurface)
        }
    }
}

// MARK: - Widget

struct LiddStatusWidget: Widget {
    let kind = "LiddStatusWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: LiddProvider()) { entry in
            LiddWidgetView(entry: entry)
        }
        .configurationDisplayName("Lidd")
        .description("Where an attack is now, and when you last took something.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct LiddWidgetBundle: WidgetBundle {
    var body: some Widget {
        LiddStatusWidget()
    }
}
