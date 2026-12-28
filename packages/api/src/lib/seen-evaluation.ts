/**
 * ═══ THE WEEKLY "THAT'S ME" READING (docs/craft/wow-moments-research.md,
 * "Measuring seen", 2026-12-06) ═══
 *
 * Rating a sentence alone cannot tell "true of me" from "true of anyone,
 * said kindly" (Forer's students gave one identical sketch 4.3 of 5). So
 * this reads the answers people already give, contrastively and within
 * each person, and never asks anything new on the page:
 *
 *   NET SEEN: of the verdicts given on what WAKA said about someone (the
 *   claim register's "true / partly / not true"), the share "true" minus the
 *   share "not true". The subtraction is the point: confident wrongness
 *   costs, which a cold reading never pays when lines are rated alone.
 *   QUESTION: how often the post-save question was asked, answered, and why
 *   it was held back, and the holdout comparison: saves in the week after a
 *   save whose question was held out, against one whose question was asked.
 *   FIRST TRUE: days from an account's start to its first "true".
 *   JUDGES: Cohen's kappa of each judge's labels against the founder's
 *   weekly ~20 (seen / generic / wrong). Kappa, not agreement, which hides
 *   10-20 point gaps; a judge below about 0.4 is reprompted or retired
 *   (a convention, not a sourced number).
 *   LINEUPS: one real moment among four decoys; an exact one-sided binomial
 *   test against the 20% chance rate.
 *
 * The pure parts are here with their tests; the database read is below
 * them; the report is `scripts/weekly-seen-report.ts`. Nothing it reads or
 * writes holds a save's words: ids, counts and verdicts only.
 */
import { sql } from 'drizzle-orm';

import { renderLandingReport, type LandingReport } from './line-landing-report.js';
import { renderTwinLabels, type TwinLabelVerdict } from './twin-labels.js';

export type SeenLabel = 'seen' | 'generic' | 'wrong';
export const SEEN_LABELS: readonly SeenLabel[] = ['seen', 'generic', 'wrong'];
/** One real moment among four decoys. */
export const LINEUP_CHANCE = 0.2;
/** Below this, a judge is reprompted or retired (a convention). */
export const JUDGE_KAPPA_FLOOR = 0.4;
/** The week after a save in which the holdout comparison counts saves. */
export const HOLDOUT_FOLLOW_DAYS = 7;
/** A no and a yes this close, from one person on one kind of thing, make a
 * pair: what they turned down beside what they kept. The raw material of an
 * "X over Y" reading. */
export const NO_PAIR_DAYS = 14;

export interface VerdictCounts { true: number; partly: number; notTrue: number }

/** True share minus not-true share of the verdicts given; null with none. */
export function netSeenRate(counts: VerdictCounts): number | null {
  const given = counts.true + counts.partly + counts.notTrue;
  return given ? (counts.true - counts.notTrue) / given : null;
}

/** Cohen's kappa of two raters over the same items; null when undefined. */
export function cohensKappa<T extends string>(a: readonly T[], b: readonly T[]): number | null {
  if (a.length !== b.length) throw new Error('kappa needs the same items rated by both');
  const n = a.length;
  if (!n) return null;
  let agree = 0;
  const left = new Map<T, number>(), right = new Map<T, number>();
  for (let i = 0; i < n; i += 1) {
    if (a[i] === b[i]) agree += 1;
    left.set(a[i]!, (left.get(a[i]!) ?? 0) + 1);
    right.set(b[i]!, (right.get(b[i]!) ?? 0) + 1);
  }
  let expected = 0;
  for (const [label, count] of left) expected += (count / n) * ((right.get(label) ?? 0) / n);
  if (expected === 1) return null;
  return (agree / n - expected) / (1 - expected);
}

/** P(X >= hits) for X ~ Binomial(trials, chance): the one-sided exact test. */
export function binomialTailP(hits: number, trials: number, chance = LINEUP_CHANCE): number {
  if (!Number.isInteger(hits) || !Number.isInteger(trials) || hits < 0 || trials < 0 || hits > trials) {
    throw new Error('hits and trials must be whole, with hits <= trials');
  }
  let p = 0;
  let term = Math.pow(1 - chance, trials); // P(X = 0)
  for (let k = 0; k <= trials; k += 1) {
    if (k >= hits) p += term;
    term = term * ((trials - k) / (k + 1)) * (chance / (1 - chance));
  }
  return Math.min(1, p);
}

/** Median of whole numbers, or null. */
export function median(values: readonly number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/* ─── Labels and lineups, as the founder writes them by hand ───────────── */

/** `id,founder,<judge>,...` with one label per cell; blank cells are skipped per judge. */
export function judgeKappas(csv: string): Array<{ judge: string; items: number; kappa: number | null }> {
  const rows = csv.trim().split(/\r?\n/).map(line => line.split(',').map(cell => cell.trim()));
  const [head, ...body] = rows;
  if (!head || head[1] !== 'founder') throw new Error('labels need a header: id,founder,<judge>,...');
  const label = (cell: string | undefined, where: string): SeenLabel | null => {
    if (!cell) return null;
    if (!(SEEN_LABELS as readonly string[]).includes(cell)) throw new Error(`${where}: "${cell}" is not seen, generic or wrong`);
    return cell as SeenLabel;
  };
  return head.slice(2).map((judge, offset) => {
    const pairs: Array<[SeenLabel, SeenLabel]> = [];
    body.forEach((row, line) => {
      const founder = label(row[1], `line ${line + 2}, founder`);
      const theirs = label(row[offset + 2], `line ${line + 2}, ${judge}`);
      if (founder && theirs) pairs.push([founder, theirs]);
    });
    return { judge, items: pairs.length, kappa: cohensKappa(pairs.map(p => p[0]), pairs.map(p => p[1])) };
  });
}

/** `design,hits,trials`: each design's lineup hits, tested against chance. */
export function lineupResults(csv: string): Array<{ design: string; hits: number; trials: number; p: number }> {
  const rows = csv.trim().split(/\r?\n/).map(line => line.split(',').map(cell => cell.trim()));
  const [head, ...body] = rows;
  if (!head || head.join(',') !== 'design,hits,trials') throw new Error('lineups need a header: design,hits,trials');
  return body.filter(row => row.length >= 3 && row[0]).map(([design, hits, trials]) => {
    const h = Number(hits), t = Number(trials);
    return { design: design!, hits: h, trials: t, p: binomialTailP(h, t) };
  });
}

/* ─── The database read ─────────────────────────────────────────────────── */

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> };
const rowsOf = <T>(result: unknown): T[] => (Array.isArray(result) ? result : (result as { rows?: T[] }).rows ?? []) as T[];

export interface SeenWeek {
  from: Date; to: Date;
  /** `knew` and `new`: the second answer under a True or Partly (`feedback.novelty`), where one was given. */
  verdicts: Array<{ targetType: string } & VerdictCounts & { profiles: number; knew: number; new: number }>;
  question: {
    reactions: number; asked: number; answered: number;
    withheld: Record<string, number>;
    /** Saves made in the following week, per reaction, by whether the question was held out or asked. */
    followingSaves: { heldOut: number | null; asked: number | null; heldOutReactions: number; askedReactions: number };
  };
  firstTrue: { accountsStarted: number; reachedTrue: number; medianDays: number | null };
  /** Hidden twins found in shadow this week, both saves still in memory, for the founder to label. */
  twins: { pairs: number; profiles: number };
  /** Each no this week, by kind, and how many stand beside a kept yes. */
  nos: Array<{ kind: string; nos: number; paired: number; profiles: number }>;
  /** Saves made this week by what arrived (see ARRIVAL_SHAPES), the baseline
   * for "does the share of saves from outside WAKA rise?". */
  arrivals: Array<{ shape: ArrivalShape; saves: number; profiles: number }>;
  /** The door each save recorded (`inspirations.arrived_via`, from 2026-12-09); null is typed in WAKA or older. */
  doors: Array<{ door: string; saves: number }>;
}

/**
 * WHAT ARRIVED, read from the save itself: no save records the door it came
 * through, so the shape stands in for it. First match wins, in this order:
 * - agent:      an agent wrote it on its own initiative (`source = 'agent'`).
 * - ai chat:    it holds a quoted reply ("> " lines), which is how a pasted or
 *               shared AI chat is kept (ai-chat-share.ts). A hand-typed quote
 *               counts here too; it is rare.
 * - screenshot: it carries an image.
 * - link:       it carries a link (a bookmark from another app).
 * - file:       it carries a file or a voice note.
 * - words:      only the person's own words, typed in WAKA or noted elsewhere.
 * Everything but "words" and "agent" came from somewhere else.
 */
export const ARRIVAL_SHAPES = ['agent', 'ai chat', 'screenshot', 'link', 'file', 'words'] as const;
export type ArrivalShape = (typeof ARRIVAL_SHAPES)[number];
const FROM_ELSEWHERE: ReadonlySet<ArrivalShape> = new Set(['ai chat', 'screenshot', 'link', 'file']);

/** Everything the weekly report says, for [from, to). Read-only. */
export async function readSeenWeek(db: Executor, from: Date, to: Date, opts: { groupId?: string } = {}): Promise<SeenWeek> {
  const f = from.toISOString(), t = to.toISOString();
  /* `--group`: only members of one group (a cohort, goal `the-week-comes-home`).
     Membership is read from `group_members`; nothing about the group's saves. */
  const inGroup = (column: ReturnType<typeof sql>) => opts.groupId
    ? sql`AND ${column} IN (SELECT gm.profile_id FROM group_members gm WHERE gm.group_id = ${opts.groupId}::uuid)`
    : sql``;
  const verdicts = rowsOf<{ target_type: string; t: string; partly: string; not_true: string; knew: string; new_to_them: string; profiles: string }>(await db.execute(sql`
    SELECT target_type::text AS target_type,
      count(*) FILTER (WHERE value = 'true') AS t,
      count(*) FILTER (WHERE value = 'partly') AS partly,
      count(*) FILTER (WHERE value = 'not_true') AS not_true,
      count(*) FILTER (WHERE novelty = 'knew') AS knew,
      count(*) FILTER (WHERE novelty = 'new') AS new_to_them,
      count(DISTINCT profile_id) AS profiles
    FROM feedback WHERE created_at >= ${f}::timestamptz AND created_at < ${t}::timestamptz ${inGroup(sql`profile_id`)}
    GROUP BY target_type ORDER BY target_type`));
  const [reactionRow] = rowsOf<{ reactions: string; asked: string; answered: string }>(await db.execute(sql`
    SELECT count(*) AS reactions,
      count(*) FILTER (WHERE question IS NOT NULL) AS asked,
      count(*) FILTER (WHERE answered_at IS NOT NULL) AS answered
    FROM save_reactions WHERE created_at >= ${f}::timestamptz AND created_at < ${t}::timestamptz ${inGroup(sql`profile_id`)}`));
  const withheld = rowsOf<{ reason: string; n: string }>(await db.execute(sql`
    SELECT ask_withheld AS reason, count(*) AS n FROM save_reactions
    WHERE ask_withheld IS NOT NULL AND created_at >= ${f}::timestamptz AND created_at < ${t}::timestamptz ${inGroup(sql`profile_id`)}
    GROUP BY ask_withheld ORDER BY ask_withheld`));
  /* Only reactions whose following week has ended, so the two arms count
     the same span. */
  const following = rowsOf<{ arm: string; reactions: string; mean: string | null }>(await db.execute(sql`
    SELECT arm, count(*) AS reactions, avg(after) AS mean FROM (
      SELECT CASE WHEN r.ask_withheld = 'holdout' THEN 'held_out' ELSE 'asked' END AS arm,
        (SELECT count(*) FROM inspirations i WHERE i.profile_id = r.profile_id
          AND i.created_at > r.created_at
          AND i.created_at <= r.created_at + (${HOLDOUT_FOLLOW_DAYS} || ' days')::interval) AS after
      FROM save_reactions r
      WHERE (r.ask_withheld = 'holdout' OR r.question IS NOT NULL)
        AND r.created_at >= ${f}::timestamptz AND r.created_at < ${t}::timestamptz
        AND r.created_at + (${HOLDOUT_FOLLOW_DAYS} || ' days')::interval <= now() ${inGroup(sql`r.profile_id`)}
    ) AS arms GROUP BY arm`));
  const firstTrue = rowsOf<{ days: string | null }>(await db.execute(sql`
    SELECT (SELECT extract(epoch FROM min(fb.created_at) - a.created_at) / 86400
        FROM profiles p JOIN feedback fb ON fb.profile_id = p.id AND fb.value = 'true'
        WHERE p.account_id = a.id) AS days
    FROM accounts a
    WHERE a.created_at >= ${f}::timestamptz - interval '28 days' AND a.created_at < ${t}::timestamptz
      AND a.guest_expires_at IS NULL
      ${opts.groupId ? sql`AND EXISTS (SELECT 1 FROM profiles gp WHERE gp.account_id = a.id ${inGroup(sql`gp.id`)})` : sql``}`));
  const [twinRow] = rowsOf<{ pairs: string; profiles: string }>(await db.execute(sql`
    SELECT count(*) AS pairs, count(DISTINCT tw.profile_id) AS profiles FROM save_twins tw
    JOIN inspirations a ON a.profile_id = tw.profile_id AND a.id = tw.inspiration_id AND a.memory_excluded_at IS NULL
    JOIN inspirations b ON b.profile_id = tw.profile_id AND b.id = tw.twin_id AND b.memory_excluded_at IS NULL
    WHERE tw.created_at >= ${f}::timestamptz AND tw.created_at < ${t}::timestamptz ${inGroup(sql`tw.profile_id`)}`));
  /* THE NO'S, PAIRED. A verdict of "not true" beside a "true" on the same
     kind of thing; a declined harvest line beside a kept one; a dismissed
     signal beside a signal the person called true. Same person, within
     NO_PAIR_DAYS either side. Counts only: no words leave the database. */
  const nos = rowsOf<{ kind: string; nos: string; paired: string; profiles: string }>(await db.execute(sql`
    WITH events AS (
      SELECT 'verdict on ' || target_type::text AS kind, profile_id, created_at AS at,
        CASE value WHEN 'not_true' THEN 'no' ELSE 'yes' END AS said
      FROM feedback WHERE value IN ('true', 'not_true')
      UNION ALL
      SELECT 'harvest line', profile_id, decided_at, CASE status WHEN 'declined' THEN 'no' ELSE 'yes' END
      FROM harvest_candidates WHERE status IN ('kept', 'declined') AND decided_at IS NOT NULL
      UNION ALL
      SELECT 'signal', profile_id, dismissed_at, 'no' FROM signals WHERE dismissed_at IS NOT NULL
      UNION ALL
      SELECT 'signal', profile_id, created_at, 'yes' FROM feedback WHERE target_type::text = 'signal' AND value = 'true'
    )
    SELECT n.kind, count(*) AS nos, count(DISTINCT n.profile_id) AS profiles,
      count(*) FILTER (WHERE EXISTS (SELECT 1 FROM events y WHERE y.said = 'yes' AND y.kind = n.kind
        AND y.profile_id = n.profile_id
        AND y.at BETWEEN n.at - (${NO_PAIR_DAYS} || ' days')::interval AND n.at + (${NO_PAIR_DAYS} || ' days')::interval)) AS paired
    FROM events n
    WHERE n.said = 'no' AND n.at >= ${f}::timestamptz AND n.at < ${t}::timestamptz ${inGroup(sql`n.profile_id`)}
    GROUP BY n.kind ORDER BY n.kind`));
  const arrivals = rowsOf<{ shape: ArrivalShape; saves: string; profiles: string }>(await db.execute(sql`
    SELECT shape, count(*) AS saves, count(DISTINCT profile_id) AS profiles FROM (
      SELECT i.profile_id, CASE
        WHEN i.source = 'agent' THEN 'agent'
        WHEN i.text ~ '(^|\n)>' THEN 'ai chat'
        WHEN EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'image') THEN 'screenshot'
        WHEN EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'link') THEN 'link'
        WHEN EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id) THEN 'file'
        ELSE 'words' END AS shape
      FROM inspirations i WHERE i.created_at >= ${f}::timestamptz AND i.created_at < ${t}::timestamptz ${inGroup(sql`i.profile_id`)}
    ) AS shaped GROUP BY shape`));
  const doors = rowsOf<{ door: string | null; saves: string }>(await db.execute(sql`
    SELECT arrived_via AS door, count(*) AS saves FROM inspirations
    WHERE created_at >= ${f}::timestamptz AND created_at < ${t}::timestamptz ${inGroup(sql`profile_id`)}
    GROUP BY arrived_via ORDER BY arrived_via NULLS LAST`));
  const arm = (name: string) => following.find(row => row.arm === name);
  const reached = firstTrue.map(row => row.days).filter((d): d is string => d !== null).map(Number);
  return {
    from, to,
    verdicts: verdicts.map(row => ({ targetType: row.target_type, true: Number(row.t), partly: Number(row.partly),
      notTrue: Number(row.not_true), profiles: Number(row.profiles), knew: Number(row.knew), new: Number(row.new_to_them) })),
    question: {
      reactions: Number(reactionRow?.reactions ?? 0), asked: Number(reactionRow?.asked ?? 0), answered: Number(reactionRow?.answered ?? 0),
      withheld: Object.fromEntries(withheld.map(row => [row.reason, Number(row.n)])),
      followingSaves: {
        heldOut: arm('held_out')?.mean == null ? null : Number(arm('held_out')!.mean),
        asked: arm('asked')?.mean == null ? null : Number(arm('asked')!.mean),
        heldOutReactions: Number(arm('held_out')?.reactions ?? 0), askedReactions: Number(arm('asked')?.reactions ?? 0),
      },
    },
    twins: { pairs: Number(twinRow?.pairs ?? 0), profiles: Number(twinRow?.profiles ?? 0) },
    nos: nos.map(row => ({ kind: row.kind, nos: Number(row.nos), paired: Number(row.paired), profiles: Number(row.profiles) })),
    arrivals: ARRIVAL_SHAPES.flatMap(shape => {
      const row = arrivals.find(r => r.shape === shape);
      return row ? [{ shape, saves: Number(row.saves), profiles: Number(row.profiles) }] : [];
    }),
    doors: doors.map(row => ({ door: row.door ?? 'typed in WAKA, or not recorded', saves: Number(row.saves) })),
    firstTrue: { accountsStarted: firstTrue.length, reachedTrue: reached.length, medianDays: median(reached.map(d => Math.round(d * 10) / 10)) },
  };
}

/* ─── The report ────────────────────────────────────────────────────────── */

const pct = (value: number | null) => (value === null ? '—' : `${Math.round(value * 100)}%`);
const num = (value: number | null, digits = 2) => (value === null ? '—' : value.toFixed(digits));

/** The week as markdown: numbers for the founder, never a save's words. */
export function renderSeenReport(week: SeenWeek, extras: {
  judges?: ReturnType<typeof judgeKappas>; lineups?: ReturnType<typeof lineupResults>; twins?: TwinLabelVerdict; landing?: LandingReport;
} = {}): string {
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const lines = [`# Seen, ${day(week.from)} to ${day(week.to)}`, ''];
  lines.push('## Verdicts on what WAKA said', '', '| About | True | Partly | Not true | Net seen | People |', '|---|---|---|---|---|---|');
  for (const row of week.verdicts) {
    lines.push(`| ${row.targetType} | ${row.true} | ${row.partly} | ${row.notTrue} | ${pct(netSeenRate(row))} | ${row.profiles} |`);
  }
  if (!week.verdicts.length) lines.push('| none this week | | | | | |');
  /* THE SECOND ANSWER, BY WHAT IT WAS ABOUT (`feedback.novelty`): under a
     True or a Partly, "I knew this" or "I hadn't seen this". A principle is
     asked it everywhere; anything else only in a cohort (ruling 5). "Said
     neither" is every True or Partly that carries no second answer, asked
     or not. The week's reading and tonight's line keep their own columns
     and are not in this table. */
  lines.push('', '## I knew this / I hadn\'t seen this', '', '| About | I knew this | I hadn\'t seen this | Said neither |', '|---|---|---|---|');
  for (const row of week.verdicts) {
    lines.push(`| ${row.targetType} | ${row.knew} | ${row.new} | ${row.true + row.partly - row.knew - row.new} |`);
  }
  if (!week.verdicts.length) lines.push('| none this week | | | |');
  const q = week.question;
  lines.push('', '## The question after a save', '',
    `Reactions ${q.reactions}; asked ${q.asked}; answered ${q.answered} (${pct(q.asked ? q.answered / q.asked : null)} of asked).`,
    `Held back: ${Object.entries(q.withheld).map(([reason, n]) => `${reason} ${n}`).join(', ') || 'none'}.`,
    `Saves in the following ${HOLDOUT_FOLLOW_DAYS} days: after a held-out question ${num(q.followingSaves.heldOut)} (n=${q.followingSaves.heldOutReactions}), after an asked one ${num(q.followingSaves.asked)} (n=${q.followingSaves.askedReactions}). Only reactions whose week has ended count.`);
  lines.push('', '## Time to the first "true"', '',
    `Accounts started in the four weeks before and during this one: ${week.firstTrue.accountsStarted}; reached a "true": ${week.firstTrue.reachedTrue}; median days to it: ${num(week.firstTrue.medianDays, 1)}.`);
  lines.push('', '## Hidden twins, in shadow', '',
    `Pairs found: ${week.twins.pairs}, for ${week.twins.profiles} people. Nothing says them yet; label them seen, generic or wrong before any is.`);
  if (extras.twins) lines.push(...renderTwinLabels(extras.twins));
  lines.push('', '## The no\'s, beside a kept yes', '',
    `A no pairs when the same person kept a yes of the same kind within ${NO_PAIR_DAYS} days either side. A pair is what an "X over Y" principle stands on.`, '',
    '| Kind | No\'s | Paired | People |', '|---|---|---|---|');
  for (const row of week.nos) lines.push(`| ${row.kind} | ${row.nos} | ${row.paired} | ${row.profiles} |`);
  if (!week.nos.length) lines.push('| none this week | | | |');
  const total = week.arrivals.reduce((sum, row) => sum + row.saves, 0);
  const elsewhere = week.arrivals.filter(row => FROM_ELSEWHERE.has(row.shape)).reduce((sum, row) => sum + row.saves, 0);
  lines.push('', '## Where saves came from', '',
    `Read from what each save holds; no save records its door. From outside WAKA (an AI chat, a screenshot, a link, a file): ${elsewhere} of ${total} (${pct(total ? elsewhere / total : null)}).`, '',
    '| Arrived as | Saves | People |', '|---|---|---|');
  for (const row of week.arrivals) lines.push(`| ${row.shape} | ${row.saves} | ${row.profiles} |`);
  if (!week.arrivals.length) lines.push('| none this week | | |');
  if (week.doors.length) {
    lines.push('', 'The door each save recorded:', '', '| Door | Saves |', '|---|---|');
    for (const row of week.doors) lines.push(`| ${row.door} | ${row.saves} |`);
  }
  if (extras.landing) lines.push(...renderLandingReport(extras.landing));
  if (extras.judges) {
    lines.push('', '## Judges against the founder', '', '| Judge | Items | Kappa | Keep? |', '|---|---|---|---|');
    for (const j of extras.judges) lines.push(`| ${j.judge} | ${j.items} | ${num(j.kappa)} | ${j.kappa === null ? '—' : j.kappa >= JUDGE_KAPPA_FLOOR ? 'keep' : 'reprompt or retire'} |`);
  }
  if (extras.lineups) {
    lines.push('', '## Lineups (one real among four decoys; chance 20%)', '', '| Design | Hits | Trials | Hit rate | p (one-sided) |', '|---|---|---|---|---|');
    for (const l of extras.lineups) lines.push(`| ${l.design} | ${l.hits} | ${l.trials} | ${pct(l.trials ? l.hits / l.trials : null)} | ${num(l.p, 3)} |`);
  }
  lines.push('', 'Report positive and neutral moments apart before trusting a rise: flattering lines win acceptance whether or not they are true.');
  return `${lines.join('\n')}\n`;
}
