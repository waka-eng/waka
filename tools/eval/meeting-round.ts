/**
 * FIVE ROUNDS OF MEETINGS, THREE RULES, INVENTED STUDENTS (goal
 * `the-week-comes-home`, Phase 9; 2026-12-29).
 *
 *     pnpm eval:meeting-round            the tables in the goal's log
 *     pnpm eval:meeting-round --sweep    how the weight was chosen
 *
 * Free and offline: no database, no model, no network, no key. The pull is the
 * product's own (`readCohortAffinity`, given invented rows in place of a
 * database) and so are the two rules it compares (`lib/meeting-round.ts`); the
 * third, "only people who share a team, bus or tour", exists only here.
 *
 * THE WEEK. 150 students, teams of about eight, four buses (a team rides
 * together), five tours (three on the second day, two on the fourth; everybody
 * is on one each day), five days. Each student has two of thirty interests and
 * saves between once and forty times, unevenly, spread over the week; a round
 * is asked for at half past twelve each day and reads what is there by then.
 * Every save holds words of that day's talk, of one interest and of nothing in
 * particular. Half write in Korean and half in English.
 *
 * A GUIDE, NOT PROOF. The students are dice. What it can say is what each rule
 * costs against the others on the same students. What share of real pairs talk
 * is for the week itself. "Both keep talking" is an assumption (four in five
 * say yes to somebody they share an interest with, one in four to anybody
 * else) and is here only because the rule reads it.
 */
import { pathToFileURL } from 'node:url';

import { readCohortAffinity } from '../../packages/api/src/lib/cohort-affinity.js';
import { chancesIn, nearRound, strongestRound, type GroupingKind, type Week, type WeekMoment } from '../../packages/api/src/lib/meeting-round.js';

const ZONE = 'Asia/Seoul', DAY = 86_400_000, HOUR = 3_600_000;
const at = (day: number, hour: number) => new Date(Date.parse('2027-01-25T00:00:00+09:00') + day * DAY + hour * HOUR);

function dice(seed: number) {
  let a = seed >>> 0;
  const next = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return { next, below: (n: number) => Math.floor(next() * n), normal: () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next()) };
}
/** Invented words, one for each number, in either script. */
const LATIN = 'bdfgklmnprstvz', VOWEL = 'aeiou';
const latin = (n: number) => [n % 14, Math.floor(n / 14) % 14, Math.floor(n / 196) % 14].map((c, i) => LATIN[c]! + VOWEL[(c + i) % 5]!).join('') + 'x';
const hangul = (n: number) => [n % 90, Math.floor(n / 90) % 90].map((c) => String.fromCharCode(0xac01 + c * 28)).join('') + '숲';

export interface Shape { students: number; teamOf: number; buses: number; tours: boolean; days: number; seed: number }
interface Student { id: string; interests: [number, number]; saves: Array<{ day: number; hour: number; text: string; vector: number[] }>; groupings: string[] }

const INTERESTS = 30, AXES = 48;
export function inventWeek(shape: Shape): { students: Student[]; week: Week } {
  const d = dice(shape.seed);
  const teams = Math.max(1, Math.round(shape.students / shape.teamOf));
  const groupings = new Map<string, GroupingKind>();
  for (let i = 0; i < teams; i += 1) groupings.set(`team-${i}`, 'team');
  for (let i = 0; i < shape.buses; i += 1) groupings.set(`bus-${i}`, 'bus');
  if (shape.tours) for (let i = 0; i < 5; i += 1) groupings.set(`tour-${i}`, 'tour');
  const students = Array.from({ length: shape.students }, (_, n): Student => {
    const korean = d.next() < 0.5, first = d.below(INTERESTS), second = (first + 1 + d.below(INTERESTS - 1)) % INTERESTS;
    /* one in ten saves once; the middle one about seven times; the most, forty */
    const count = d.next() < 0.1 ? 1 : Math.min(40, Math.max(1, Math.round(Math.exp(2 + 0.8 * d.normal()))));
    const word = (k: number) => (korean ? hangul(k) : latin(k));
    const saves = Array.from({ length: count }, () => {
      const day = d.below(shape.days), interest = d.next() < 0.65 ? first : second;
      const words = [word(day * 6 + d.below(6)), word(day * 6 + d.below(6)), word(100 + interest * 12 + d.below(12)), word(100 + interest * 12 + d.below(12)), word(500 + d.below(400)), word(500 + d.below(400))];
      const vector = Array.from({ length: AXES }, (_, i) => 0.45 * d.normal() + (i === interest ? 1 : 0) + (i === INTERESTS + day ? 1.5 : 0));
      return { day, hour: 9 + 13 * d.next(), text: words.join(' '), vector };
    });
    const team = n % teams, tours = shape.tours ? [`tour-${d.below(3)}`, `tour-${3 + d.below(2)}`] : [];
    return { id: `s${String(n).padStart(3, '0')}`, interests: [first, second], saves, groupings: [`team-${team}`, `bus-${team % shape.buses}`, ...tours] };
  });
  const moments: WeekMoment[] = [];
  const add = (day: number, from: number, to: number, groupingId: string | null = null) => moments.push({ id: `m${moments.length}`, startsAt: at(day, from), endsAt: at(day, to), groupingId });
  const each = (kind: GroupingKind, then: (id: string, index: number) => void) => [...groupings].filter(([, one]) => one === kind).forEach(([id], index) => then(id, index));
  for (let day = 0; day < shape.days; day += 1) {
    each('bus', (id) => add(day, 8.5, 9.25, id));
    add(day, 10, 12);
    if (shape.tours && (day === 1 || day === 3)) each('tour', (id, index) => { if ((index < 3) === (day === 1)) add(day, 14, 17, id); });
    else add(day, 14, 16.5);
    if (day % 2 === 0) each('team', (id) => add(day, 17, 18, id));
    each('bus', (id) => add(day, 18.25, 19, id));
  }
  return { students, week: { zone: ZONE, moments, groupings, memberOf: new Map(students.map((one) => [one.id, new Set(one.groupings)])) } };
}

export const RULES = ['today', 'only those who share a place', 'near'] as const;
export type Rule = (typeof RULES)[number];
export interface Outcome {
  /** With a suggestion in an average round, of those with a save there by then; and of all students, with one or more in the week. */
  inARound: number; inTheWeek: number;
  pull: number; sameInterest: number;
  /** Of all pairs: together in a small place later that day, and with any chance later that day. */
  placeToday: number; chanceToday: number;
  ownTeam: number;
  /** The fewest suggestions anybody had, and how many students had fewer than two. */
  fewest: number; underTwo: number;
  /** The most rounds anybody sat out with a save there to be read. */
  satOut: number;
}

export async function runWeek(shape: Shape, rule: Rule, options: { weight?: number; ownTeam?: number; rounds?: number[] } = {}): Promise<Outcome> {
  const { students, week } = inventWeek(shape);
  const d = dice(shape.seed + 9_000), byId = new Map(students.map((one) => [one.id, one]));
  const share = (a: string, b: string) => byId.get(a)!.interests.some((one) => byId.get(b)!.interests.includes(one));
  const before: Array<[string, string]> = [], mutual: Array<[string, string]> = [], had = new Map<string, number>(students.map((one) => [one.id, 0]));
  const out = new Map<string, number>();
  let seats = 0, present = 0, pulls = 0, alike = 0, placed = 0, chanced = 0, teammates = 0, pairs = 0;
  const rounds = options.rounds ?? Array.from({ length: shape.days }, (_, day) => day + 12.5 / 24);
  for (const [n, time] of rounds.entries()) {
    const day = Math.floor(time), now = new Date(at(0, 0).getTime() + time * DAY);
    const there = students.map((one) => ({ one, saves: one.saves.filter((save) => at(save.day, save.hour) <= now) })).filter(({ saves }) => saves.length);
    const rows = there.flatMap(({ one, saves }) => saves.map((save) => ({ profile_id: one.id, text: save.text, readings: null, vector: save.vector, model: 'invented' })));
    const people = there.map(({ one }) => one.id);
    present += people.length;
    for (const id of people) out.set(id, (out.get(id) ?? 0) + 1);
    const affinity = await readCohortAffinity({ execute: async () => rows } as never, 'invented', people);
    const input = { people, between: affinity.between, before, round: `${shape.seed}:${n}` };
    const chanceOf = chancesIn(week, now);
    const together = (a: string, b: string) => [...week.memberOf.get(a)!].some((one) => week.memberOf.get(b)!.has(one));
    const chosen = rule === 'near' ? nearRound({ ...input, week, now, mutual }, options)
      : strongestRound(rule === 'today' ? input : { ...input, between: (a, b) => (together(a, b) ? affinity.between(a, b) : 0) });
    const today = (chance: { at: Date } | null) => chance !== null && Math.floor((chance.at.getTime() - at(0, 0).getTime()) / DAY) === day;
    for (const { first, second, pull } of chosen) {
      const { chance, near } = chanceOf(first, second);
      pairs += 1; pulls += pull; seats += 2;
      if (share(first, second)) alike += 1;
      if (near && today(chance)) placed += 1;
      if (today(chance)) chanced += 1;
      if (byId.get(first)!.groupings[0] === byId.get(second)!.groupings[0]) teammates += 1;
      had.set(first, had.get(first)! + 1); had.set(second, had.get(second)! + 1);
      for (const id of [first, second]) out.set(id, out.get(id)! - 1);
      before.push([first, second]);
      const yes = share(first, second) ? 0.8 : 0.25;
      if (d.next() < yes && d.next() < yes) mutual.push([first, second]);
    }
  }
  const counts = [...had.values()];
  return { inARound: seats / present, inTheWeek: counts.filter((n) => n > 0).length / students.length, pull: pulls / pairs, sameInterest: alike / pairs,
    placeToday: placed / pairs, chanceToday: chanced / pairs, ownTeam: teammates / pairs, fewest: Math.min(...counts), underTwo: counts.filter((n) => n < 2).length, satOut: Math.max(...out.values()) };
}

/** The same rule over several invented weeks, averaged; the two about the worst-off student are the worst of any week. */
export async function runWeeks(shape: Omit<Shape, 'seed'>, weeks: number, rule: Rule, options: Parameters<typeof runWeek>[2] = {}): Promise<Outcome> {
  const all: Outcome[] = [];
  for (let seed = 1; seed <= weeks; seed += 1) all.push(await runWeek({ ...shape, seed }, rule, options));
  const mean = (key: keyof Outcome) => all.reduce((sum, one) => sum + one[key], 0) / all.length;
  return { inARound: mean('inARound'), inTheWeek: mean('inTheWeek'), pull: mean('pull'), sameInterest: mean('sameInterest'), placeToday: mean('placeToday'), chanceToday: mean('chanceToday'), ownTeam: mean('ownTeam'),
    fewest: Math.min(...all.map((one) => one.fewest)), underTwo: mean('underTwo'), satOut: Math.max(...all.map((one) => one.satOut)) };
}

export const COHORT = { students: 150, teamOf: 8, buses: 4, tours: true, days: 5 } as const;
/** January 10: five people, one day, two teams on one bus, a round every ninety minutes. */
export const FIVE = { students: 5, teamOf: 3, buses: 1, tours: false, days: 1 } as const;
export const FIVE_ROUNDS = [11, 12.5, 14, 15.5, 17].map((hour) => hour / 24);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const pct = (n: number) => `${(100 * n).toFixed(1)}%`;
  const table = (title: string, rows: Array<[string, Outcome]>) => console.log([`\n### ${title}\n`,
    '| Rule | With a suggestion in an average round, of those with a save by then | At least one in the week | Average pull | Share an interest | Same small place that day | Any chance that day | Own team | Fewest anybody had | Students with under two | Most rounds sat out with a save there |',
    '|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map(([name, o]) => `| ${name} | ${pct(o.inARound)} | ${pct(o.inTheWeek)} | ${o.pull.toFixed(2)} | ${pct(o.sameInterest)} | ${pct(o.placeToday)} | ${pct(o.chanceToday)} | ${pct(o.ownTeam)} | ${o.fewest} | ${o.underTwo.toFixed(1)} | ${o.satOut} |`)].join('\n'));
  if (process.argv.includes('--sweep')) {
    const rows: Array<[string, Outcome]> = [];
    for (const weight of [0, 0.1, 0.25, 0.5, 1, 3]) rows.push([`weight ${weight}`, await runWeeks(COHORT, 6, 'near', { weight })]);
    for (const ownTeam of [0.25, 0, -0.5]) rows.push([`weight 0.25, own team ${ownTeam}`, await runWeeks(COHORT, 6, 'near', { weight: 0.25, ownTeam })]);
    table('The weight, 150 students, six weeks each', rows);
  } else {
    for (const [title, shape, weeks, rounds] of [['150 students, five rounds, twelve invented weeks', COHORT, 12, undefined], ['Five students, one day, five rounds, forty invented days', FIVE, 40, FIVE_ROUNDS]] as const) {
      const rows: Array<[string, Outcome]> = [];
      for (const rule of RULES) rows.push([rule, await runWeeks(shape, weeks, rule, { rounds: rounds && [...rounds] })]);
      table(title, rows);
    }
  }
}
