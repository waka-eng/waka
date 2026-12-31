/**
 * WHAT THE CONSOLE'S OVERVIEW SAYS, worked out from the counts the API sends
 * (`packages/api/src/lib/admin-journey.ts`, goal `admin-console`).
 *
 * The API counts each week and each of two groups once, and everything here is
 * adding those up. A SHARE IS NEVER ADDED: it is worked out last, from two
 * counts, and there is none of nobody. Weeks are counted back: 0 is the last
 * seven finished days.
 */
import type { AnswerAbout, AnswerSaid, ApiAdminJourney, JourneyGroup, JourneyHabit, JourneyStop, JourneyWay } from "./api/admin-analytics";

export type Who = "all" | "program" | "other";
export const SPANS = [4, 8, 12] as const;
export type Span = (typeof SPANS)[number];

/** Fewer than this on either side is one or two people's week, not a habit. */
export const FEW = 5;
/** A person is followed this many weeks. */
export const FOLLOWED = 8;

const HABITS: readonly JourneyHabit[] = ["answered", "savedThree", "chatted", "share", "photo", "voice"];
const WAYS: readonly JourneyWay[] = ["words", "photo", "link", "share", "voice", "file", "chat", "list"];
export const KINDS: readonly AnswerAbout[] = ["save", "guess", "home", "week"];
/** The good ones first, then those that are neither, then the no. */
export const SAID: readonly AnswerSaid[] = ["me", "moved", "try", "think", "partly", "no"];
/** "Hmm", "Later" and "Partly" are neither a yes nor a no, and count as neither. */
const GOOD: readonly AnswerSaid[] = ["me", "moved", "try"];

const sum = (numbers: readonly number[]) => numbers.reduce((total, n) => total + n, 0);
export const share = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 100) : null);

/** Two groups that share nobody, added: every number in them is a count. */
function added<T>(one: T, two: T): T {
  if (typeof one === "number" && typeof two === "number") return (one + two) as T;
  if (Array.isArray(one) && Array.isArray(two)) return one.map((item, at) => added(item, two[at])) as T;
  if (one && two && typeof one === "object") {
    return Object.fromEntries(Object.entries(one).map(([key, value]) => [key, added(value, (two as Record<string, unknown>)[key])])) as T;
  }
  return one;
}
export const groupOf = (journey: Pick<ApiAdminJourney, "groups">, who: Who): JourneyGroup =>
  who === "all" ? added(journey.groups.program, journey.groups.other) : journey.groups[who];

export const METRICS = ["part", "joined", "quiet", "back", "first", "good"] as const;
export type Metric = (typeof METRICS)[number];
/** How many weeks back a number is held against; four joining weeks are one number, so they are held against the four before. */
export const HELD_AGAINST: Record<Metric, 1 | 4> = { part: 1, joined: 1, quiet: 1, back: 4, first: 4, good: 1 };
export const isShare = (metric: Metric) => metric === "back" || metric === "first" || metric === "good";

export interface Counted { value: number | null; part: number; of: number | null }
const whole = (part: number): Counted => ({ value: part, part, of: null });
const shared = (part: number, of: number): Counted => ({ value: share(part, of), part, of });

export function answersIn(group: JourneyGroup, weeks: readonly number[], about: readonly AnswerAbout[] = KINDS): Record<AnswerSaid, number> {
  return Object.fromEntries(SAID.map((said) => [said, sum(weeks.map((week) => sum(about.map((kind) => group.weeks[week]!.answers[kind][said]))))])) as Record<AnswerSaid, number>;
}
export const allOf = (answers: Record<AnswerSaid, number>) => sum(SAID.map((said) => answers[said]));
export const goodOf = (answers: Record<AnswerSaid, number>) => sum(GOOD.map((said) => answers[said]));

export function metricAt(group: JourneyGroup, metric: Metric, week: number): Counted {
  if (metric === "part") return whole(group.weeks[week]!.took);
  if (metric === "joined") return whole(group.joiners[week]!.joined);
  if (metric === "quiet") return whole(group.weeks[week]!.quiet);
  if (metric === "good") {
    const answers = answersIn(group, [week]);
    return shared(goodOf(answers), allOf(answers));
  }
  /* The four newest joining weeks everybody of whom has had the week that is asked about. */
  const own = metric === "back" ? 1 : 0;
  const joiners = group.joiners.slice(week + own + 1, week + own + 5);
  const joined = sum(joiners.map((one) => one.joined));
  return shared(metric === "back" ? sum(joiners.map((one) => one.kept[1] ?? 0)) : sum(joiners.map((one) => one.stops?.[3]?.people ?? 0)), joined);
}
/** From the oldest to the newest. */
export const lastWeeks = (span: number) => Array.from({ length: span }, (_, at) => span - 1 - at);

/** Everybody who joined in the last `span` weeks that have had two whole weeks since. */
const twoWeeksIn = (group: JourneyGroup, span: number) => group.joiners.slice(2, span + 2);

export interface Stop { people: number; cameBack: number; saves: number; did: Record<JourneyHabit, number> }
const stopSum = (stops: readonly JourneyStop[]): Stop => ({
  people: sum(stops.map((one) => one.people)), cameBack: sum(stops.map((one) => one.cameBack ?? 0)), saves: sum(stops.map((one) => one.saves)),
  did: Object.fromEntries(HABITS.map((habit) => [habit, sum(stops.map((one) => one.did[habit]))])) as Record<JourneyHabit, number>,
});
export interface Flow { joined: number; cameBack: number; /** Joined, saved, saw a line, answered. */ steps: [number, number, number, number]; /** Who left each step, then who took them all. */ stops: [Stop, Stop, Stop, Stop]; everybody: Stop }
export function flowOf(group: JourneyGroup, span: number): Flow {
  const each = twoWeeksIn(group, span).map((one) => one.stops!);
  const stops = [0, 1, 2, 3].map((at) => stopSum(each.map((one) => one[at]!))) as Flow["stops"];
  const everybody = stopSum(each.flat());
  const saved = everybody.people - stops[0].people;
  return { joined: everybody.people, cameBack: everybody.cameBack, steps: [everybody.people, saved, saved - stops[1].people, stops[3].people], stops, everybody };
}

export interface Habit { habit: JourneyHabit; did: number; not: number; didBack: number | null; notBack: number | null; gap: number | null; few: boolean }
/** Of those who saved in their first week: how many came back, among who did a thing and who did not. The widest gap first, the few last. */
export function habitsOf(group: JourneyGroup, span: number): Habit[] {
  const savers = twoWeeksIn(group, span).flatMap((one) => one.stops!.slice(1));
  const people = sum(savers.map((one) => one.people)), back = sum(savers.map((one) => one.cameBack ?? 0));
  return HABITS.map((habit): Habit => {
    const did = sum(savers.map((one) => one.did[habit])), didBack = sum(savers.map((one) => one.didAndCameBack?.[habit] ?? 0));
    const yes = share(didBack, did), no = share(back - didBack, people - did);
    return { habit, did, not: people - did, didBack: yes, notBack: no, gap: yes === null || no === null ? null : yes - no, few: did < FEW || people - did < FEW };
  }).sort((one, two) => Number(one.few) - Number(two.few) || (two.gap ?? -101) - (one.gap ?? -101));
}

/** Of everybody who has had that many whole weeks, how many took part in the last of them. */
export function staysOf(group: JourneyGroup, span: number): Array<{ here: number; of: number; share: number | null }> {
  return Array.from({ length: Math.min(span, FOLLOWED) }, (_, own) => {
    const joiners = group.joiners.slice(own + 1, span + 1);
    const here = sum(joiners.map((one) => one.kept[own] ?? 0)), of = sum(joiners.map((one) => one.joined));
    return { here, of, share: share(here, of) };
  }).filter((one) => one.of > 0);
}

export const waysOf = (group: JourneyGroup) => WAYS.map((way) => ({ way, now: group.weeks[0]!.ways[way], before: group.weeks[1]!.ways[way] }))
  .sort((one, two) => two.now - one.now || two.before - one.before);

export function timesOf(group: JourneyGroup, span: number): number[] {
  return Array.from({ length: 56 }, (_, at) => sum(lastWeeks(span).map((week) => group.weeks[week]!.times[at]!)));
}
/** The three hours of the day with the most in them, or null when there is nothing. */
export function busiestPart(times: readonly number[]): number | null {
  const parts = Array.from({ length: 8 }, (_, part) => sum(times.filter((_n, at) => at % 8 === part)));
  const most = Math.max(...parts);
  return most > 0 ? parts.indexOf(most) : null;
}
