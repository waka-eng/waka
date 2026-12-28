/**
 * ═══ TODAY'S ORDER BESIDE THE ORDER BY WHAT LANDS (docs/what-lands.md) ════
 *
 * Read by the weekly report (`scripts/weekly-seen-report.ts`). Read-only,
 * counts only: no words, no ids.
 *
 * HOW TWO ORDERS ARE COMPARED WHEN ONLY ONE WAS EVER SHOWN. At each choice
 * the shadow either named the line that was said (they AGREED) or another
 * (they DIFFERED). If the shadow knows something, the lines it agreed with
 * land more often than the ones it would have replaced. Each person is
 * compared only with themselves, so someone who answers everything cannot
 * carry the result.
 */
import { and, asc, eq, gte, inArray, lt } from 'drizzle-orm';

import { groupMembers, homeLineChoices } from '../db/index.js';
import type { getDb } from './db.js';
import { LANDING_RULE, LANDING_WINDOW_DAYS, loadPastHomeLines, type LandingKind } from './line-landing.js';

type Reader = Pick<ReturnType<typeof getDb>, 'select' | 'selectDistinctOn'>;

/** People who had lines of both kinds, before the comparison is read at all. */
export const LANDING_MIN_PEOPLE = 20;
/** Seen lines the shadow would have replaced, before it is read at all. */
export const LANDING_MIN_DIFFERED = 60;
/** How much more often the agreed lines must land, as a share. */
export const LANDING_MIN_MARGIN = 0.1;

export interface LandedLine { person: string; differed: boolean; kind: LandingKind }
export interface LandingComparison {
  agreed: { lines: number; landed: number; nos: number };
  differed: { lines: number; landed: number; nos: number };
  /** People with both kinds: the only ones the margin is read from. */
  people: number;
  /** Mean, over those people, of (landed share agreed − landed share differed). */
  margin: number | null;
  /** The lower end of its 95% interval, from the spread between people. */
  low: number | null;
  mayTurnOn: boolean;
  /** Every part of the rule not met yet. */
  missing: string[];
}

const LANDED: ReadonlySet<LandingKind> = new Set(['yes', 'kept', 'chatted', 'opened']);
const NO: ReadonlySet<LandingKind> = new Set(['no', 'corrected']);

/** The rule, pure. Every part must hold; nothing here turns anything on. */
export function compareOrders(lines: readonly LandedLine[]): LandingComparison {
  const tally = (rows: readonly LandedLine[]) => ({ lines: rows.length, landed: rows.filter(row => LANDED.has(row.kind)).length, nos: rows.filter(row => NO.has(row.kind)).length });
  const agreed = tally(lines.filter(row => !row.differed)), differed = tally(lines.filter(row => row.differed));
  const byPerson = new Map<string, LandedLine[]>();
  for (const row of lines) byPerson.set(row.person, [...(byPerson.get(row.person) ?? []), row]);
  const gaps = [...byPerson.values()].flatMap(rows => {
    const yes = tally(rows.filter(row => !row.differed)), no = tally(rows.filter(row => row.differed));
    return yes.lines && no.lines ? [yes.landed / yes.lines - no.landed / no.lines] : [];
  });
  const people = gaps.length;
  const margin = people ? gaps.reduce((sum, gap) => sum + gap, 0) / people : null;
  const low = people > 1 ? margin! - 1.96 * Math.sqrt(gaps.reduce((sum, gap) => sum + (gap - margin!) ** 2, 0) / (people - 1) / people) : null;
  const share = (part: number, whole: number) => whole ? part / whole : 0;
  const missing = [
    ...(people < LANDING_MIN_PEOPLE ? [`people with both kinds: ${people} of ${LANDING_MIN_PEOPLE}`] : []),
    ...(differed.lines < LANDING_MIN_DIFFERED ? [`seen lines it would have replaced: ${differed.lines} of ${LANDING_MIN_DIFFERED}`] : []),
    ...(margin === null || margin < LANDING_MIN_MARGIN ? ['the margin is under what is asked'] : []),
    ...(low === null || low <= 0 ? ['the margin could still be chance'] : []),
    ...(share(agreed.nos, agreed.lines) > share(differed.nos, differed.lines) ? ['the lines it agrees with are refused more often'] : []),
  ];
  return { agreed, differed, people, margin, low, mayTurnOn: missing.length === 0, missing };
}

export interface LandingReport { choices: number; oneLine: number; noOutcome: number; comparison: LandingComparison }

/** Every recorded choice of the window up to `to`, with what came of it since. */
export async function readLandingReport(db: Reader, to: Date, opts: { groupId?: string } = {}): Promise<LandingReport> {
  const from = new Date(to.getTime() - LANDING_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const people = await db.selectDistinctOn([homeLineChoices.profileId], { id: homeLineChoices.profileId }).from(homeLineChoices)
    .where(and(gte(homeLineChoices.createdAt, from), lt(homeLineChoices.createdAt, to), opts.groupId
      ? inArray(homeLineChoices.profileId, db.select({ id: groupMembers.profileId }).from(groupMembers).where(eq(groupMembers.groupId, opts.groupId))) : undefined))
    .orderBy(asc(homeLineChoices.profileId));
  const lines: LandedLine[] = [];
  let choices = 0, oneLine = 0, noOutcome = 0;
  for (const { id } of people) {
    /* The rule that learns also reads the outcomes here, so the two cannot disagree on what landing is. */
    for (const { choice, landing } of await loadPastHomeLines(db, id, to)) {
      if (!choice || choice.rule !== LANDING_RULE || choice.at >= to) continue;
      choices += 1;
      if (choice.candidates.length < 2) { oneLine += 1; continue; }
      if (!landing) { noOutcome += 1; continue; }
      lines.push({ person: id, differed: choice.shadowPick !== 0, kind: landing.kind });
    }
  }
  return { choices, oneLine, noOutcome, comparison: compareOrders(lines) };
}

export function renderLandingReport(report: LandingReport): string[] {
  const { comparison: at } = report;
  const pct = (part: number, whole: number) => whole ? `${Math.round(part / whole * 100)}%` : '—';
  const points = (value: number | null) => value === null ? '—' : `${Math.round(value * 100)} points`;
  const row = (name: string, side: LandingComparison['agreed']) => `| ${name} | ${side.lines} | ${side.landed} (${pct(side.landed, side.lines)}) | ${side.nos} (${pct(side.nos, side.lines)}) |`;
  return ['', '## Home\'s line: today\'s order beside the order by what lands (in shadow)', '',
    `The last ${LANDING_WINDOW_DAYS} days. Lines home chose: ${report.choices}. Only one line could lead: ${report.oneLine}. A real choice, but not seen or too new to tell: ${report.noOutcome}.`, '',
    '| The other order | Seen lines | Landed | Refused or corrected |', '|---|---|---|---|',
    row('would have said the same line', at.agreed), row('would have said another', at.differed), '',
    `Within each person who had both (${at.people}), the lines it agreed with landed ${points(at.margin)} more often; the low end of the 95% interval is ${points(at.low)}.`,
    at.mayTurnOn ? '**May be turned on.** Every part of the rule in docs/what-lands.md holds. Turning it on is a person\'s decision.' : `**Stays in shadow.** Not met: ${at.missing.join('; ')}.`, '',
    'What this cannot show: a line that was never said has no outcome, so nobody knows how the other order\'s own picks would have done. It also partly rewards a taste for what was already shown.'];
}
