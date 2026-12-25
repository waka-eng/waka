/**
 * THE WORLD'S LANGUAGE — data turned into the words this world says.
 *
 * One reason to exist: every function here takes a fact and returns a phrase,
 * in the register the world speaks. No React, no canvas, no network. That is
 * what makes it a module rather than a pile — you can read the whole thing and
 * know what belongs in it.
 *
 * The register matters as much as the logic. This world says "four days ago"
 * and "you and your agent", never "4d" or "2 members". `docs/architecture.md`
 * calls this the third vocabulary: canon words in the API, world words inside
 * the world, and human words on screen. These are the human words.
 *
 * AND THE HUMAN WORDS SPEAK TWO LANGUAGES (founder, 2026-08-31, reversing
 * 2026-08-22). Every function takes the locale LAST, defaulting to English,
 * so a caller that has not learned about Korean yet still speaks — in the
 * default, never in a crash. Korean counts use the native numerals a person
 * says out loud (두 달, 사흘). Dates use the familiar written form, e.g. 2026년 11월.
 */
import { DAY_MS } from "./num";

export type WordsLocale = "en-US" | "ko-KR";

/**
 * How long ago, ALWAYS as a relative phrase in words — "Today", "Yesterday",
 * "Last week", "Eighty-seven days ago". It is paired with the absolute date,
 * so it must never fall back to naming the date itself or the panel's meta
 * line prints the same string twice.
 */
export function agoWords(ms: number, T: number, locale: WordsLocale = "en-US"): string {
  const days = Math.floor((T - ms) / DAY_MS);
  if (locale === "ko-KR") {
    if (days <= 0) return "오늘";
    if (days === 1) return "어제";
    /* the native day words a person actually says, while they last */
    const NATIVE_DAYS = ["", "", "이틀", "사흘", "나흘", "닷새", "엿새"];
    if (days < 7) return `${NATIVE_DAYS[days]} 전`;
    if (days < 14) return "지난주";
    if (days < 100) return `${days}일 전`;
    const months = Math.round(days / 30);
    return months < 2 ? "몇 달 전" : `${koNativeCount(months)} 달 전`;
  }
  const cap = (s: string) => `${s[0].toUpperCase()}${s.slice(1)}`;
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days < 7) return `${cap(numWords(days))} days ago`;
  if (days < 14) return "Last week";
  if (days < 100) return `${cap(numWords(days))} days ago`;
  const months = Math.round(days / 30);
  return months < 2 ? "A few months ago" : `${cap(numWords(months))} months ago`;
}

/** This label stands alone, so include the year even in January. */
export function monthTag(ms: number, locale: WordsLocale = "en-US"): string {
  const d = new Date(ms);
  if (locale === "ko-KR") {
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
  }
  return `${d.toLocaleDateString("en-US", { month: "long" })} ${yearWords(d.getFullYear())}`;
}

/* `citedWords` IS GONE — the collapsed links sentence, "Cited by X, Y and 3
   more". Its one reader was A ROOM ORB'S PANEL, naming which of the room's
   readings had cited somebody's shared save: attribution by reading, which
   was the finest grain a room was allowed to know about another person's
   memory. Rooms went on 2026-10-12 (founder: "방 없애") and nothing has
   called it since, so `test/reachable.test.ts`'s ratchet is what finally
   decided it: an export nothing names is a surface nobody asked for.

   WHAT IS WORTH REBUILDING IF THE PROVENANCE ROOM EVER NAMES SEVERAL
   READINGS AT ONCE: the Korean half was grammar rather than a string — the
   titles joined with commas and closed with the locative 에, which never
   inflects, so no title could break the sentence. `git log -S citedWords`
   has it. */

/**
 * The absolute date — "Aug 23", and with the year when it is not this one.
 * It was spelled all the way out ("May eighteenth") to obey "states render,
 * numerals never"; see the note inside `dateWords` for why a date is not one
 * of the states that rule is about.
 */
/* The two ordinal tables went with `ordWords`, their only reader. */
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const ONES = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen",
  "seventeen", "eighteen", "nineteen",
];

/* Native Korean determiner forms for counts in prose. */
const KO_NATIVE_ONES = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"];
const KO_NATIVE_TENS = ["", "열", "스물", "서른", "마흔", "쉰", "예순", "일흔", "여든", "아흔"];
/** Native Korean count as a determiner — "두", "스무", "스물한". Digits past
    ninety-nine, same surrender as the English side. */
export function koNativeCount(n: number): string {
  if (n < 1 || n > 99) return String(n);
  if (n < 10) return KO_NATIVE_ONES[n];
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  /* bare twenty is 스무 before a counter; compounds keep 스물 (스물한) */
  if (ones === 0) return tens === 2 ? "스무" : KO_NATIVE_TENS[tens];
  return `${KO_NATIVE_TENS[tens]}${KO_NATIVE_ONES[ones]}`;
}

/**
 * The reader's own IANA zone, or nothing when the platform will not say.
 *
 * Here rather than beside its one caller (`lib/api/inspiration-days`, which
 * sends it so the server groups saves by the reader's day, not UTC's) because
 * this module is the one place the product asks the platform about dates —
 * `test/one-date-vocabulary.test.tsx` holds every other file to that.
 */
export function readerTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

/**
 * The full date stamp a person writes at the top of a page: `Aug 24, 2026` —
 * or `2026년 8월 24일`, which is what a Korean hand writes. The card's head
 * wears this instead of the spoken pair — "Two days ago · Aug 24" said the
 * same fact twice and went stale as the card stayed open (founder,
 * 2026-08-27: "just keep date. also add year"). The year is always present:
 * a memory product's dates are read across years, and a stamp that drops its
 * year is a stamp that will one day be misread by exactly the person this is
 * built for.
 */
export function dateStamp(ms: number, locale: WordsLocale = "en-US"): string {
  const d = new Date(ms);
  if (locale === "ko-KR") {
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
  }
  const month = d.toLocaleDateString("en-US", { month: "short" });
  return `${month} ${d.getDate()}, ${d.getFullYear()}`;
}

/**
 * The week a weekly card covers: `Nov 20 to 26`, or `Nov 28 to Dec 4` across
 * a month; `11월 20일부터 26일까지`, or `11월 28일부터 12월 4일까지`.
 */
export function weekWords(fromMs: number, toMs: number, locale: WordsLocale = "en-US", monthStyle: "short" | "long" = "short"): string {
  const from = new Date(fromMs), to = new Date(toMs);
  const sameMonth = from.getMonth() === to.getMonth();
  if (locale === "ko-KR") {
    return `${from.getMonth() + 1}월 ${from.getDate()}일부터 ${sameMonth ? "" : `${to.getMonth() + 1}월 `}${to.getDate()}일까지`;
  }
  const month = (d: Date) => d.toLocaleDateString("en-US", { month: monthStyle });
  return `${month(from)} ${from.getDate()} to ${sameMonth ? "" : `${month(to)} `}${to.getDate()}`;
}

export function dateWords(ms: number, T: number, locale: WordsLocale = "en-US"): string {
  const d = new Date(ms);
  /*
   * A DATE IS READ, NOT COUNTED.
   *
   * "August twenty-third" spelled out obeyed the letter of "states render,
   * numerals never" and missed its point. That law is about STATES — a count
   * of members, a score, a tally — where a numeral turns a fact about people
   * into a readout. A calendar date is none of those: it is a label, everyone
   * already reads it as digits, and spelling it out makes the reader do
   * arithmetic to find out when something was.
   *
   * `Aug 23`, which is what a person writes down — `8월 23일` in the other
   * hand. The month stays short so it cannot be mistaken for a count, and the
   * year is only there when it is not this one.
   */
  if (locale === "ko-KR") {
    const md = `${d.getMonth() + 1}월 ${d.getDate()}일`;
    if (d.getFullYear() === new Date(T).getFullYear()) return md;
    return `${d.getFullYear()}년 ${md}`;
  }
  const month = d.toLocaleDateString("en-US", { month: "short" });
  if (d.getFullYear() === new Date(T).getFullYear()) return `${month} ${d.getDate()}`;
  return `${month} ${d.getDate()}, ${d.getFullYear()}`;
}
/**
 * A ROW ON THE DIAL, WHEN THE DAYS NO LONGER FIT.
 *
 * The dial offers the days something was kept on; past ten of them it rolls
 * up to the months that hold something, and past ten of those to the years.
 * Those two coarser rungs need their own label, and it is the same rule
 * `dateWords` follows one rung down: short enough that it cannot be mistaken
 * for a count, and carrying the year only when it is not this one — so a row
 * never wears a year its neighbours in the same list do not.
 *
 * `Aug`, `Aug 2025` — `8월`, `2025년 8월` in the other hand. They live here
 * rather than in the layout for the reason every other word does: one place
 * where the product's language is decided, and no language literals loose in
 * a component.
 */
export function dialMonth(ms: number, T: number, locale: WordsLocale = "en-US"): string {
  const d = new Date(ms);
  const thisYear = d.getFullYear() === new Date(T).getFullYear();
  if (locale === "ko-KR") {
    const m = `${d.getMonth() + 1}월`;
    return thisYear ? m : `${d.getFullYear()}년 ${m}`;
  }
  const month = d.toLocaleDateString("en-US", { month: "short" });
  return thisYear ? month : `${month} ${d.getFullYear()}`;
}

/**
 * THE LINE AT THE TOP OF A NOTE — the day AND the minute it was begun.
 *
 * Founder, with a screenshot of Apple Notes open on a blank note: "copy this
 * apple note experience." The one thing on that screen besides the words is a
 * grey line naming when the note was started — `October 11, 2026 at 11:07 AM`.
 *
 * It is the right line for this product too, and for a reason beyond the
 * reference: a page with nothing on it needs to say WHEN it is, because that
 * is the only fact about a note that exists before anybody writes in it.
 *
 * IT WAS SPELLED IN FULL ("November 9, 2026 at 10:26 AM") while it stood
 * alone on the page. It shares the header row with the "<" and the owner's
 * name now, so it is the short form below.
 *
 * NO SECONDS AND NO TIMEZONE. A note is not an event log.
 */
export function noteStamp(ms: number, T: number, locale: WordsLocale = "en-US"): string {
  /* SHORT, SO IT FITS IN A PHONE'S HEADER (nav system, 2026-11-09): at 390px
     "Saving to Yunji · November 9, 2026 at 10:26 AM" was cut to "10:2…".
     The note's header is one line beside a "<", so the month is short and
     the year shows only when it is not this one: "Nov 9, 10:26 AM",
     "11월 9일 오전 10:26". Built from `dateWords` and `timeOf`, so it says
     exactly what the archive's rows and a transcript's clock say. */
  const day = dateWords(ms, T, locale), clock = timeOf(ms, locale);
  return locale === "ko-KR" ? `${day} ${clock}` : `${day}, ${clock}`;
}

/**
 * THE DAY A PAGE WAS BEGUN, SAID THE WAY A PERSON SAYS IT (2026-11-30).
 *
 * The writing page's date line: "Monday evening, Nov 30" on a desk, "Mon,
 * Nov 30" in a phone's corner. A part of the day rather than a minute,
 * because the page is a place you write in, not a log entry.
 */
export function pageDay(ms: number, locale: WordsLocale = "en-US", short = false): string {
  const d = new Date(ms), hour = d.getHours();
  const part = hour >= 5 && hour < 12 ? 0 : hour < 17 && hour >= 12 ? 1 : hour >= 17 && hour < 21 ? 2 : 3;
  if (locale === "ko-KR") {
    const day = `${d.getMonth() + 1}월 ${d.getDate()}일`;
    const weekday = d.toLocaleDateString("ko-KR", { weekday: short ? "short" : "long" });
    return short ? `${day} (${weekday})` : `${day} ${weekday} ${["아침", "오후", "저녁", "밤"][part]}`;
  }
  const month = d.toLocaleDateString("en-US", { month: "short" });
  if (short) return `${d.toLocaleDateString("en-US", { weekday: "short" })}, ${month} ${d.getDate()}`;
  return `${d.toLocaleDateString("en-US", { weekday: "long" })} ${["morning", "afternoon", "evening", "night"][part]}, ${month} ${d.getDate()}`;
}

/**
 * THE DAY AND THE MINUTE, COMPACT — a moment named inside a sentence.
 *
 * `noteStamp` is the line at the top of a note, and it
 * heads a page beside the "<" and the owner.
 * This is the same fact when it has to fit INSIDE a sentence somebody reads
 * once and moves on from: "Saved. The next reading is scheduled for Oct 11
 * at 7:05 AM." Exactly the relationship `dateWords` has to `dateStamp` one
 * rung up — short because it is surrounded by other words, not because it
 * matters less.
 *
 * COMPOSED FROM THE TWO FUNCTIONS THAT ALREADY SAY ITS HALVES, which is the
 * whole reason it is in this file rather than at its call site.
 * `InspirationProcessingNotice` carried
 * `new Intl.DateTimeFormat(locale, { month, day, hour, minute })` and printed
 * `Oct 11, 7:05 AM` — a comma where English says "at" — while the clock in
 * `AttachmentPreview` two inches away came out of a different option bag.
 * Two `Intl` calls agreeing is not a property anybody is holding: `Intl`
 * output moves with ICU versions and platforms, so the agreement was a
 * coincidence of today's Node and today's browser. Built out of `dateWords`
 * and `timeOf`, it cannot drift from the surfaces that print either half.
 *
 * THE YEAR FOLLOWS `dateWords`: present only when it is not this one. A
 * scheduled reading is usually minutes away, so in practice the year never
 * shows — but a queue that has been stuck since December must not tell
 * somebody in January that it will be read "Dec 3".
 */
export function momentTag(ms: number, T: number, locale: WordsLocale = "en-US"): string {
  const day = dateWords(ms, T, locale);
  const clock = timeOf(ms, locale);
  /* Korean needs no joiner — 날짜 다음에 시각이 바로 온다 — and inserting one
     would be an English habit wearing Hangul. */
  return locale === "ko-KR" ? `${day} ${clock}` : `${day} at ${clock}`;
}

/**
 * JUST THE CLOCK — a turn's own timestamp in a transcript.
 *
 * Founder, of the chat: "make the chat message thing also follow what you
 * see on this AI chat conversation." Every message in that reference
 * carries a bare time under the last bubble of its run — `2:30 PM` — and
 * that is all it carries, because a transcript you are reading top to
 * bottom already tells you the day.
 *
 * NOT `noteStamp`, WHICH CARRIES THE DAY. That one heads a page
 * and is the only fact there; this one appears a dozen times down a column
 * and has to disappear when you are not looking for it. Same reasoning as
 * `dateWords` beside an archive row, one scale smaller.
 */
export function timeOf(ms: number, locale: WordsLocale = "en-US"): string {
  const d = new Date(ms);
  if (locale === "ko-KR") {
    const hour = d.getHours();
    const twelve = hour % 12 === 0 ? 12 : hour % 12;
    return `${hour < 12 ? "오전" : "오후"} ${twelve}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

/** A talk's clock time where the cohort is (task E1): the schedule is read in
    the cohort's timezone, wherever the phone thinks it is. Same words as `timeOf`. */
export function timeIn(ms: number, timeZone: string, locale: WordsLocale = "en-US"): string {
  const parts = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", hourCycle: "h23", timeZone }).formatToParts(new Date(ms));
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0) % 24;
  const minute = parts.find((part) => part.type === "minute")?.value ?? "00";
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  return locale === "ko-KR" ? `${hour < 12 ? "오전" : "오후"} ${twelve}:${minute}` : `${twelve}:${minute} ${hour < 12 ? "AM" : "PM"}`;
}

/** The day a talk is on, where the cohort is: "목요일", "Thursday". */
export function dayIn(ms: number, timeZone: string, locale: WordsLocale = "en-US"): string {
  return new Intl.DateTimeFormat(locale, { weekday: "long", timeZone }).format(new Date(ms));
}

/** A moment as a `datetime-local` field shows it, read on the cohort's clock:
    `2027-01-24T10:00` (the organizer's console, task G1). */
export function wallTimeIn(ms: number, timeZone: string): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone })
    .formatToParts(new Date(ms)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}`;
}

/** The instant a `datetime-local` value names on the cohort's clock, or NaN. */
export function instantOfWallTime(wall: string, timeZone: string): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/.exec(wall);
  if (!match) return Number.NaN;
  const asUtc = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]));
  /* The zone's offset at that wall time, found by reading the guess back; twice, for a change of offset between. */
  let guess = asUtc;
  for (let i = 0; i < 2; i += 1) {
    const back = wallTimeIn(guess, timeZone);
    const [d, t] = back.split("T") as [string, string];
    const [y, mo, da] = d.split("-").map(Number) as [number, number, number];
    const [h, mi] = t.split(":").map(Number) as [number, number];
    guess += asUtc - Date.UTC(y, mo - 1, da, h, mi);
  }
  return guess + Number(match[6] ?? 0) * 1000;
}

/** A month's name on the archive's days card: `November`, or
    `October 2025` when it is not this year (`11월`, `2025년 10월`). */
export function monthWords(ms: number, T: number, locale: WordsLocale = "en-US"): string {
  const d = new Date(ms);
  const thisYear = d.getFullYear() === new Date(T).getFullYear();
  if (locale === "ko-KR") return thisYear ? `${d.getMonth() + 1}월` : `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
  const month = d.toLocaleDateString("en-US", { month: "long" });
  return thisYear ? month : `${month} ${d.getFullYear()}`;
}

/** A day's label on the days card's thread: `Sun 29`, `29일 (일)`. A date
    is a label, not a count (see `dateWords`). */
export function dayWords(ms: number, locale: WordsLocale = "en-US"): string {
  const d = new Date(ms);
  if (locale === "ko-KR") return `${d.getDate()}일 (${d.toLocaleDateString("ko-KR", { weekday: "short" })})`;
  return `${d.toLocaleDateString("en-US", { weekday: "short" })} ${d.getDate()}`;
}

/** The whole date, for a screen reader on a day's light: `Sunday, November 29`. */
export function dayName(ms: number, locale: WordsLocale = "en-US"): string {
  return new Date(ms).toLocaleDateString(locale, { weekday: "long", month: "long", day: "numeric" });
}

/** The coarsest rung the dial rolls up to. `2025` — `2025년`. */
export function dialYear(ms: number, locale: WordsLocale = "en-US"): string {
  const y = new Date(ms).getFullYear();
  return locale === "ko-KR" ? `${y}년` : `${y}`;
}

/* `givenName` WENT on 2026-10-15: zero references repo-wide. Its last
   callers were the deleted `GroupPanel` and `group-history`. Its neighbour
   `citedWords` was removed for exactly this reason and this one was missed. */
/**
 * WHO IS IN THIS ROOM — said in words, then drawn, then not at all.
 *
 * `groupCompany` turned a room's member list into "with Jina and Minsu". Its
 * only reader was the wall's eyebrow; the eyebrow went and the room DREW its
 * company instead — a figure per member, standing in the ground, each giving
 * its name when you reached for it — because that is the same fact in the
 * channel this world actually has. The rooms themselves went on 2026-10-12
 * (founder: "방 없애"), so there is nobody to name and nothing to draw.
 * `git show 65f6ce1` still has the words.
 */

/* `ordWords` IS GONE — ordinals as words, "twenty-fifth" rather than "25th",
   called by nothing. The one ordinal this product still prints is the
   archive's row number, and the founder's ruling put that in DIGITS on
   purpose: "it's like your fifth inspiration, your 100th inspiration", set
   as an italic accent numeral (`.waka-list-index`). A spelled-out ordinal
   would make a person do arithmetic to find out which save they are looking
   at, which is the same argument `dateWords` makes about dates. */
/**
 * A year the way it is spoken — "twenty twenty-six", never "2026". The
 * two-thousands take the other form ("two thousand seven") until the tens
 * arrive, which is simply how people say them out loud.
 */
export function yearWords(y: number): string {
  if (y < 1100 || y > 2099) return String(y);
  const hi = Math.floor(y / 100);
  const lo = y % 100;
  if (hi === 20 && lo < 10) return lo === 0 ? "two thousand" : `two thousand ${numWords(lo)}`;
  return `${numWords(hi)} ${numWords(lo)}`;
}
/** Numbers as words, up to ninety-nine — "두", determiner-form, in Korean.
    Counts are prose here, never digits. */
export function numWords(n: number, locale: WordsLocale = "en-US"): string {
  if (locale === "ko-KR") return koNativeCount(n);
  if (n < 20) return ONES[n] ?? String(n);
  if (n > 99) return String(n);
  const t = TENS[Math.floor(n / 10)];
  const o = n % 10;
  return o === 0 ? t : `${t}-${ONES[o]}`;
}

/**
 * ═══ A CLAUSE BECOMING A SENTENCE TAKES A CAPITAL ══════════════════════
 *
 * The weather's clauses are written to be joined — "you kept a memory",
 * "your memory was consulted 170 times" — so the API composes them lower
 * case on purpose, and that is right for a clause. The moment one is spoken
 * ALONE, by the creature or on its own line, it stops being a clause and
 * becomes a sentence, and the founder's ruling covers every sentence a
 * person reads: *"make sure that like everything has the first character of
 * the word capitalized."*
 *
 * `capitalized.test.ts` could not see these. It reads the web's own
 * catalogue, and these strings are assembled on the server out of row
 * counts — so "you kept a memory." has been in the creature's mouth, lower
 * case, for as long as the weather has existed. Same shape as the
 * `text-transform: lowercase` found earlier the same day: a rule enforced
 * on one layer and undone on another.
 *
 * HANGUL IS LEFT ALONE, because it has no case to change — the same reason
 * `capitalized.test.ts` is silent on the Korean catalogue. `toLocaleUpperCase`
 * on a Hangul syllable returns the syllable, so this is a no-op there rather
 * than a special case, but it is written down so nobody "fixes" it later.
 */
export function asSentence(clause: string, locale: WordsLocale = "en-US"): string {
  const words = clause.trimStart();
  if (!words) return clause;
  return words[0]!.toLocaleUpperCase(locale) + words.slice(1);
}

/** A running recorder clock, m:ss — the one shape the dock caption, the
    composer foot and a saved note's recorder all show. */
export function clockWords(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
