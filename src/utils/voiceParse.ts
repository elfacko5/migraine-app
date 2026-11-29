// Turns a raw dictated transcript (from the Siri Shortcut deep link — see
// the `voice` query param handling in App.tsx) into a best-effort draft for
// `VoiceReview` to read back and the v4 flows to prefill. This is deliberately low-precision:
// simple keyword/substring matching against the user's own chip lists, not
// real NLP. The raw transcript is always kept verbatim in `note` so nothing
// said is ever lost even when the structured parse misses something — the
// wizard still walks the user through every step to confirm before saving.

export interface VoiceDraft {
  areas: Record<string, number>;
  symptoms: string[];
  reliefs: string[];
  triggers: string[];
  medication: { name: string; dose: string } | null;
  /**
   * Every dose heard, in spoken order, with names corrected against history.
   * `medication` is the first of these — the one the wizard's single field
   * holds. Any dose carrying a time of its own becomes a reading of its own,
   * because that is what a dose is: an event, not an attribute of the attack.
   */
  doses: VoiceDose[];
  note: string;
  // Human-readable "here's what we heard" lines for the prefill banner.
  matched: string[];
  /**
   * Whether a severity was actually heard, as opposed to `DEFAULT_SEVERITY`
   * being filled in. Siri's dictation stops on its own and routinely cuts
   * people off mid-sentence — usually before the severity, since it tends to
   * come last — so this is the common case, not an edge one.
   *
   * It matters because a guessed number is indistinguishable from a spoken one
   * once it is in `areas`, and this is a health record. The banner says so, and
   * the wizard won't offer its one-tap save until someone has looked at it.
   *
   * This is the *all* of `severityHeardFor` — true only when every area's
   * severity was actually said. Use it to gate the one-tap save; use
   * `severityHeardFor` to describe an individual area.
   */
  severityHeard: boolean;
  /**
   * Per area: was its severity actually said, or is it `DEFAULT_SEVERITY`?
   *
   * The review screen needs this rather than the single flag above, because
   * the two disagree constantly. "Left eye seven left jaw six top of head nine
   * and the back of the neck" states three severities and omits one — driving
   * every row off the global flag labelled all four "no severity heard",
   * including the eye whose seven was sitting in the transcript quoted
   * directly underneath. Telling someone their own clearly-spoken number
   * wasn't heard is the same class of lie as inventing one.
   */
  severityHeardFor: Record<string, boolean>;
  /**
   * Per area: was its side actually said? False for both halves of a sided
   * zone named without one — "temple eight" selects Temple left *and* Temple
   * right, by the rule in docs/voice-parsing.md, and the review screen says
   * so on the row instead of presenting two temples as heard.
   */
  sideHeardFor: Record<string, boolean>;
  /**
   * When the attack started (ISO), from Siri's answer to "when did it
   * start?". `null` means nothing usable was said, and the form keeps its
   * "Just now" default.
   *
   * A clock time rather than "minutes ago": the screen that shows it renders
   * later than the parse, and working a clock time back out of a rounded
   * offset showed spoken times a minute early.
   *
   * Parsed from its own answer, never from the pain sentence: "an hour ago"
   * contains a number, and feeding it through the severity parser would record
   * a severity of one.
   */
  startAt: string | null;
  /** "I woke up with it" — an onset flag, independent of the start time. */
  wokeWithMigraine: boolean;
  /**
   * The raw answer to "when did it start?", so the review screen can show what
   * was said when `startAt` is null. Otherwise an answer the parser
   * didn't understand ("last night") silently displays as "Just now".
   */
  startedText: string;
}

// Used when nothing in the transcript gives a severity. Mid-scale on purpose:
// it is a placeholder to be corrected, so it should not read as either alarming
// or dismissible.
export const DEFAULT_SEVERITY = 5;

interface VoiceParseOptions {
  painAreas: string[];
  symptoms: string[];
  reliefs: string[];
  triggers: string[];
  recentMeds: Array<{ name: string; dose: string }>;
  /** For an update: the ongoing attack's real start (ISO). A dose's clock
   *  time is placed against this, not against the answer to "when did it
   *  start?", which for an update says nothing about the attack. */
  attackStart?: string;
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

// The sided PAIN_AREAS base terms (see useUserPrefs.ts). 'Nose' and
// 'Top of head' have no side and are handled separately.
const AREA_TERMS = ['Forehead', 'Temple', 'Eye', 'Cheek', 'Jaw', 'Crown', 'Occiput', 'Nape', 'Neck'];

// The zones with no left/right. A mention of one names that zone directly
// rather than expanding into a left and a right, and `attackSide` reports no
// laterality for an attack recorded solely in them.
const SIDELESS_AREAS = ['Nose', 'Top of head'];

// Every area term as it is actually said, for the soundex guard below.
const AREA_WORDS = new Set([...AREA_TERMS, 'Nose'].map((t) => t.toLowerCase()));

// Nobody says "occiput". The zone names are anatomical because they have to be
// stable (see the pain-areas section), but people describe where it hurts in
// ordinary words, so those map onto the same terms and are matched first —
// "the back of my head" has to win before "head" can match anything else.
//
// "top of" and "back of" take a wildcard trailing word rather than requiring
// the literal "head": dictation mangled "top of my head" into "top of my
// Hedegård" (a name, not even a near-miss for "head" the way "Joe" is for
// "jaw" — soundex wouldn't have rescued it), and the phrase was dropped
// entirely, taking its severity with it. In a migraine transcript, "top of
// my ___" only ever means the top of the head, whatever ___ came out as —
// there's no other "top of my X" anyone would say here. It maps to the
// sideless 'Top of head' rather than to Crown left+right: the artwork draws
// the vertex as one region crossing the midline, so saying it selects that
// zone instead of inventing a side the user didn't give. "back of my ___" is
// genuinely ambiguous between head and neck, so `exclude` rules out the one
// case that means something else (a literal, correctly-heard "neck") and
// treats every other trailing word as "head" — the more likely of the two,
// and the dedicated "back of my neck" pattern below still wins when "neck"
// *was* heard clearly.
//
// The exclusion is a plain string check on the captured word, not a regex
// lookahead ahead of the optional "my "/"the " — a lookahead there can be
// satisfied by backtracking *past* "my" instead of past the real word (the
// engine tries skipping the optional group, finds "my" doesn't look like
// "neck" either, and happily captures "my" itself as the trailing word).
const AREA_SYNONYMS: Array<{ pattern: RegExp; term: string; exclude?: string }> = [
  { pattern: /\bback of (?:my |the )?(\S+)/g, term: 'Occiput', exclude: 'neck' },
  { pattern: /\bbase of (?:my |the )?skull\b/g, term: 'Occiput' },
  { pattern: /\btop of (?:my |the )?(\S+)/g, term: 'Top of head' },
  { pattern: /\bback of (?:my |the )?neck\b/g, term: 'Nape' },
  { pattern: /\bbrow\b/g, term: 'Forehead' },
  { pattern: /\bcheekbones?\b/g, term: 'Cheek' },
  { pattern: /\bsinus(?:es)?\b/g, term: 'Nose' },
];

/**
 * Soundex — the classic "sounds like" code: first letter, then consonants
 * mapped to digits with vowels dropped.
 *
 * Used only to rescue a mis-transcribed *pain area*. Dictation gets these wrong
 * in ways no amount of spelling comparison can follow — "jaw" came back as
 * "Joe" — but the candidate list is 8 fixed words, so matching on sound is safe
 * here in a way it wouldn't be against open vocabulary. It is stricter than
 * edit distance where it matters: "note" and "nose" share an edit but not a
 * sound, and "even" is nowhere near "eye".
 */
function soundex(word: string): string {
  const codes: Record<string, string> = {
    b: '1', f: '1', p: '1', v: '1',
    c: '2', g: '2', j: '2', k: '2', q: '2', s: '2', x: '2', z: '2',
    d: '3', t: '3',
    l: '4',
    m: '5', n: '5',
    r: '6',
  };
  const letters = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!letters) return '';
  let result = letters[0].toUpperCase();
  let previous = codes[letters[0]] ?? '';
  for (const letter of letters.slice(1)) {
    const code = codes[letter] ?? '';
    // 'h' and 'w' don't break a run of the same code; vowels do.
    if (code && code !== previous) result += code;
    if (letter !== 'h' && letter !== 'w') previous = code;
    if (result.length === 4) break;
  }
  return result.padEnd(4, '0');
}

function sharedPrefixLen(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

// Minimum shared-prefix length before two words count as "close enough" —
// below this, short common words (a, me, my, an, in...) would trivially
// prefix-match all sorts of unrelated symptom/trigger names.
const MIN_STEM_MATCH = 4;

// Loose match: exact substring, or every word of `needle` has some word in
// `haystack` sharing at least a 4-letter prefix — catches "nauseous" for
// "Nausea", "sensitive to light" for "Light sensitivity", etc. without a
// real stemmer. Needle words shorter than that (e.g. "eye", "jaw") instead
// require an exact word match, since a short prefix is too easy to hit by
// accident.
function fuzzyIncludes(haystack: string, needle: string): boolean {
  const h = haystack.toLowerCase();
  const n = needle.toLowerCase();
  if (h.includes(n)) return true;
  const hayWords = h.split(/[^a-z]+/).filter(Boolean);
  const needleWords = n.split(/[^a-z]+/).filter(Boolean);
  if (needleWords.length === 0) return false;
  return needleWords.every((nw) => {
    if (hayWords.includes(nw)) return true;
    if (nw.length < MIN_STEM_MATCH) return false;
    return hayWords.some((hw) => hw.length >= MIN_STEM_MATCH && sharedPrefixLen(nw, hw) >= MIN_STEM_MATCH);
  });
}

function extractSeverity(text: string): number | null {
  const explicit =
    text.match(/(?:severity|pain(?:\s+level)?|level)\D{0,10}(\d{1,2})/i) ??
    text.match(/(\d{1,2})\s*(?:\/|out of)\s*10/i);
  if (explicit) {
    const n = parseInt(explicit[1], 10);
    if (n >= 1 && n <= 10) return n;
  }
  for (const [word, val] of Object.entries(NUMBER_WORDS)) {
    const re = new RegExp(`(?:severity|pain|level)\\D{0,10}\\b${word}\\b`, 'i');
    if (re.test(text)) return val;
  }
  if (/\b(worst|unbearable|excruciating)\b/i.test(text)) return 10;
  if (/\b(severe|really bad|awful|intense)\b/i.test(text)) return 8;
  if (/\b(moderate|medium)\b/i.test(text)) return 5;
  if (/\b(mild|slight|light)\b/i.test(text)) return 3;
  // Last resort: any bare 1–10 anywhere, spelled out or not.
  return firstNumberIn(text);
}

// Siri transcribes a spoken number as a word about as often as a digit — "right
// eye eight" rather than "right eye 8" — and which one you get isn't something
// the user can control or even see. Treating only digits as numbers meant a
// severity that was clearly said got recorded as the default instead.
const NUMBER_TOKEN = new RegExp(`\\b(10|[1-9]|${Object.keys(NUMBER_WORDS).join('|')})\\b`, 'i');

function firstNumberIn(text: string): number | null {
  const m = text.match(NUMBER_TOKEN);
  if (!m) return null;
  const digits = parseInt(m[1], 10);
  if (!Number.isNaN(digits)) return digits >= 1 && digits <= 10 ? digits : null;
  return NUMBER_WORDS[m[1].toLowerCase()] ?? null;
}

/**
 * "850" for "8:50". Dictation drops the colon from a spoken clock time often
 * enough to matter — "around 850 tonight" left an attack's start unplaced
 * (2026-11-29). Read as a clock time only where one is plainly meant: after
 * at/around/about, or before am/pm or a part of day. Never before a unit
 * ("about 100 mg"), and only when the hour and minutes are real.
 */
function joinedClock(text: string): string {
  return text.replace(
    /\b(at|around|about)?(\s*)\b(\d{1,2})(\d{2})\b(?!\s*(?:mg|ml|mcg|g|milligrams?|units?)\b)(?=(\s*(?:a\.?m\b|p\.?m\b|in the|this|tonight|last|yesterday))?)/gi,
    (all, lead: string | undefined, gap: string, h: string, m: string, dayPart: string | undefined) => {
      if (!lead && !dayPart) return all;
      if (parseInt(h, 10) > 23 || parseInt(m, 10) > 59) return all;
      return `${lead ?? ''}${gap}${h}:${m}`;
    },
  );
}

// Words dictation writes in place of a number said straight after a body
// part: "right forehead sex" (six), "right I ate" (eye eight) — both from one
// real entry, 2026-11-29. Only taken where a severity sits: straight after an
// area word, and followed by the end of a clause or the next area, so "from
// my temple to my eye" keeps its "to".
const NUMBER_HOMOPHONES: Record<string, string> = {
  ate: 'eight', sex: 'six', sax: 'six', for: 'four', fore: 'four',
  to: 'two', too: 'two', won: 'one', then: 'ten',
};
const AREA_SAID = '(?:forehead|temple|eye|cheek|cheekbone|jaw|crown|occiput|nape|neck|nose|head)';

/**
 * Puts back what dictation broke in a pain description, before areas and
 * severities are read from it:
 * - "right I ate" → "right eye eight": an "I" straight after a side word and
 *   before a number is the eye. Only then — "Right, I took…" keeps its "I".
 * - "forehead sex" → "forehead six" (`NUMBER_HOMOPHONES`).
 * Lengths change, so this runs on the copy the areas are read from, and
 * nothing indexes into the original afterwards.
 */
function undoMishearings(text: string): string {
  const homophones = Object.keys(NUMBER_HOMOPHONES).join('|');
  const numberish = `(?:10|[1-9]|${Object.keys(NUMBER_WORDS).join('|')}|${homophones})`;
  return text
    .replace(new RegExp(`\\b(left|right|write|rite)\\s+i\\b(?=\\s+${numberish}\\b)`, 'gi'), '$1 eye')
    .replace(
      new RegExp(`\\b(${AREA_SAID})\\s+(${homophones})\\b(?=\\s*(?:[.,;!?]|$|and\\b|left\\b|right\\b|${AREA_SAID}\\b))`, 'gi'),
      (_all, area: string, word: string) => `${area} ${NUMBER_HOMOPHONES[word.toLowerCase()]}`,
    );
}

const COUNT_WORDS = `\\d+|${Object.keys(NUMBER_WORDS).join('|')}|a|an`;

// Clock hours go past ten, unlike severities.
const CLOCK_WORDS: Record<string, number> = { ...NUMBER_WORDS, eleven: 11, twelve: 12 };

function countFrom(token: string): number | null {
  if (token === 'a' || token === 'an') return 1;
  const n = parseInt(token, 10);
  return Number.isNaN(n) ? (NUMBER_WORDS[token] ?? null) : n;
}

/**
 * Turns Siri's answer to "when did it start?" into minutes before now.
 *
 * Kept deliberately narrow — the handful of ways people actually answer that
 * question out loud. Anything it doesn't recognise returns null and the form
 * keeps its "Just now" default rather than inventing a time, on the same
 * principle as the severity: a wrong timestamp in a health record is worse
 * than an obvious blank.
 */
export function parseStartOffset(text: string, now: number = Date.now()): number | null {
  const t = joinedClock(text.toLowerCase());
  if (/\bjust started\b|\bjust now\b|\bright now\b|^\s*now\b/.test(t)) return 0;
  if (/\bhalf an hour\b|\bhalf hour\b/.test(t)) return 30;

  // Which day, and which half of it — read once, up here, because *every*
  // clock-time branch below needs them. They used to be read only by the
  // spoken-hour branch at the bottom, so a numeric hour silently ignored both:
  // "Yesterday at 10:30" recorded this morning, and "last night at 10:30"
  // recorded 10:30 today instead of 22:30 yesterday. A start time a day out is
  // exactly the kind of quiet wrongness this parser is meant to refuse.
  const pm = /\b(pm|p\.m\.|evening|tonight|afternoon|night)\b/i.test(t);
  const am = /\b(am|a\.m\.|morning)\b/i.test(t);
  const lastNight = /\blast night\b|\byesterday\b/i.test(t);
  const daysBack = lastNight ? 1 : 0;

  // "About noon" is a clock time that contains no number, so nothing else here
  // catches it. Yesterday's if the hour hasn't come round yet today.
  const named = /\bnoon\b|\bmidday\b/.test(t) ? 12 : /\bmidnight\b/.test(t) ? 0 : null;
  if (named !== null) return minutesSince(named, 0, daysBack, now);

  const hours = t.match(new RegExp(`\\b(${COUNT_WORDS})\\s+(?:and a half\\s+)?(?:hour|hr)`, 'i'));
  if (hours) {
    const n = countFrom(hours[1]);
    if (n !== null) return /and a half/.test(hours[0]) ? n * 60 + 30 : n * 60;
  }

  const mins = t.match(new RegExp(`\\b(${COUNT_WORDS})\\s+(?:minute|min)`, 'i'));
  if (mins) {
    const n = countFrom(mins[1]);
    if (n !== null) return n;
  }

  // A clock time — "at 7:30 am", "7.30", "at 8pm". Checked last so it can't
  // steal the number out of "two hours ago".
  const clock = t.match(/\b(\d{1,2})[:.](\d{2})\s*(a\.?m\.?|p\.?m\.?)?|\b(\d{1,2})\s*(a\.?m\.?|p\.?m\.?)/i);
  if (clock) {
    let hour = parseInt(clock[1] ?? clock[4], 10);
    const minute = clock[2] ? parseInt(clock[2], 10) : 0;
    const suffix = (clock[3] ?? clock[5] ?? '').toLowerCase().replace(/\./g, '');
    if (hour > 23 || minute > 59) return null;
    // An explicit am/pm suffix wins; failing that, a part-of-day word decides.
    // "last night at 10:30" is 22:30, and reading it as 10:30 put a dose
    // twelve hours out with nothing on screen to suggest it was a guess.
    if (suffix) {
      if (suffix.startsWith('p') && hour < 12) hour += 12;
      if (suffix.startsWith('a') && hour === 12) hour = 0;
    } else {
      if (pm && hour < 12) hour += 12;
      if (am && hour === 12) hour = 0;
    }
    // minutesSince rolls a time that hasn't come round yet back a day of its
    // own accord — you can't have started a migraine later today.
    return minutesSince(hour, minute, daysBack, now);
  }

  // A spoken clock time — "last night around nine", "this morning at seven".
  // Siri writes the hour as a word here, and the part of day is what makes it
  // unambiguous, so one is required: a bare "nine" could be either end of the
  // day and guessing would put the attack twelve hours out.
  if (pm || am || lastNight) {
    const spoken = t.match(new RegExp(`\\b(\\d{1,2}|${Object.keys(CLOCK_WORDS).join('|')})\\b`, 'i'));
    if (!spoken) return null;
    const parsed = parseInt(spoken[1], 10);
    let hour = Number.isNaN(parsed) ? CLOCK_WORDS[spoken[1].toLowerCase()] : parsed;
    if (hour === undefined || hour > 23) return null;
    if (pm && hour < 12) hour += 12;
    if (am && hour === 12) hour = 0;
    return minutesSince(hour, 0, daysBack, now);
  }
  return null;
}

/**
 * Minutes since the most recent occurrence of a clock time, today or yesterday.
 *
 * **Not rounded, and measured from the caller's `now`.** It used to round to
 * whole minutes against its own clock read, and the review screen then worked
 * the clock time back out of "minutes ago" a moment later: "6:45" said at
 * 21:46:40 is 181.7 minutes, rounded to 182, which is 18:44:40 — shown as
 * 18:44. About half of all spoken clock times came back a minute early
 * (2026-11-29). An exact figure against one shared `now` lands back on the
 * minute that was said.
 */
function minutesSince(hour: number, minute: number, daysBack = 0, nowMs: number = Date.now()): number {
  const at = new Date(nowMs);
  at.setHours(hour, minute, 0, 0);
  if (daysBack) at.setDate(at.getDate() - daysBack);
  if (at.getTime() > nowMs) at.setDate(at.getDate() - 1);
  return (nowMs - at.getTime()) / 60_000;
}

// "I woke up with it" answers *when* it started without giving a time, and the
// form has a dedicated flag for exactly that.
const WOKE_RE = /\bwoke\b|\bwoken\b|\bwaking up\b|\bwoke up\b/i;

interface AreaResult {
  areas: Record<string, number>;
  /** Per area: was its severity actually said, or is it the default? */
  heard: Record<string, boolean>;
  /** Per area: was its side said, or did a side-less mention select both? */
  sideHeard: Record<string, boolean>;
}

/**
 * `snapshot.areas` holds a severity per zone, and people speak that way too —
 * "right eye eight and forehead seven" is two readings, not one. So each
 * mentioned area takes the first number said *after* it and before the next
 * area is mentioned, which is the order these come out in naturally.
 *
 * A number said before any area ("eight out of ten, right eye and forehead")
 * lands in no forward window, so `fallback` — the severity read from the
 * sentence as a whole — covers it and every area shares it, which is what was
 * meant.
 */
function extractAreas(text: string, painAreas: string[], fallback: number | null): AreaResult {
  const lower = text.toLowerCase();
  const areas: Record<string, number> = {};
  const heard: Record<string, boolean> = {};
  const sideHeard: Record<string, boolean> = {};

  // Every *occurrence* of every area term, in spoken order. Not just the first:
  // "left eye nine right eye seven" mentions the eye twice with different
  // severities, and taking only the first match collapsed them into one
  // reading that then had to cover both sides.
  const mentions: Array<{ term: string; start: number; end: number }> = [];
  const collect = (term: string) => {
    const t = term.toLowerCase();
    let from = 0;
    // The word was found but belongs to a phrase another zone claimed. It is
    // not "missing", so neither rescue below may run for it — see the return
    // after this loop.
    let claimedElsewhere = false;
    for (;;) {
      const i = lower.indexOf(t, from);
      if (i < 0) break;
      from = i + t.length;
      // A span an everyday phrasing already claimed is not looked at again.
      // The synonyms run first precisely so a phrase is read whole, and the
      // word inside one is part of that phrase, not a second mention of
      // something else: "the back of my neck" is the nape, and left to itself
      // this loop added a Neck reading beside it at the same severity.
      // ("cheekbones" did the same to Cheek, harmlessly, for as long as the
      // synonym and the term agreed.)
      if (mentions.some((x) => i < x.end && from > x.start)) {
        claimedElsewhere = true;
        continue;
      }
      mentions.push({ term, start: i, end: from });
    }
    // Both rescues below exist for a term whose word never appeared — a
    // mis-transcription ("Joe" for jaw) or a variant ("occipital"). A word that
    // *did* appear inside another zone's phrase is neither, and letting it fall
    // through put the sentence-wide fallback severity on it: "the back of my
    // neck three" came back as Nape 3 **and** Neck 3, which is the exact bug
    // the span guard above was added to stop, arriving one branch later.
    if (claimedElsewhere) return;
    if (mentions.some((m) => m.term === term)) return;

    // Nothing literal: try what it sounds like, word by word, so a
    // mis-transcription still lands on the right zone *and* in the right place
    // — position matters, because it's what scopes the severity that follows.
    //
    // Only accepted when a number follows closely, which is the shape this is
    // rescuing ("Joe six" for "jaw six"). Sound alone is too generous —
    // "nap" and "nape" are the same code, and so are "check" and "cheek" — but
    // an ordinary word that happens to rhyme with a body part is very unlikely
    // to be followed by a severity.
    const code = soundex(term);
    for (const m of lower.matchAll(/[a-z]{3,}/g)) {
      const end = m.index + m[0].length;
      if (soundex(m[0]) !== code) continue;
      if (firstNumberIn(lower.slice(end, end + 15)) === null) continue;
      // Never sound-match a word another area has already claimed literally.
      // "neck" and "nose" share a soundex code (N200), so "the back of the
      // neck three" matched Nape correctly *and* invented a Nose reading at
      // the same severity — the number after it satisfies the guard above,
      // which exists for "Joe six" and can't tell the two cases apart. A word
      // sitting inside an existing mention was heard correctly; it needs no
      // rescue, and the synonyms run before this so the span is already there.
      // (The N200 pair is now guarded twice: see AREA_WORDS below, which
      // covers the bare "neck seven" the synonyms no longer claim.)
      if (mentions.some((x) => m.index < x.end && end > x.start)) continue;
      // Nor sound-match a word that is *itself* another area's name. "Neck"
      // and "Nose" are both N200, and since the neck became a zone of its own
      // the pair is mutually confusable in a way the overlap guard above can't
      // settle: whichever is collected first claims the other's word, so "neck
      // seven" reported a nose and "nose seven" a neck, depending only on the
      // order of AREA_TERMS. A word spelled exactly like a zone was heard
      // correctly and needs no rescue.
      if (m[0] !== t && AREA_WORDS.has(m[0])) continue;
      mentions.push({ term, start: m.index, end });
    }
    if (mentions.some((m) => m.term === term)) return;

    // Last resort: a prefix match with no position to scope from
    // ("occipital" for Occiput), which takes the sentence-wide severity.
    if (fuzzyIncludes(lower, t)) {
      mentions.push({ term, start: lower.length, end: lower.length });
    }
  };
  // Everyday phrasings first, so "the back of my head" is already claimed
  // before the anatomical terms are looked for.
  for (const { pattern, term, exclude } of AREA_SYNONYMS) {
    for (const m of lower.matchAll(pattern)) {
      // Trailing punctuation is part of the captured word — "\S+" grabs
      // "neck." at the end of a sentence, which didn't equal "neck" and so
      // slipped past the exclusion, giving "the back of the neck." both an
      // Occiput reading and the Nape one it actually meant.
      if (exclude && m[1]?.replace(/[^\p{L}]+$/u, '') === exclude) continue;
      mentions.push({ term, start: m.index, end: m.index + m[0].length });
    }
  }
  if (painAreas.includes('Nose')) collect('Nose');
  for (const term of AREA_TERMS) collect(term);
  mentions.sort((a, b) => a.start - b.start);

  // Every "left"/"right" in the sentence, so each mention can take the nearest
  // one. A fixed window either side isn't enough once two sided mentions sit
  // next to each other — in "left eye nine right eye", both side words fall
  // inside both windows, and only proximity tells them apart.
  // "write"/"rite" are how dictation renders "right" often enough to matter —
  // it turned "right jaw" into "Write jaw", which then read as no side at all
  // and selected both. Nothing else in a migraine description says "write".
  const sideWords: Array<{ side: 'left' | 'right'; start: number; end: number }> = [];
  for (const m of lower.matchAll(/\b(left|right|write|rite)\b/g)) {
    sideWords.push({
      side: m[1] === 'left' ? 'left' : 'right',
      start: m.index,
      end: m.index + m[1].length,
    });
  }
  const SIDE_RANGE = 20;
  // English puts the side word *before* the area it describes — "right eye",
  // "left side of the jaw" — so a mention that follows the word beats one that
  // precedes it even when the preceding one is closer in raw characters. This
  // penalty is what expresses that: it's added to a backward match's distance,
  // and being >= SIDE_RANGE it means any forward candidate in range wins.
  //
  // Without it, "right eye eight left side of the jaw seven" put the "left"
  // on the *eye* (7 chars back, past "eight") rather than the jaw (13 chars
  // forward, past "side of the"). The eye then held both "right" and "left",
  // which reads as no side at all and selected both eyes, while the jaw was
  // left unsided and selected both jaws — four areas from two that were each
  // clearly given one side, with severities the user never said attached to
  // the two invented ones.
  const BACKWARD_PENALTY = SIDE_RANGE;

  // Each side word belongs to whichever mention it's nearest, rather than each
  // mention grabbing any side word in range. Otherwise the "right" in "right
  // eye seven forehead three" is close enough to reach the forehead as well,
  // and an unsided area silently becomes one-sided.
  const claimed = new Map<number, Set<'left' | 'right'>>();
  for (const word of sideWords) {
    let owner = -1;
    let bestScore = Infinity;
    mentions.forEach((mention, i) => {
      const forward = word.end <= mention.start;
      const distance = forward ? mention.start - word.end
        : word.start >= mention.end ? word.start - mention.end
        : 0;
      if (distance > SIDE_RANGE) return;
      const score = forward ? distance : distance + BACKWARD_PENALTY;
      if (score >= bestScore) return;
      bestScore = score;
      owner = i;
    });
    if (owner < 0) continue;
    if (!claimed.has(owner)) claimed.set(owner, new Set());
    claimed.get(owner)!.add(word.side);
  }

  // Neither side mentioned (or both) means both, so nothing is silently
  // dropped — the picker makes it trivial to correct.
  const sidesFor = (i: number): Array<'left' | 'right'> => {
    const sides = claimed.get(i);
    return sides && sides.size === 1 ? [...sides] : ['left', 'right'];
  };

  // A number stated for one area must never stand in for another. When
  // mentions carry *different* numbers of their own, the sentence-wide
  // fallback is switched off and an area without one is reported as not
  // heard — "Joe six left eye for left forehead nine" (jaw six, left eye
  // four) otherwise handed the jaw's six to the eye, inventing a severity
  // that reads exactly like a spoken one.
  //
  // The fallback still applies when *no* mention has its own number, which is
  // the "eight out of ten, right eye and forehead" case: one severity, and it
  // genuinely covers everything mentioned.
  const ownSeverities = mentions.map((mention, i) => {
    const next = mentions[i + 1];
    let window = lower.slice(mention.end, next ? next.start : lower.length);
    // A severity window stops where the sentence turns to medication. Numbers
    // after "I took" are quantities — "in the back of my head ten. I took two
    // tablets…" came back with "ten" as "then", and the last area helped itself
    // to the two out of "two tablets" and reported it as a severity.
    const meds = window.search(/\b(?:took|taken|taking|had)\b/);
    if (meds >= 0) window = window.slice(0, meds);
    return firstNumberIn(window);
  });
  // Distinct values, not just "any value": a *trailing* shared severity —
  // "forehead and eye hurt, it's a nine" — lands in the last mention's own
  // window purely because that's where the sentence ends, not because the
  // user aimed it at that area specifically. Left as "any", that one number
  // switched the fallback off for forehead, which then invented a default
  // and reported it as not heard despite the user having stated a severity
  // for both in one breath. Two *different* numbers is what actually proves
  // per-area intent (the Joe-six/forehead-nine case below) — one number
  // occupying one window is exactly the leading-fallback case, mirrored.
  const anyStatedPerArea = new Set(ownSeverities.filter((v) => v !== null)).size > 1;

  mentions.forEach((mention, i) => {
    const own = ownSeverities[i] ?? (anyStatedPerArea ? null : fallback);

    const sideless = SIDELESS_AREAS.includes(mention.term);
    const sides = sideless ? [] : sidesFor(i);
    const names = sideless ? [mention.term] : sides.map((s) => `${mention.term} ${s}`);
    // "Left and right temple" said both; only a mention with no side word
    // at all is a guess.
    const sideSaid = sideless || (claimed.get(i)?.size ?? 0) > 0;

    for (const name of names.filter((n) => painAreas.includes(n))) {
      // An earlier mention wins, unless it had no severity and this one does —
      // repeating an area usually means correcting or elaborating on it.
      if (name in areas && (heard[name] || own === null)) continue;
      areas[name] = own ?? DEFAULT_SEVERITY;
      heard[name] = own !== null;
      // Once any mention gave this zone its side, it was said.
      sideHeard[name] = sideHeard[name] || sideSaid;
    }
  });

  return { areas, heard, sideHeard };
}

function extractFromList(text: string, options: string[]): string[] {
  return options.filter((opt) => fuzzyIncludes(text, opt));
}

/**
 * Blanks out literal occurrences of `phrases`, preserving length so every
 * index the caller has already computed stays valid.
 *
 * Used on the **relief methods** before pain areas are read, and only on them.
 * "Eye mask" is a stock relief, and `extractAreas` scans the whole transcript
 * for the word "eye" — so saying "I used an eye mask" produced a second,
 * side-less Eye mention, which by design selects *both* sides, which invented
 * an `Eye left` at a severity nobody said. Reported twice from a real Siri
 * entry before the cause was found (2026-09-02), and it reads as the parser
 * hallucinating rather than as a collision, which is what made it puzzling.
 *
 * **Symptoms and triggers are deliberately not masked.** A relief is a thing
 * you apply — an eye mask, a cold compress — and never how someone states
 * where it hurts. A symptom can be exactly that: "neck pain seven" is both the
 * symptom *and* the area with its severity, and masking it would delete the
 * reading it was meant to protect.
 *
 * Only literal matches are masked. `fuzzyIncludes` also matches a phrase word
 * by word with no span to point at, and a fuzzy hit is far less likely to sit
 * on top of an area term anyway.
 */
function maskPhrases(text: string, phrases: string[]): string {
  let out = text;
  for (const phrase of phrases) {
    const needle = phrase.toLowerCase();
    if (!needle) continue;
    for (let from = 0; ; ) {
      const i = out.toLowerCase().indexOf(needle, from);
      if (i < 0) break;
      out = out.slice(0, i) + ' '.repeat(needle.length) + out.slice(i + needle.length);
      from = i + needle.length;
    }
  }
  return out;
}

export interface VoiceDose {
  name: string;
  dose: string;
  /** Units, kept as the number it was parsed as rather than only flattened
   *  into `dose`. The quantity was always read out of the transcript ("two
   *  tablets of Treo"); keeping it means a spoken dose counts against the
   *  medication's own limits as two units and not as one. */
  amount: number;
  /**
   * When it was taken, from the words following it — "…two tablets of Treo
   * last night around six". Null when no time was said, in which case it
   * belongs to the reading being created rather than to one of its own.
   * ISO, for the same reason as `VoiceDraft.startAt`.
   */
  at: string | null;
}

const MED_FORMS = 'tablets?|pills?|capsules?|sachets?|puffs?|sprays?|drops?|shots?|injections?|doses?';
const QUANTITY = `\\d+|${Object.keys(NUMBER_WORDS).join('|')}|a|an`;
// Words that follow "took" without naming a drug — "took a shower", "took the
// usual". Cheaper than trying to recognise real drug names, which is a problem
// this parser has no business attempting.
// Number words are in here too: "took two tablets" must not name a drug "Two".
const NOT_A_MED = new Set([
  'the', 'some', 'my', 'it', 'this', 'that', 'them', 'another', 'more',
  'something', 'anything', 'nothing', 'painkillers', 'medication', 'medicine',
  'meds', 'shower', 'nap', 'rest', 'break', 'walk',
  // Connectives, so "took two tablets and then…" doesn't name a drug "and".
  'and', 'then', 'with', 'for', 'at', 'in', 'of', 'about', 'around',
  // Time words, since the connector before a name can also introduce a time —
  // "took two tablets at noon" must not record a drug called "Noon".
  'noon', 'midday', 'midnight', 'morning', 'afternoon', 'evening', 'night',
  'tonight', 'yesterday', 'today', 'last', 'just', 'now',
  ...Object.keys(NUMBER_WORDS),
]);

function titleCase(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function quantityToNumber(token: string): string {
  const t = token.toLowerCase();
  if (t === 'a' || t === 'an') return '1';
  return String(NUMBER_WORDS[t] ?? token);
}

/**
 * A medication the user has taken before is matched by name against their own
 * history, which is by far the most reliable signal — people take the same few
 * things. But that alone can never pick up a drug named for the first time, so
 * the phrasing is matched too: "two tablets of Treo" gives both a name and a
 * dose, and "I took sumatriptan" gives a name.
 *
 * A guessed name is visible on the review screen and the raw transcript is
 * always kept, so a wrong guess is correctable rather than silent.
 */
// "two tablets of Treo", and "two *more* tablets of Treo" — the filler between
// the quantity and the form is how a second dose usually gets described.
// The optional number before the name is dictation debris, not a second
// quantity: "two tablets of Treo" came back as "two tablets of three trail",
// and taking "three" as the drug's name threw the whole dose away, since a
// number word can't be a medication.
//
// "at" joins the form to the name as often as "of" does — dictation rendered
// "two tablets of Sumatriptan" as "two tablets **at** Sumatriptan", and with
// only "of" allowed the dose didn't match at all, so it lost its timestamp
// and became an attribute of the attack instead of an event on the timeline.
//
// **The name is optional**, which is the difference between a dose that keeps
// its time and one that is thrown away entirely. Siri dropped the drug name
// out of "one tablet of Treo this morning at seven" and left "one tablet of
// this morning at seven" — the name resolved to "this", a NOT_A_MED word, and
// the whole dose went with it, time included. A quantity and a form on their
// own are still unambiguously a dose; only the name is missing, and an unnamed
// dose at a stated time is both true and useful ("1 tablet at 07:00"), where
// silently dropping the event is neither. A name that turns out to be a
// NOT_A_MED word is *not* allowed to swallow the time that follows it — see
// the window handling in extractDoses.
//
// The `d` flag records each group's offsets, which is what lets a rejected
// name be excluded from the match's span again.
const DOSE_PATTERN = new RegExp(
  `\\b(${QUANTITY})\\s+(?:more\\s+|extra\\s+|additional\\s+|another\\s+)?(${MED_FORMS})(?:\\s+(?:of\\s+|at\\s+)?(?:(?:${Object.keys(NUMBER_WORDS).join('|')}|\\d+)\\s+)?([a-z][a-z0-9-]{2,}))?`,
  'gdi',
);

// A captured name is only kept when it could actually be a drug — otherwise
// the dose survives with an empty name rather than being discarded.
function doseName(raw: string | undefined): string {
  if (!raw || NOT_A_MED.has(raw.toLowerCase())) return '';
  return titleCase(raw);
}

/**
 * Every dose mentioned, in the order spoken, each with the time attached to it.
 *
 * People describe a migraine's medication as a sequence — "two tablets last
 * night around six and then two more this morning at eleven" — and that is
 * two events, not one. Each dose's time is read from the words between it and
 * the next dose, so times can't bleed across.
 */
/**
 * A dose's time, read from the words after it, with the attack's start used
 * to settle which half of the day a clock time meant.
 *
 * **A bare hour** — "and then a tablet of Sumatriptan at six" — is ambiguous
 * on its own, which is why the *start* time refuses to guess at one. A dose
 * isn't ambiguous in the same way: it has to have been taken after the attack
 * began and before now, and that usually leaves exactly one candidate. Six
 * o'clock, for an attack that started at noon, can only be the evening. Where
 * it doesn't leave exactly one, the dose keeps "no time given".
 *
 * **A clock time with minutes and no part of day** — "at 9:20" — has always
 * resolved to the most recent 9:20, and still does, *unless that falls before
 * the attack started*. Then it takes the most recent one after the start.
 * "One tablet of sumatriptan at 9:20", for an attack that started at 18:45 and
 * said at 21:46, came back as 9:20 that morning — nine hours before the attack
 * began (2026-11-29) — and the review screen showed it as such.
 *
 * An explicit am/pm or part of day ("this morning at 9:20") is the user's own
 * answer and goes through `parseStartOffset` untouched.
 */
function doseMinutesAgo(raw: string, startMinutesAgo: number | null, now: number): number | null {
  const text = joinedClock(raw);
  const spoken = parseStartOffset(text, now);
  const dayPart = /\b(a\.?m\.?|p\.?m\.?|morning|evening|tonight|afternoon|night|yesterday|noon|midday|midnight)\b/i.test(text)
    || /\d\s*(?:a\.?m|p\.?m)\b/i.test(text);
  const clock = text.match(new RegExp(
    `(?:\\b(?:at|around|about)\\s+)?\\b(\\d{1,2})[:.](\\d{2})\\b|\\b(?:at|around|about)\\s+(\\d{1,2}|${Object.keys(CLOCK_WORDS).join('|')})\\b`,
    'i',
  ));
  if (dayPart || !clock) return spoken;
  // Without minutes, anything `parseStartOffset` understood wins, as it always
  // has: "about two hours ago" is relative, not two o'clock.
  if (!clock[1] && spoken !== null) return spoken;

  const minute = clock[2] ? parseInt(clock[2], 10) : 0;
  const rawHour = clock[1] ?? clock[3];
  const parsed = parseInt(rawHour, 10);
  const hour = Number.isNaN(parsed) ? CLOCK_WORDS[rawHour.toLowerCase()] : parsed;
  if (hour === undefined || hour > 23 || minute > 59) return spoken;

  // "14:30" names its half of the day; only 1–12 can mean either.
  if (hour === 0 || hour > 12) return spoken;

  const startMs = startMinutesAgo === null ? null : now - startMinutesAgo * 60_000;
  const candidates = new Set<number>();
  for (const h of [hour % 12, (hour % 12) + 12]) {
    for (const daysBack of [0, 1]) {
      const at = new Date(now);
      at.setHours(h, minute, 0, 0);
      at.setDate(at.getDate() - daysBack);
      const t = at.getTime();
      if (t <= now && (startMs === null || t >= startMs)) candidates.add(t);
    }
  }

  // Exactly one fits between the start and now: that's the one. More than one
  // (a long attack, or no start to check against) is a guess either way, so
  // the dose keeps "no time given", the same as a bare hour always has. None
  // fits: with minutes said, the literal reading stands and the save clamps it
  // to the start — the review says so.
  if (candidates.size === 1) return (now - [...candidates][0]) / 60_000;
  if (candidates.size === 0 && clock[1]) return spoken;
  return null;
}

function extractDoses(text: string, startMinutesAgo: number | null = null, now: number = Date.now()): VoiceDose[] {
  const matches = [...text.matchAll(DOSE_PATTERN)];
  return matches.map((m, i) => {
    const name = doseName(m[3]);
    // The time is read from the words between this dose and the next. When a
    // captured name was rejected, the window starts back at the end of the
    // *form* instead of the end of the match, so the rejected word is read as
    // part of the time rather than swallowed: "took two tablets at noon" ends
    // up matching "noon" as a name, and consuming it would leave an empty
    // window and a dose with no time, when "noon" *is* the time. Same for the
    // "one tablet of this morning at seven" case the optional name exists for.
    const formEnd = m.indices?.[2]?.[1];
    const from = (name === '' && formEnd !== undefined ? formEnd : m.index + m[0].length);
    const to = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const window = text.slice(from, to);
    // `quantityToNumber` returns a string because that's what the displayed
    // dose needs ("2 tablets"). The unit count is the same figure as a number,
    // falling back to 1 when the token wasn't a number at all — the same safe
    // direction `doseUnits` takes, since it can only ever under-report.
    const quantity = quantityToNumber(m[1]);
    const amount = Number(quantity);
    return {
      name,
      amount: Number.isFinite(amount) && amount > 0 ? amount : 1,
      dose: `${quantity} ${m[2].toLowerCase()}`,
      at: (() => {
        const mins = doseMinutesAgo(window, startMinutesAgo, now);
        return mins === null ? null : new Date(now - mins * 60_000).toISOString();
      })(),
    };
  });
}

function extractMedicationByPhrasing(text: string): { name: string; dose: string } | null {
  // "two tablets of Treo" — quantity, form, then the name. The first *named*
  // dose is preferred over the first dose outright: the wizard's single
  // medication field can only hold one, and a name the user actually said is
  // worth more there than an earlier dose whose name dictation dropped.
  const doses = extractDoses(text);
  const first = doses.find((d) => d.name) ?? doses[0];
  if (first) return { name: first.name, dose: first.dose };

  // "took two tablets" — a dose with no name. Checked before the bare-name
  // pattern below, which would otherwise read "two" as the drug's name.
  const formOnly = text.match(new RegExp(`\\b(?:took|taken|taking|had)\\s+(${QUANTITY})\\s+(${MED_FORMS})`, 'i'));
  if (formOnly) {
    return { name: '', dose: `${quantityToNumber(formOnly[1])} ${formOnly[2].toLowerCase()}` };
  }

  // "I took sumatriptan" — a name with no dose stated.
  const tookNamed = text.match(/\b(?:took|taken|taking|had)\s+(?:some\s+)?([a-z][a-z0-9-]{2,})/i);
  if (tookNamed && !NOT_A_MED.has(tookNamed[1].toLowerCase())) {
    return { name: titleCase(tookNamed[1]), dose: '' };
  }
  return null;
}

function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(
        prev[j] + 1,
        row[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = row;
  }
  return prev[b.length];
}

/**
 * Corrects a mis-transcribed drug name against the user's own history.
 *
 * Dictation mangles medication names badly — they aren't dictionary words, and
 * "two tablets of Treo" came back as "two tablets of trail", which is too far
 * off for the prefix matching used everywhere else. But the candidate list is
 * tiny and personal (people take the same few things), so a much looser
 * comparison is safe here in a way it wouldn't be against a real drug index.
 *
 * The first letter still has to agree, and the edit distance has to be under
 * half the word — enough for trail→Treo, not enough to turn aspirin into it.
 */
function correctAgainstHistory(spokenName: string, recentMeds: Array<{ name: string; dose: string }>) {
  const spoken = spokenName.toLowerCase();
  let best: { name: string; dose: string } | null = null;
  let bestDistance = Infinity;
  for (const med of recentMeds) {
    const known = med.name.toLowerCase();
    if (!known || known[0] !== spoken[0]) continue;
    const distance = editDistance(spoken, known);
    if (distance > Math.ceil(Math.max(spoken.length, known.length) / 2)) continue;
    if (distance < bestDistance) { bestDistance = distance; best = med; }
  }
  return best;
}

function extractMedication(
  text: string,
  recentMeds: Array<{ name: string; dose: string }>
): { name: string; dose: string } | null {
  // A dose stated out loud is about *this* time, so it wins over a remembered
  // one — "two tablets of Treo" when Treo is usually one.
  const spoken = extractMedicationByPhrasing(text);

  // History first: a name the user has logged before beats anything guessed
  // from phrasing, and it brings their usual dose with it.
  for (const med of recentMeds) {
    if (med.name && fuzzyIncludes(text, med.name)) {
      return { name: med.name, dose: spoken?.dose || med.dose };
    }
  }

  // Then the same list again, but forgivingly, against whatever name was
  // actually spoken — this is what turns "trail" back into "Treo".
  if (spoken?.name) {
    const corrected = correctAgainstHistory(spoken.name, recentMeds);
    if (corrected) return { name: corrected.name, dose: spoken.dose || corrected.dose };
  }

  return spoken;
}

/**
 * `rawText` is what was said about the pain (and anything else volunteered);
 * `startedText` is the separate answer to "when did it start?", kept apart so
 * its numbers can't be mistaken for severities.
 */
export function parseVoiceEntry(rawText: string, opts: VoiceParseOptions, startedText = ''): VoiceDraft {
  const text = rawText.trim();
  const symptoms = extractFromList(text, opts.symptoms);
  const reliefs = extractFromList(text, opts.reliefs);
  // Areas are read from a copy with the matched reliefs blanked out — see
  // `maskPhrases`. The sentence-wide severity still comes from the whole text:
  // masking is about *where* a body part was named, not about the numbers.
  // The sentence-wide severity is read without the symptoms and reliefs in it
  // ("light sensitivity" read as "light", i.e. mild, and handed the forehead a
  // 3 nobody said — 2026-11-29), and only up to the medication clause, without
  // clock times: the "two" of "two tablets" and the "30" of "9:30" are not
  // pain. The same cut the per-area windows already make.
  const severityText = maskPhrases(text, [...symptoms, ...reliefs])
    .split(/\b(?:took|taken|taking|had)\b/i)[0]
    .replace(/\b\d{1,2}[:.]\d{2}\b/g, ' ');
  const { areas, heard, sideHeard } = extractAreas(
    undoMishearings(maskPhrases(text, reliefs)), opts.painAreas, extractSeverity(undoMishearings(severityText)),
  );
  const triggers = extractFromList(text, opts.triggers);
  const medication = extractMedication(text, opts.recentMeds);
  // Parsed before the doses, which use it to disambiguate a bare hour: a dose
  // must fall between the attack starting and now.
  const started = startedText.trim();
  // One clock read for every time in the draft, so the start and each dose are
  // measured from the same moment and convert back to the minute that was said.
  const now = Date.now();
  const startMinutesAgo = started ? parseStartOffset(started, now) : null;

  // Correct each dose's name the same way the single medication is corrected,
  // so a second "trail" becomes Treo too.
  const doseStart = opts.attackStart ? (now - new Date(opts.attackStart).getTime()) / 60_000 : startMinutesAgo;
  const doses: VoiceDose[] = extractDoses(text, doseStart, now).map((d) => {
    const corrected = correctAgainstHistory(d.name, opts.recentMeds);
    return corrected ? { ...d, name: corrected.name } : d;
  });

  const areaNames = Object.keys(areas);
  // Only "we heard every severity" earns the one-tap save. A mix means at least
  // one number in the record is invented, and the user has to look at it.
  const severityHeard = areaNames.length > 0 && areaNames.every((n) => heard[n]);

  const matched: string[] = [];
  if (areaNames.length) {
    // Annotated per area, because they can differ: never print a guessed
    // severity the way a heard one is printed — at a glance "Eye right (5)"
    // reads as something the user said.
    matched.push(`Pain areas: ${areaNames
      .map((n) => (heard[n] ? `${n} (${areas[n]})` : `${n} (${areas[n]} — not heard)`))
      .join(', ')}`);
  }
  if (symptoms.length) matched.push(`Symptoms: ${symptoms.join(', ')}`);
  if (reliefs.length) matched.push(`Reliefs: ${reliefs.join(', ')}`);
  if (triggers.length) matched.push(`Triggers: ${triggers.join(', ')}`);
  if (medication) matched.push(`Medication: ${medication.name}${medication.dose ? ` ${medication.dose}` : ''}`);

  // The onset flag can be answered by either question — "I woke up with it" is
  // as likely to arrive as a description as it is as a time.
  const wokeWithMigraine = WOKE_RE.test(started) || WOKE_RE.test(text);

  return {
    areas, symptoms, reliefs, triggers, medication, doses,
    // The start answer joins the note too, so nothing said is lost even when
    // the time itself wasn't understood.
    note: [text, started].filter(Boolean).join(' · '),
    matched, severityHeard, severityHeardFor: heard, sideHeardFor: sideHeard,
    startAt: startMinutesAgo === null ? null : new Date(now - startMinutesAgo * 60_000).toISOString(),
    wokeWithMigraine, startedText: started,
  };
}
