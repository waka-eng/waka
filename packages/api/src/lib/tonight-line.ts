/**
 * TONIGHT'S LINE (goal `the-week-comes-home`, plan F1): one line back to a
 * student, once an evening of the week, about what they kept that day.
 *
 * WHEN. A save asks for the evening it belongs to: nine at night where the
 * cohort is. The day runs from one evening to the next, so something kept at
 * eleven at night is read the next evening, not lost. No save, no job, no
 * line. One row an evening, said or not, so it never runs twice.
 *
 * WHAT IT READS. The student's own saves of that day, private or placed, and
 * nobody else's. It is shown only to them.
 *
 * WHAT IT MAY SAY. What the creature's line after a save may
 * (`judgeSaveReaction`: words copied from the save, no traits, no invented
 * counts or dates), and it may not say one save over again or name something
 * no save holds. A line that fails is asked for once more. Then silence,
 * which is a valid evening.
 *
 * AFTER DANGER OR SOMETHING HARD, NONE (2026-12-31). While home holds its thoughts back
 * (`still-days.ts`) no line is written, and nothing is kept of why: the evening leaves what a
 * day with no saves leaves, which is no row, so no count can tell the two apart.
 */
import { borrowsFeeling, onlyAlike, pointsAtText } from './borrowed-feeling.js';
import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, sql } from 'drizzle-orm';

import { inspirations, profiles, tonightLines, type TonightLineTrace } from '../db/index.js';
import type { getDb } from './db.js';
import { isSupportedLocale } from './locales.js';
import type { ModelProvider, TonightLineInput, TonightLineResult } from './model-provider.js';
import { judgeSaveReaction, saysWord } from './save-reaction-gates.js';
import { MAX_TONIGHT_LINE_SAVES } from '../queue/gemini.js';
import { saveGround, saveVoice } from './save-reaction-material.js';
import { hasSaveMaterial, renderSaveMaterial, type SaveMaterial } from './save-material.js';
import { BackgroundJobHeldError } from './background-job-hold.js';
import { beingRead, loadLiftableRead, noneTender, notTender } from './tender.js';
import { saveTalks } from './save-talks.js';
import { homeIsStill, newestIsHard } from './still-days.js';
import { allOrNone, heldBack } from './outcomes-report.js';
import { saidNo, saysItAgain } from './said-no.js';
import { eachOnce } from './shared-words.js';
import { citedSaves, type CitedSave } from './cited-saves.js';
import { inventedSpecifics, restatesOneSave, saveShares } from './wow-judge.js';

type Db = ReturnType<typeof getDb>;

/** Nine at night, where the cohort is. */
const EVENING = '21:00';
const TONIGHT_SAVE_CHARS = 600;
/** Later than this and the evening is over: nothing is written. */
const TONIGHT_STALE_MS = 12 * 3_600_000;
/** With all of the day still being read, it looks again this long after nine, twice, and then lets the evening go. */
const LOOKS_AGAIN_MS = [20 * 60_000, 45 * 60_000];
/** Changes when what the line may say changes; kept on every row. */
const TONIGHT_RULE = 'tonight-3';

/** The talk a save came from, by the student's own note and the clock. */
const OWN_ONLY = { placed: false };

export interface TonightDue { groupId: string; evening: string; due: Date }

/** The evenings a save kept at `savedAt` belongs to: one for each cohort they
    are a student of, only on evenings of its week. */
export async function tonightDue(db: Pick<Db, 'execute'>, profileId: string, savedAt: Date): Promise<TonightDue[]> {
  const rows = await db.execute(sql`
    WITH week AS (
      SELECT g.id, coalesce(g.timezone, 'Asia/Seoul') AS zone, min(m.starts_at) AS first, max(m.ends_at) AS last
      FROM group_members gm JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort'
      JOIN profiles p ON p.id = gm.profile_id AND p.type = 'human'
      JOIN group_moments m ON m.group_id = g.id AND m.removed_at IS NULL
      WHERE gm.profile_id = ${profileId} AND gm.role = 'member' GROUP BY g.id
    ), evenings AS (
      SELECT id, zone, first, last,
        (${savedAt.toISOString()}::timestamptz AT TIME ZONE zone + (interval '24 hours' - interval '${sql.raw(EVENING)}'))::date AS evening FROM week
    )
    SELECT id, evening::text AS evening, (evening + time '${sql.raw(EVENING)}') AT TIME ZONE zone AS due FROM evenings
    WHERE evening BETWEEN (first AT TIME ZONE zone)::date AND (last AT TIME ZONE zone)::date`) as unknown as Array<{ id: string; evening: string; due: string | Date }>;
  return rows.map((row) => ({ groupId: row.id, evening: row.evening, due: new Date(row.due) }));
}

/** The line as it may be said, with the saves it rests on, or why not. */
export function judgeTonightLine(result: TonightLineResult, saves: SaveMaterial[], preferredLocale: 'en-US' | 'ko-KR'):
  { line: string; inspirationIds: string[] } | { refused: string } {
  const byId = new Map(saves.map((save) => [save.id, save]));
  const cited = [...new Set(result.inspirationIds)];
  if (!cited.length || cited.some((id) => !byId.has(id))) return { refused: 'uncited_save' };
  const own = cited.map((id) => byId.get(id)!);
  const home = own.find((save) => saysWord(saveGround(save), result.anchor.trim()));
  if (!home) return { refused: 'anchor' };
  const others = cited.filter((id) => id !== home.id);
  const gated = judgeSaveReaction({ line: result.line, anchor: result.anchor, connectsTo: others }, {
    ground: own.map(saveGround).join('\n'), voice: own.map(saveVoice).filter(Boolean).join('\n'), preferredLocale,
    recent: others.map((id) => ({ id, savedOn: '' })), earlierCount: Math.max(1, saves.length),
  });
  if ('refused' in gated) return gated;
  const words = own.map((save) => ({ ref: save.id, words: saveGround(save) }));
  if (restatesOneSave(gated.line, words)) return { refused: 'restates_one_save' };
  if (inventedSpecifics(gated.line, words).length) return { refused: 'factual_invention' };
  if (borrowsFeeling(gated.line, own.map(saveGround))) return { refused: 'borrowed_feeling' };
  /* The same rule as a line over an earlier one (2026-12-30): alike is where a thought begins, not one. */
  if (onlyAlike(gated.line)) return { refused: 'only_alike' };
  if (pointsAtText(gated.line)) return { refused: 'points_at_text' };
  /* shown under the line: only a save the line really speaks of */
  const spoken = new Set(saveShares(gated.line, words).filter((row) => row.share > 0).map((row) => row.ref));
  return { line: gated.line, inspirationIds: [home.id, ...others.filter((id) => gated.connectsTo.includes(id) || spoken.has(id))] };
}

export type TonightOutcome = 'written' | 'silent' | 'skipped';

/** Reads one student's day. The model call: only the queue's drain runs it. */
export async function writeTonightLine(db: Db, provider: Pick<ModelProvider, 'name' | 'writeTonightLine'>, input: {
  profileId: string; groupId: string; evening: string; due: Date; now?: Date;
}): Promise<TonightOutcome> {
  const now = input.now ?? new Date();
  if (!provider.writeTonightLine || now.getTime() - input.due.getTime() > TONIGHT_STALE_MS) return 'skipped';
  const key = and(eq(tonightLines.groupId, input.groupId), eq(tonightLines.profileId, input.profileId), eq(tonightLines.evening, input.evening));
  if ((await db.select({ id: tonightLines.id }).from(tonightLines).where(key).limit(1)).length) return 'skipped';
  const rows = await db.select({ id: inspirations.id }).from(inspirations)
    .where(and(eq(inspirations.profileId, input.profileId), isNull(inspirations.memoryExcludedAt), notTender(),
      gte(inspirations.createdAt, new Date(input.due.getTime() - 24 * 3_600_000)), lt(inspirations.createdAt, input.due)))
    .orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(MAX_TONIGHT_LINE_SAVES);
  const materials = await loadLiftableRead(db, input.profileId, rows.map((row) => row.id));
  const saves = eachOnce(rows.flatMap((row) => { const save = materials.get(row.id); return save && hasSaveMaterial(save) ? [save] : []; }),
    (save) => save.attachments.length ? null : save.text);
  /* Before the wait: a held evening looks for nothing again. */
  if (await holdsBack(db, input.profileId, now)) return 'skipped';
  if (!saves.length) {
    /* Nothing was asked and nothing written down, so a wait costs nothing and nobody is told of it. */
    const again = LOOKS_AGAIN_MS.map((after) => input.due.getTime() + after).find((time) => time > now.getTime());
    if (again && (await db.select({ id: inspirations.id }).from(inspirations).where(and(inArray(inspirations.id, rows.map((row) => row.id)), beingRead())).limit(1)).length)
      throw new BackgroundJobHeldError(new Date(again), "All of the day is still being read");
    return 'skipped';
  }

  const [profile] = await db.select({ locale: profiles.preferredLocale }).from(profiles).where(eq(profiles.id, input.profileId)).limit(1);
  const preferredLocale = isSupportedLocale(profile?.locale) ? profile!.locale as TonightLineInput['preferredLocale'] : 'ko-KR';
  const talks = await saveTalks(db, input.profileId, input.groupId, saves, OWN_ONLY);
  const request: TonightLineInput = { preferredLocale, saves: saves.map((save) => ({ id: save.id, material: renderSaveMaterial(save, TONIGHT_SAVE_CHARS), talk: talks.get(save.id) ?? null })) };
  const trace: TonightLineTrace = { rule: TONIGHT_RULE, writer: provider.name, read: saves.map((save) => save.id), refused: [] };
  let said: { line: string; inspirationIds: string[] } | null = null;
  const no = await saidNo(db, input.profileId);
  for (let attempt = 0; attempt < 2 && !said; attempt += 1) {
    let result: TonightLineResult;
    /* A writer that does not answer is an evening without a line, never an error. */
    try { result = await provider.writeTonightLine({ ...request, ...(trace.refused.length ? { refused: trace.refused.at(-1) } : {}) }); }
    catch { trace.refused.push('no_answer'); break; }
    if (!result.line.trim()) break;
    const judged = judgeTonightLine(result, saves, preferredLocale);
    if ('refused' in judged) trace.refused.push(judged.refused);
    else if (saysItAgain(judged.line, no)) trace.refused.push('said_no');
    else said = judged;
  }
  /* Said while the writer ran: the same, and still no row. */
  if (await holdsBack(db, input.profileId, now)) return 'skipped';
  return db.transaction(async (tx) => {
    /* what it quotes must still be theirs to be quoted: a save deleted while
       the writer ran takes the line with it */
    if (said && !await stillKept(tx, input.profileId, said.inspirationIds)) { trace.refused.push('save_gone'); said = null; }
    const written = await tx.insert(tonightLines).values({ groupId: input.groupId, profileId: input.profileId, evening: input.evening,
      body: said?.line ?? null, inspirationIds: said?.inspirationIds ?? [], trace, locale: preferredLocale, writtenAt: now }).onConflictDoNothing().returning({ id: tonightLines.id });
    return !written.length ? 'skipped' : said ? 'written' : 'silent';
  });
}

/** No thought of WAKA's comes by itself just now: danger was said, or the newest they saved is hard. */
const holdsBack = async (db: Db, profileId: string, now: Date): Promise<boolean> => await homeIsStill(db, profileId, now) || newestIsHard(db, profileId, now);

/** Whether every one of these saves is still this person's, in memory, not left alone and not being read anew (`tender.ts`),
    held until the transaction ends so none can go in between. */
export async function stillKept(tx: Pick<Db, 'select'>, profileId: string, ids: string[]): Promise<boolean> {
  const held = await tx.select({ id: inspirations.id }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, ids), isNull(inspirations.memoryExcludedAt), notTender(), sql`NOT ${beingRead()}`)).for('share');
  return held.length === new Set(ids).size;
}

export interface TonightLineView {
  id: string;
  body: string;
  evening: string;
  /** The saves it rests on, the student's own, each with its talk. */
  saves: CitedSave[];
  verdict: 'true' | 'partly' | 'not_true' | null;
  novelty: 'knew' | 'new' | null;
}

/** The latest line said to them. A silent evening leaves the one before it. */
export async function readTonightLine(db: Pick<Db, 'select'>, profileId: string, groupId: string): Promise<TonightLineView | null> {
  const [row] = await db.select().from(tonightLines)
    .where(and(noneTender(profileId, sql`${tonightLines.inspirationIds}`), eq(tonightLines.groupId, groupId), eq(tonightLines.profileId, profileId), isNotNull(tonightLines.body)))
    .orderBy(desc(tonightLines.evening)).limit(1);
  if (!row) return null;
  return { id: row.id, body: row.body!, evening: row.evening, saves: await citedSaves(db, profileId, groupId, row.inspirationIds, OWN_ONLY),
    verdict: row.verdict as TonightLineView['verdict'], novelty: row.novelty as TonightLineView['novelty'] };
}

/** Their answer to their own line. Novelty only after True or Partly. */
export async function answerTonightLine(db: Pick<Db, 'update'>, input: {
  profileId: string; groupId: string; lineId: string; verdict: 'true' | 'partly' | 'not_true'; novelty?: 'knew' | 'new' | null;
}): Promise<boolean> {
  const updated = await db.update(tonightLines).set({ verdict: input.verdict, novelty: input.verdict === 'not_true' ? null : input.novelty ?? null, answeredAt: new Date() })
    .where(and(eq(tonightLines.id, input.lineId), eq(tonightLines.profileId, input.profileId), eq(tonightLines.groupId, input.groupId), isNotNull(tonightLines.body)))
    .returning({ id: tonightLines.id });
  return updated.length > 0;
}

/** The organizer's: how many evenings were read, said and answered. Nobody named, and nothing about fewer than five people (`outcomes-report.ts`). */
export async function readTonightTotals(db: Pick<Db, 'execute'>, groupId: string) {
  /* Beside each count of evenings, the people behind it: thirteen evenings can be two people. */
  const [n] = await db.execute(sql`
    SELECT (SELECT count(*) FROM group_members gm WHERE gm.group_id = ${groupId} AND gm.role = 'member')::int AS students,
      count(*)::int AS "eveningsRead", count(body)::int AS "eveningsSaid",
      count(*) FILTER (WHERE verdict = 'true')::int AS "eveningsTrue",
      count(*) FILTER (WHERE verdict = 'partly')::int AS "eveningsPartly",
      count(*) FILTER (WHERE verdict = 'not_true')::int AS "eveningsNotTrue",
      count(DISTINCT profile_id)::int AS people,
      count(DISTINCT profile_id) FILTER (WHERE body IS NOT NULL)::int AS said,
      count(DISTINCT profile_id) FILTER (WHERE body IS NULL)::int AS silent,
      count(DISTINCT profile_id) FILTER (WHERE verdict = 'true')::int AS "true",
      count(DISTINCT profile_id) FILTER (WHERE verdict = 'partly')::int AS partly,
      count(DISTINCT profile_id) FILTER (WHERE verdict = 'not_true')::int AS "notTrue",
      count(DISTINCT profile_id) FILTER (WHERE body IS NOT NULL AND verdict IS NULL)::int AS unanswered
    FROM tonight_lines WHERE group_id = ${groupId}`) as unknown as Array<Record<'students' | 'eveningsRead' | 'eveningsSaid' | 'eveningsTrue' | 'eveningsPartly' | 'eveningsNotTrue'
      | 'people' | 'said' | 'silent' | 'true' | 'partly' | 'notTrue' | 'unanswered', number>>;
  const read = heldBack(n!.people, n!.students) === null ? 1 : 0; // held, and so is all that is part of it
  return {
    ...allOrNone({ eveningsRead: n!.eveningsRead }, read),
    ...allOrNone({ eveningsSaid: n!.eveningsSaid }, read, n!.said, n!.silent),
    ...allOrNone({ eveningsTrue: n!.eveningsTrue, eveningsPartly: n!.eveningsPartly, eveningsNotTrue: n!.eveningsNotTrue }, read, n!.silent, n!.true, n!.partly, n!.notTrue, n!.unanswered),
  };
}
