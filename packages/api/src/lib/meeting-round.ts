/**
 * ONE ROUND OF MEETINGS, CHOSEN (goal `the-week-comes-home`, Phase 9).
 *
 * Pure: the same people, week and clock give the same pairs, in whatever order
 * they arrive. The caller (`meetings.ts`) reads the rows; nothing here can
 * reach one, so a private save, a one-sided yes and a not now are simply not
 * among what this is given.
 *
 *   WHO       What two people share in their cohort-visible saves
 *             (`readCohortAffinity`) decides who is a candidate. Under
 *             MEETING_MIN_PULL nothing else is asked, so nobody is matched for
 *             the bus alone.
 *   WHICH     Among those, a pair about to be in the same small place (one
 *             tour, one bus, one team's hour, on the next day with anything
 *             left on it) counts for a little more: NEAR_WEIGHT of their own
 *             pull and never more, so it only ever passes a pair whose pull is
 *             nearly the same. Two of one team lose as much: they know each other
 *             already.
 *   TURNS     Strongest first. Then nobody sits out who need not: two people
 *             still alone are fitted in by parting one pair between them, and
 *             somebody still alone takes the place of whoever has had more
 *             suggestions than they have. So nobody is last twice while there
 *             is somebody they share something with. A pair both of whom said
 *             keep talking counts as one more had, and is read for nothing else.
 *   THE NEXT CHANCE  every pair carries the nearest time they could really
 *             talk: that small place, else a free evening, else a moment
 *             everybody is at. Null when the week holds none. An evening is
 *             one only when nothing either of them may be at fills it, and only
 *             while the week goes on the day after: on the last day nobody
 *             knows who is still there.
 *
 * The numbers were chosen on `tools/eval/meeting-round.ts` (`pnpm
 * eval:meeting-round`); the table is in the goal's log, 2026-12-29.
 */
import { createHash } from 'node:crypto';

/** Below this pull two people share nothing rare enough to be worth a meeting. No context lifts a pair over it. */
export const MEETING_MIN_PULL = 0.3;
/** How much of their own pull a pair gains by being about to be in the same small place. */
export const NEAR_WEIGHT = 0.25;
/** And how much a pair of one team loses. They have each other all week without being told. */
export const OWN_TEAM_WEIGHT = -0.25;
/** A chance sooner than this is gone before anybody has read about it. */
export const CHANCE_LEAD_MS = 30 * 60_000;
/** An evening is from six to eleven on the cohort's clock, and is one when this much of it is free in one piece. */
const EVENING_FROM = 18, EVENING_TO = 23, EVENING_MIN_MS = 90 * 60_000;
const DAY_MS = 86_400_000;

export type GroupingKind = 'team' | 'bus' | 'tour';
/** `everyone`: a moment the whole cohort is at. */
export type ChanceKind = GroupingKind | 'everyone' | 'evening';
export interface Chance { kind: ChanceKind; momentId: string | null; at: Date }
/** A moment standing on the schedule. One taken off it is not given to this at all. */
export interface WeekMoment { id: string; startsAt: Date; endsAt: Date; groupingId: string | null }
export interface Week {
  /** The cohort's clock. */
  zone: string;
  moments: readonly WeekMoment[];
  /** Every team, bus and tour, by id. */
  groupings: ReadonlyMap<string, GroupingKind>;
  /** What each person said they are in. Somebody who said nothing is not here. */
  memberOf: ReadonlyMap<string, ReadonlySet<string>>;
}
export interface RoundInput {
  people: readonly string[];
  between: (a: string, b: string) => number;
  before: ReadonlyArray<readonly [string, string]>;
  /** Names the round, so ties are drawn afresh each time and the same way twice. */
  round: string;
}
export interface NearRoundInput extends RoundInput {
  week: Week;
  now: Date;
  /** Pairs who BOTH said keep talking (`readMutualPairs`). */
  mutual: ReadonlyArray<readonly [string, string]>;
}
export interface Suggestion { first: string; second: string; pull: number }
export interface NearSuggestion extends Suggestion {
  /** Whether being about to be in the same small place counted for them. */
  near: boolean;
  chance: Chance | null;
}

const keyOf = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);
const draw = (round: string, key: string) => parseInt(createHash('sha256').update(`${round}:${key}`).digest('hex').slice(0, 8), 16);
const suggestionsHad = (pairs: RoundInput['before']) => {
  const had = new Map<string, number>();
  for (const pair of pairs) for (const id of pair) had.set(id, (had.get(id) ?? 0) + 1);
  return had;
};
/** Every pair above the floor that was never suggested, in id order. */
function candidatesOf(input: RoundInput): Suggestion[] {
  const people = [...new Set(input.people)].sort();
  const met = new Set(input.before.map(([a, b]) => keyOf(a, b)));
  const found: Suggestion[] = [];
  for (let i = 0; i < people.length; i += 1) for (let j = i + 1; j < people.length; j += 1) {
    const first = people[i]!, second = people[j]!;
    if (met.has(`${first}:${second}`)) continue;
    const pull = input.between(first, second);
    if (pull >= MEETING_MIN_PULL) found.push({ first, second, pull });
  }
  return found;
}

/**
 * The rule where the organizer set up no teams, buses or tours: strongest
 * pairs first; a person already matched this round waits for the next. Among
 * equal pulls, whoever has had fewer suggestions first, then a draw, so nobody
 * is left out by the alphabet or the clock.
 */
export function strongestRound(input: RoundInput): Suggestion[] {
  const had = suggestionsHad(input.before);
  const ranked = candidatesOf(input).map((pair) => ({ ...pair, had: (had.get(pair.first) ?? 0) + (had.get(pair.second) ?? 0), draw: draw(input.round, `${pair.first}:${pair.second}`) }))
    .sort((a, b) => b.pull - a.pull || a.had - b.had || a.draw - b.draw);
  const taken = new Set<string>(), pairs: Suggestion[] = [];
  for (const { first, second, pull } of ranked) {
    if (taken.has(first) || taken.has(second)) continue;
    taken.add(first); taken.add(second);
    pairs.push({ first, second, pull });
  }
  return pairs;
}

/** Minutes and hours on a wall in `zone`, both ways. */
function clockOf(zone: string) {
  const format = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
  /** The wall's reading, written as if it were UTC. */
  const wall = (at: number) => {
    const part = Object.fromEntries(format.formatToParts(at).map(({ type, value }) => [type, Number(value)]));
    return Date.UTC(part.year!, part.month! - 1, part.day!, part.hour!, part.minute!, part.second!);
  };
  return {
    day: (at: number) => Math.floor(wall(at) / DAY_MS),
    instant(day: number, hour: number) {
      const asked = day * DAY_MS + hour * 3_600_000;
      const near = asked - (wall(asked) - asked);
      return near - (wall(near) - asked);
    },
  };
}

/** For any two people, their next chance to talk, and whether it is a small place on the next day with anything left. */
export function chancesIn(week: Week, now: Date): (a: string, b: string) => { chance: Chance | null; near: boolean } {
  const clock = clockOf(week.zone), soon = now.getTime() + CHANCE_LEAD_MS;
  const moments = week.moments.map((moment) => ({ id: moment.id, from: moment.startsAt.getTime(), to: moment.endsAt.getTime(), groupingId: moment.groupingId,
    kind: moment.groupingId === null ? null : week.groupings.get(moment.groupingId) ?? null, day: clock.day(moment.startsAt.getTime()) }))
    .sort((x, y) => x.from - y.from || (x.id < y.id ? -1 : 1));
  const ahead = moments.filter((moment) => moment.from >= soon);
  const nextDay = ahead[0]?.day ?? null;
  const days = moments.map((moment) => moment.day), firstDay = Math.min(...days), lastDay = Math.max(...days);
  const evenings: Array<{ day: number; from: number; to: number; busy: typeof moments }> = [];
  for (let day = Math.max(firstDay, clock.day(soon)); day < lastDay; day += 1) {
    const from = Math.max(soon, clock.instant(day, EVENING_FROM)), to = clock.instant(day, EVENING_TO);
    if (to - from >= EVENING_MIN_MS) evenings.push({ day, from, to, busy: moments.filter((moment) => moment.to > from && moment.from < to) });
  }
  const none: ReadonlySet<string> = new Set();
  const inOf = (id: string) => week.memberOf.get(id) ?? none;
  const kindsOf = new Map([...week.memberOf].map(([id, theirs]) => [id, new Set([...theirs].map((one) => week.groupings.get(one)))]));
  /** At it, or not known not to be: somebody who never said which tour is theirs may be on this one. */
  const mayBeAt = (id: string, moment: (typeof moments)[number]) => moment.groupingId === null || inOf(id).has(moment.groupingId) || !kindsOf.get(id)?.has(moment.kind ?? undefined);
  const eveningOf = (a: string, b: string) => {
    for (const evening of evenings) {
      let from = evening.from;
      for (const moment of evening.busy) {
        if (!mayBeAt(a, moment) && !mayBeAt(b, moment)) continue;
        if (moment.from - from >= EVENING_MIN_MS) break;
        from = Math.max(from, moment.to);
      }
      if (evening.to - from >= EVENING_MIN_MS) return { day: evening.day, from };
    }
    return null;
  };
  return (a, b) => {
    const mine = inOf(a), theirs = inOf(b);
    const small = ahead.find((moment) => moment.groupingId !== null && moment.kind && mine.has(moment.groupingId) && theirs.has(moment.groupingId));
    const near = small !== undefined && small.day === nextDay;
    if (near) return { near, chance: { kind: small.kind!, momentId: small.id, at: new Date(small.from) } };
    const evening = eveningOf(a, b), everyone = ahead.find((moment) => moment.groupingId === null);
    /* the nearest day; on one day a small place before the evening, and the evening before a full hall */
    const [best] = [
      ...small ? [{ day: small.day, rank: 0, chance: { kind: small.kind!, momentId: small.id, at: new Date(small.from) } as Chance }] : [],
      ...evening ? [{ day: evening.day, rank: 1, chance: { kind: 'evening', momentId: null, at: new Date(evening.from) } as Chance }] : [],
      ...everyone ? [{ day: everyone.day, rank: 2, chance: { kind: 'everyone', momentId: everyone.id, at: new Date(everyone.from) } as Chance }] : [],
    ].sort((x, y) => x.day - y.day || x.rank - y.rank);
    return { near, chance: best?.chance ?? null };
  };
}

/** The rule where they did. `weight` and `ownTeam` are for the simulation: the product passes neither. */
export function nearRound(input: NearRoundInput, { weight = NEAR_WEIGHT, ownTeam = OWN_TEAM_WEIGHT }: { weight?: number; ownTeam?: number } = {}): NearSuggestion[] {
  const chanceOf = chancesIn(input.week, input.now);
  const had = suggestionsHad([...input.before, ...input.mutual]), hadOf = (id: string) => had.get(id) ?? 0;
  const teamOf = new Map([...input.week.memberOf].map(([id, theirs]) => [id, [...theirs].find((one) => input.week.groupings.get(one) === 'team')]));
  const known = (a: string, b: string) => { const team = teamOf.get(a); return team !== undefined && team === teamOf.get(b); };
  const ranked = candidatesOf(input).map((pair) => {
    const { chance, near } = chanceOf(pair.first, pair.second), team = known(pair.first, pair.second);
    return { ...pair, chance, near: near && !team, score: pair.pull * (1 + (team ? ownTeam : near ? weight : 0)),
      had: hadOf(pair.first) + hadOf(pair.second), draw: draw(input.round, `${pair.first}:${pair.second}`) };
  }).sort((a, b) => b.score - a.score || a.had - b.had || a.draw - b.draw);
  type Ranked = (typeof ranked)[number];
  const pairOf = new Map<string, Ranked>();
  const take = (pair: Ranked) => { pairOf.set(pair.first, pair); pairOf.set(pair.second, pair); };
  for (const pair of ranked) if (!pairOf.has(pair.first) && !pairOf.has(pair.second)) take(pair);

  const around = new Map<string, Ranked[]>();
  for (const pair of ranked) for (const id of [pair.first, pair.second]) { const theirs = around.get(id); if (theirs) theirs.push(pair); else around.set(id, [pair]); }
  const otherOf = (pair: Ranked, id: string) => (pair.first === id ? pair.second : pair.first);
  const alone = () => [...around.keys()].filter((id) => !pairOf.has(id)).sort();
  /* One pair parted for somebody alone: with somebody else alone too, so that
     nobody is; or, failing that, in the place of whoever has had more. Of each,
     the one that costs least. Every turn leaves fewer alone, or somebody alone
     who has had more, so it ends. */
  for (;;) {
    let best: { one: Ranked; two: Ranked | null; left: string; gain: number } | null = null;
    for (const id of alone()) for (const one of around.get(id)!) {
      const middle = otherOf(one, id), parted = pairOf.get(middle)!, left = otherOf(parted, middle);
      const two = around.get(left)!.find((pair) => { const other = otherOf(pair, left); return other !== id && !pairOf.has(other); }) ?? null;
      if (!two && hadOf(left) <= hadOf(id)) continue;
      const gain = one.score + (two?.score ?? 0) - parted.score;
      if (!best || Number(two !== null) > Number(best.two !== null) || (two !== null) === (best.two !== null) && gain > best.gain) best = { one, two, left, gain };
    }
    if (!best) break;
    pairOf.delete(best.left);
    take(best.one); if (best.two) take(best.two);
  }
  return [...new Set(pairOf.values())].sort((a, b) => ranked.indexOf(a) - ranked.indexOf(b)).map(({ first, second, pull, chance, near }) => ({ first, second, pull, chance, near }));
}
