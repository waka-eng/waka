/**
 * WHAT LANDS WITH THIS PERSON, the pure half (docs/what-lands.md): what kind
 * a line is, what came of it, how far a past may move an order, and the rule
 * for turning the order on.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Every function here is pure;
 * the lines are invented.
 */
import { describe, expect, it } from 'vitest';

import type { HomeLineCandidate, HomeLineShape } from '../db/schema-home-lines.js';
import { compareOrders, LANDING_MIN_DIFFERED, LANDING_MIN_PEOPLE, renderLandingReport, type LandedLine } from './line-landing-report.js';
import { LANDING_MAX_SHIFT, LANDING_SETTLE_DAYS, landingOf, landingOrder, landingTaste, lineShape, type LineReactions, type PastLine } from './line-landing.js';

const DAY = 24 * 60 * 60 * 1000;
const now = new Date('2026-12-01T09:00:00Z');
const ago = (days: number) => new Date(now.getTime() - days * DAY);
const THOUGHT: HomeLineShape = { type: 'tension', move: 'thought', ground: 'far' };
const QUESTION: HomeLineShape = { type: 'question', move: 'question', ground: 'one' };
const past = (shape: HomeLineShape, reactions: LineReactions, times = 1): PastLine[] => Array.from({ length: times }, () => ({ shape, landing: landingOf(reactions, now) }));
const yes = (days = 1): LineReactions => ({ verdict: { value: 'true', corrected: false, at: ago(days) } });
const no = (days = 1): LineReactions => ({ dismissedAt: ago(days) });
const line = (shape: HomeLineShape, score: number | null): HomeLineCandidate => ({ ...shape, score });

describe('what kind of line it is', () => {
  it('names the move, and how far apart its saves are', () => {
    expect(lineShape({ type: 'action', body: 'Would you sign the next poster?', savedAt: [ago(1)] })).toEqual({ type: 'action', move: 'act', ground: 'one' });
    expect(lineShape({ type: 'tension', body: '누가 그 숫자를 정했을까요?”', savedAt: [ago(1), ago(5)] })).toEqual({ type: 'tension', move: 'question', ground: 'near' });
    expect(lineShape({ type: 'hypothesis', body: 'The shop closes when you can see the end.', savedAt: [ago(1), ago(3), ago(40)] })).toEqual({ type: 'hypothesis', move: 'thought', ground: 'far' });
    expect(lineShape({ type: 'question', body: 'Which one.', savedAt: null })).toEqual({ type: 'question', move: 'question', ground: null });
  });
});

describe('what came of a line', () => {
  it('silence is not a no: never seen, or seen just now, is no outcome at all', () => {
    expect(landingOf({}, now)).toBeNull();
    expect(landingOf({ seenAt: ago(LANDING_SETTLE_DAYS - 0.1) }, now)).toBeNull();
    expect(landingOf({ seenAt: ago(LANDING_SETTLE_DAYS) }, now)).toMatchObject({ kind: 'passed', weight: 0.1 });
  });
  it('what they said outranks what they did, and doing anything outranks leaving it', () => {
    expect(landingOf({ dismissedAt: ago(1), chattedAt: ago(2), ...yes() }, now)?.kind).toBe('no');
    expect(landingOf({ keptAt: ago(1), verdict: { value: 'not_true', corrected: false, at: ago(3) } }, now)?.kind).toBe('kept');
    expect(landingOf({ verdict: { value: 'partly', corrected: true, at: ago(1) }, chattedAt: ago(1) }, now)).toMatchObject({ kind: 'corrected', value: -0.5 });
    expect(landingOf({ verdict: { value: 'partly', corrected: false, at: ago(1) }, openedAt: ago(1) }, now)?.kind).toBe('partly');
    expect(landingOf({ chattedAt: ago(1), openedAt: ago(1), seenAt: ago(9) }, now)).toMatchObject({ kind: 'chatted', value: 1 });
    expect(landingOf({ openedAt: ago(1), seenAt: ago(9) }, now)).toMatchObject({ kind: 'opened', value: 0.5 });
  });
});

describe('how far a past moves an order', () => {
  it('with nothing to go on, today\'s order comes back, whatever the scores', () => {
    /* The second scores higher and still stands second today: only a past may lift it. */
    expect(landingOrder([line(THOUGHT, 20), line(QUESTION, 28)], [], now)).toEqual([0, 1]);
    expect(landingOrder([line(THOUGHT, 20), line(QUESTION, 28)], past(THOUGHT, {}, 30), now)).toEqual([0, 1]);
  });
  it('one or two reactions barely move it', () => {
    const few = [...past(QUESTION, yes()), ...past(THOUGHT, no())];
    expect(landingTaste(QUESTION, few, now)).toBeGreaterThan(0);
    expect(Math.abs(landingTaste(QUESTION, few, now)) * LANDING_MAX_SHIFT).toBeLessThan(0.03);
    expect(landingOrder([line(THOUGHT, 24), line(QUESTION, 22)], few, now)).toEqual([0, 1]);
  });
  it('a steady difference puts a nearly as good line first', () => {
    expect(landingOrder([line(THOUGHT, 24), line(QUESTION, 23)], [...past(QUESTION, yes(), 10), ...past(THOUGHT, no(), 10)], now)).toEqual([1, 0]);
  });
  it('no kind can disappear: a clearly better line leads against any past', () => {
    const against = [...past(QUESTION, yes(0), 5000), ...past(THOUGHT, no(0), 5000)];
    expect(landingTaste(THOUGHT, against, now)).toBeGreaterThanOrEqual(-1);
    expect(landingOrder([line(THOUGHT, 30), line(QUESTION, 22)], against, now)).toEqual([0, 1]);
  });
  it('fades: the same past weighs less a season later', () => {
    const then = [...past(QUESTION, yes(1), 6), ...past(THOUGHT, no(1), 6)], old = [...past(QUESTION, yes(91), 6), ...past(THOUGHT, no(91), 6)];
    expect(landingTaste(QUESTION, old, now)).toBeGreaterThan(0);
    expect(landingTaste(QUESTION, old, now)).toBeLessThan(landingTaste(QUESTION, then, now) / 3);
  });
  it('being passed over says far less than a no', () => {
    const passed = [...past(QUESTION, yes(), 5), ...past(THOUGHT, { seenAt: ago(4) }, 5)], refused = [...past(QUESTION, yes(), 5), ...past(THOUGHT, no(4), 5)];
    expect(landingTaste(THOUGHT, passed, now)).toBeLessThan(0);
    expect(landingTaste(THOUGHT, passed, now)).toBeGreaterThan(landingTaste(THOUGHT, refused, now) / 2);
  });
  it('someone who does the same with everything prefers nothing, and being shown more is not a reason', () => {
    expect(landingTaste(THOUGHT, past(THOUGHT, yes(), 40), now)).toBeCloseTo(0);
    expect(landingTaste(THOUGHT, [...past(THOUGHT, yes(), 40), ...past(QUESTION, yes(), 1)], now)).toBeCloseTo(0);
    expect(landingTaste(THOUGHT, past(THOUGHT, { seenAt: ago(5) }, 40), now)).toBeCloseTo(0);
  });
});

describe('the rule for turning it on', () => {
  /** `people` each with three agreed and three differed lines. */
  const crowd = (people: number, agreedLand: number, differedLand: number): LandedLine[] => Array.from({ length: people }, (_, who) => [0, 1, 2].flatMap(at => [
    { person: `p${who}`, differed: false, kind: at < agreedLand ? 'chatted' as const : 'passed' as const },
    { person: `p${who}`, differed: true, kind: at < differedLand ? 'chatted' as const : 'passed' as const }])).flat();
  it('needs the people, the lines, the margin and more than chance, all at once', () => {
    expect(compareOrders([])).toMatchObject({ mayTurnOn: false, margin: null, people: 0 });
    expect(compareOrders(crowd(LANDING_MIN_PEOPLE, 2, 1))).toMatchObject({ mayTurnOn: true, missing: [] });
    expect(LANDING_MIN_DIFFERED).toBeLessThanOrEqual(LANDING_MIN_PEOPLE * 3);
    expect(compareOrders(crowd(LANDING_MIN_PEOPLE - 1, 3, 0)).mayTurnOn).toBe(false);
    expect(compareOrders(crowd(LANDING_MIN_PEOPLE, 1, 1)).missing).toEqual(['the margin is under what is asked', 'the margin could still be chance']);
  });
  it('is not carried by one person who answers everything', () => {
    const loud: LandedLine[] = Array.from({ length: 500 }, () => ({ person: 'loud', differed: false, kind: 'yes' as const }));
    expect(compareOrders([...loud, ...crowd(LANDING_MIN_PEOPLE, 1, 1)]).mayTurnOn).toBe(false);
  });
  it('stays off when the lines it agrees with are refused more often', () => {
    const lines = crowd(LANDING_MIN_PEOPLE, 2, 1).map(row => row.kind === 'passed' && !row.differed ? { ...row, kind: 'no' as const } : row);
    expect(compareOrders(lines)).toMatchObject({ mayTurnOn: false, missing: ['the lines it agrees with are refused more often'] });
  });
  it('says it is in shadow, what is missing, and what it cannot show', () => {
    const text = renderLandingReport({ choices: 3, oneLine: 1, noOutcome: 1, comparison: compareOrders(crowd(1, 1, 0)) }).join('\n');
    expect(text).toContain('Stays in shadow');
    expect(text).toContain('people with both kinds: 1 of 20');
    expect(text).toContain('a line that was never said has no outcome');
  });
});
