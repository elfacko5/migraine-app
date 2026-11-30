# Lidd case study: trimmed copy (draft 2026-11-29)

> v4 is v3 with five review fixes (see the notes at the end). v3 was v2 cut from about 2,300
> visible words to about 1,440, so it reads at about the same length as the platform and T2D
> cases. Same sections and order. `[Image]` blocks say what goes
> there and give the caption. `[Check]` marks something only you can confirm before
> publishing. The file map for every image is in v2's publishing notes.

---

## Hero

# Lidd: an attack diary that keeps an honest record when you can't think straight

Solo, AI-directed design and build · Personal-use iOS app · 2026 · 7 min read

**Challenge.** A migraine can flare and fade for hours, and logging it mid-attack is the
last thing you want to do. But those logs drive diagnosis and treatment, and every tracker
I tried reduced an attack to one form and one number, filled in once it was over.

**My role.** Everything, end to end: the problem, the interaction model, artwork, the
design system and the build (web, native iOS, Supabase). I made a 113-board redesign with
Claude, and Claude Code wrote the code under rules I set.

**Impact.** I log every attack with it. Lidd stores each attack as a series of readings,
and those readings showed a medication that never broke the plateau. That changed the
treatment plan.

**Project skills:** iOS · Behavioural design · Accessibility · Design systems · Design
review · AI-directed design and build (Claude, Claude Code)

`[Image]` Today, Logs and Insights side by side, attack mode on in the third phone.
*Image 1. Lidd today. The strip above the tab bar means attack mode is on.*

---

## 1. The insight

### An attack recorded as a series of readings

The clinic's paper diary and every app I tried worked the same way: one form, one severity
score, filled in from memory once the attack is over. A neurologist wants to know how the
pain moved, how long it held and whether the medication did anything.

So Lidd records an attack as a series of readings. Each needs only three things: the time,
where it hurts (any of twenty head zones) and how bad it is, from 1 to 10. Everything else
is optional. "No change" counts as a reading, and that is what makes a plateau visible.

In the attack below, the first dose didn't move the pain; only the second did. On paper,
it would have been one number: the attack at its worst.

`[Image]` `plateau-lidd-vs-paper`
*Image 2. One real attack in Lidd, and the same attack on paper.*

The rest of the project protects that record. Lidd has to get accurate readings from
someone in pain and keep each one exactly as it was logged.

---

## 2. Designing for someone mid-attack

### Logging during an attack

During an attack, light hurts, nausea comes and goes and holding a thought is hard. Three
decisions shape the screens used then:

- **Two required steps.** Logging an attack has five steps. Only two need an answer: when
  it started, and where it hurts and how badly. Medication, symptoms, reliefs and triggers
  are optional, and Next moves past them.
- **Reminders that space out.** The first reminder comes an hour after logging, then one
  every two hours. "No change" can be answered from the notification on the lock screen or
  a paired Apple Watch.
- **Blank fields on every update.** Each update is a new reading of how the attack is
  right now. Pre-filled answers would make the last reading the easiest one to repeat.

The palette is warm and low in glare. I measured every colour pair against WCAG on each
surface. The text colour the research recommended read as glare on the phone, so I
lowered it and measured again.

### Attack mode and its control

Attack mode is a third theme: darker and warmer, with body text of at least 20px and no
animation. You can turn it on yourself or have it turn on when you log an attack. Not every
attack brings light sensitivity, so it stays optional.

The control for it took five versions. A floating button covered content, and a band at the
top made the enlarged screen top-heavy. The last round compared four placements at the
bottom. The shipped version is a strip joined to the tab bar, shown on every tab while
attack mode is on.

`[Image]` `attack-mode-placements`
*Image 3. Four placements for "Attack mode on". The strip joined to the tab bar won.*

---

## 3. What Lidd reports

### The rule behind most design decisions

People trust a health diary when it shows exactly what they told it. So **Lidd records what
you report and counts it, and leaves conclusions to you and your doctor.**

- **Short attacks are flagged.** An attack under five minutes is likely a mis-tap. Lidd
  asks whether to keep or delete it, and counts it everywhere until you answer.
- **Attacks that end in sleep have no end time.** If the pain was gone by morning, the
  attack is marked "ended in sleep" and left out of every length figure.
- **Edits are time-limited.** How an attack felt can be changed for 48 hours, the end time
  for 7 days. After that, memory is reconstruction.

`[Image]` `record-not-verdict`: the plateau attack's pain chart and dose rows beside the
3-minute attack's "Under 5 minutes" card.
*Image 4. Every figure on these screens is something you reported, or a count of it.*

---

## 4. Checking an AI-made redesign

### Where I adopted, changed and refused

In November I redesigned the app with Claude: 113 boards covering every screen and flow.
Before building any of it, I checked every board against what the stored data can say,
the accessibility floor and the clinical rules. Twelve calls
needed a decision. Four show the range:

| The board proposed | Decision | Why |
|---|---|---|
| "Did it help?" asked for every dose | **Changed** | Lidd already takes a pain reading two hours after a dose and works the answer out from it. I kept the question as a label and filled it in from the two-hour reading. |
| A redder high-severity colour | **Refused** | It measured 4.20:1 on a raised card, below the 4.5:1 floor the palette holds everywhere. |
| Quiet hours, 23:00–07:00 | **Refused** | It would silence reminders during a night attack, when a reading matters most. |
| Purple and blue in Insights charts | **Adopted, with a limit** | Insights isn't opened mid-attack, so the no-blue rule bends there only. I added the system the boards lacked: one colour per subject. |

`[Image]` `redesign-review-table`, cut to these four rows.
*Image 5. Four of twelve calls. The other eight are listed underneath.*

The Attack detail board shows why the checking matters. Its attack ended in sleep. The
board still gave it a length ("23 h"), drew the line falling to zero after the last reading and
labelled a column "At the end" for readings taken hours earlier. Each looked right and told
the user something untrue. The shipped screen says "ended in sleep", draws nothing after
the last reading and calls the column "Last logged".

`[Image]` `detail-board-vs-shipped`
*Image 6. The board, and what shipped. Each red mark is something the data didn't say.*

---

## 5. Leading the build

### A team of one designer and one AI

Claude Code wrote the code. I set the rules and the review gates, and I made the final call
on every decision:

- **Rules and a decision log.** One file of rules, read before every task, and a
  2,600-line dated log: decision, why, what was rejected. A later change can't quietly undo
  an earlier decision or tidy a bug back in.
- **A design system in code.** Radius, size and padding use named roles such as card,
  control and sheet.
  A checklist is read before any new UI, because the most common failure was rebuilding a
  component that already existed.
- **Review gates.** A type check, a lint run that must report zero and an independent
  review after any change to stored data, sync, counts or warnings.
- **The phone decides.** The keyboard behaviour in the medication flows was argued three
  ways on paper. Measured on the phone, one setting took 948 ms to respond and another
  78 ms, and that settled it.

`[Image]` One decision-log entry, cropped and readable: heading, decision, why, rejected.
*Image 7. One entry from the decision log. Every rule in the app has one.*

---

## 6. The release decision

### What a public version keeps

Under the EU Medical Device Regulation, software that only records and displays a
patient's data generally isn't a medical device. Software that interprets it likely is: classing a
month as chronic, flagging medication overuse, judging whether a treatment works.

My own build does all three, and my doctor reviews what it shows me. A stranger would have
no clinician checking the output, so the public version is a diary and a doctor report.

- **It keeps** attack days, medication days, doses and the shape of each attack.
- **It removes** dose-limit checks, overuse warnings, the chronic colour, response labels
  and "% fewer".

---

## 7. What I'd do differently

I'd measure on the device sooner. My most expensive mistakes were problems I solved twice,
because I reasoned from a screenshot before testing on the phone, or because a rule
wasn't written down the first time. The decision log came from that. It's the habit I'd
bring to any team: write down the reason for each decision where the next person will read
it.

---

**Next case study:** One template, many patient apps

---

## Notes for publishing (not page copy)

- **Style pass (2026-11-26):** no "X, not Y" / "X, never Y" / "X rather than Y" phrasing,
  and headings state facts. Section 3 is now "What Lidd reports", section 6 "The release
  decision". Section 2's bullets were corrected: logging has five steps, two required (when
  it started; where it hurts and how badly), and no shortcut to finish from step one.
- **Section 4 reframed (2026-11-26):** the boards were your own, made with Claude, so the
  section is now self-critique of an AI-made redesign, and the hero, byline and Project
  skills say so. The page doesn't say which Claude account; that detail doesn't help a
  reader.
- **Cut from v2 on purpose:** the hero's "In numbers" line (the 2,600-line log moved into
  section 5, the 113 boards are in section 4); the five-step attack-mode list
  (now two sentences and Image 3); the dose-help bullet in section 3 (it lives in the
  section 4 table); the "attack, not migraine" and no-streaks bullets (the streak reversal
  needs more defending than one line allows); two table rows (five-step end flow, token
  batch); the Insights colour visual (now a line in the table); the native-layer paragraph
  in section 5 (widget, Siri, reminders); the palette detail in section 2; "Still to
  do" in section 6.
- **Image 4 is `record-not-verdict`** (from `record-not-verdict.html`, rendered by
  `compose.mjs`). Its dose rows are the plateau attack's real figures (Paracetamol 7 → 7,
  Sumatriptan 9 → 4 helped), not the "5 → 3" placeholder v2 described.
- **`redesign-review-table` needs re-rendering** with the four rows above, and its caption
  now says "other eight". In `review-table.html`, also change the title from "Reviewing a
  113-board redesign" to match section 4, and the lede from "Five of the calls, and the
  batch" to the four rows.
- **Project skills** reworked from the live page: added design systems and design review
  (sections 4 and 5), dropped "Web", and "AI-assisted" became "AI-directed" to match the byline.
- **Image count is 7.** If you need fewer, drop Image 7 before any other.
- `[Check]` Confirm the lock-screen and Apple Watch "No change" answers on the current build.
- **Don't claim** public release, user numbers or clinical validation.
- **Review fixes (2026-11-29):** hero impact no longer names your own dose change; WCAG line
  says who measured; the "Changed" table row reworded; section 5 drops the engineering-team
  comparison; section 6 says "only records and displays" (summarising is borderline under MDR).
- `[Check]` Has anyone besides you used or tested Lidd? If yes, add one line to the hero's
  Impact. If no, add one line to section 7 on what you'd test first, and with whom.
