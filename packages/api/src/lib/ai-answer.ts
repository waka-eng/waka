/**
 * NOTHING OF THEIRS GOES TO AN AI COMPANY UNLESS THEY SAID IT MAY (2026-12-31).
 *
 * ONE ROAD, ONE GATE. Every request to an AI company leaves by `fetchModelWithTimeout`
 * (`gemini-http.ts`), and that asks {@link refuseWithoutTheirYes} first. The answer is read
 * at that moment, not when the work was asked for: a no given while a job waits, or between
 * two requests of one job, stops the next one. `one-road-to-ai.test.ts` fails when something
 * reaches an AI company, or the outside at all, by another road.
 *
 * WHOSE WORDS. The gate can only ask when it knows who. The queue runs each job, and
 * `requireAuth` each request, inside {@link withWordsOf}. Work that reads several people's
 * words names the others too ({@link alsoWordsOf}); all of them must have said yes. With
 * the switch on, work that names nobody is refused.
 *
 * A NO COSTS NOBODY THEIR SAVE. The work waits in the queue unclaimed (`waitsForTheirYes`,
 * inside `embeddingPolicyWaitBlocked`, which every reader of the queue asks), and a yes lets it go
 * a few at a time (`answerAboutAi`).
 *
 * THE SWITCH, `WAKA_ASK_AI`. Unset or anything else: off, and nothing here reads the
 * database or changes a query. `1`: for whoever has been in an app that asks
 * (`accounts.ai_asked_since`); from then on no answer counts as a no, everywhere they use
 * WAKA. `all`: for everybody.
 */
import { AsyncLocalStorage } from 'node:async_hooks';

import { eq, sql, type SQL } from 'drizzle-orm';

import { accounts, profiles } from '../db/index.js';
import { getDb } from './db.js';

type Db = ReturnType<typeof getDb>;
export type AiAnswer = 'yes' | 'no';
export const AI_NOT_AGREED = 'ai_not_agreed';

export function aiSwitch(): 'off' | 'app' | 'all' {
  return process.env.WAKA_ASK_AI === '1' ? 'app' : process.env.WAKA_ASK_AI === 'all' ? 'all' : 'off';
}

/** A request that was not sent, because somebody whose words are in it has not said it may be. */
export class AiNotAgreed extends Error {
  readonly code = AI_NOT_AGREED;
  constructor() { super('Not sent: whose words these are has not said they may go to AI'); this.name = 'AiNotAgreed'; }
}

type Whose = { accountId: string } | { profileIds: readonly string[] };
interface Words { whose: Whose[]; refused: { yes: boolean } }
const words = new AsyncLocalStorage<Words>();

/** Runs work over this person's words. It takes the place of whoever was named before: a drain started inside a request is not that person's. */
export function withWordsOf<T>(whose: Whose, work: () => T): T {
  return aiSwitch() === 'off' ? work() : words.run({ whose: [whose], refused: { yes: false } }, work);
}
/** Runs a piece of it that also reads these people's words. */
export function alsoWordsOf<T>(profileIds: readonly string[], work: () => T): T {
  if (aiSwitch() === 'off') return work();
  const open = words.getStore();
  return words.run({ whose: [...open?.whose ?? [], { profileIds }], refused: open?.refused ?? { yes: false } }, work);
}
/** True once something this work wanted to send was not sent for want of a yes. */
export function refusedForWantOfAYes(): boolean { return words.getStore()?.refused.yes === true; }

/** Whether this account's row allows it. Never null: a missing row allows nothing. */
function allows(row: SQL): SQL<boolean> {
  return aiSwitch() === 'all' ? sql<boolean>`(${row}.ai_answer IS NOT DISTINCT FROM 'yes')`
    : sql<boolean>`(${row}.ai_answer IS NOT DISTINCT FROM 'yes' OR (${row}.ai_answer IS NULL AND ${row}.ai_asked_since IS NULL))`;
}

async function allMayGo(db: Pick<Db, 'execute'>, whose: readonly Whose[]): Promise<boolean> {
  for (const who of whose) {
    if ('accountId' in who) {
      const [row] = await db.execute<{ ok: boolean }>(sql`SELECT ${allows(sql`a`)} AS ok FROM accounts a WHERE a.id = ${who.accountId}::uuid`);
      if (row?.ok !== true) return false;
    } else {
      const ids = [...new Set(who.profileIds)];
      const [row] = ids.length ? await db.execute<{ ok: number }>(sql`SELECT count(*) FILTER (WHERE ${allows(sql`a`)})::int AS ok
        FROM profiles p JOIN accounts a ON a.id = p.account_id WHERE p.id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})`) : [];
      if (Number(row?.ok ?? 0) !== ids.length || !ids.length) return false;
    }
  }
  return whose.length > 0;
}

/**
 * Before a request leaves for an AI company. Null, not a promise, while the switch is off:
 * the caller then sends in the same tick it always did. An answer that cannot be read is not a yes.
 */
export function refuseWithoutTheirYes(): Promise<void> | null {
  if (aiSwitch() === 'off') return null;
  const open = words.getStore();
  return allMayGo(getDb(), open?.whose ?? []).catch(() => false).then((may) => {
    if (may) return;
    if (!open) console.error('[ai-answer] a request to AI named nobody and was not sent');
    else open.refused.yes = true;
    throw new AiNotAgreed();
  });
}

/** Whether this person's words may go now. True while the switch is off. */
export async function mayGoToAi(db: Pick<Db, 'execute'>, profileId: string): Promise<boolean> {
  return aiSwitch() === 'off' || allMayGo(db, [{ profileIds: [profileId] }]);
}
/** Those of them whose words may go: for work that can be done with fewer people. */
export async function whoseMayGo(db: Pick<Db, 'execute'>, profileIds: readonly string[]): Promise<string[]> {
  if (aiSwitch() === 'off' || !profileIds.length) return [...profileIds];
  const rows = await db.execute<{ id: string }>(sql`SELECT p.id FROM profiles p JOIN accounts a ON a.id = p.account_id
    WHERE p.id IN (${sql.join([...new Set(profileIds)].map((id) => sql`${id}::uuid`), sql`, `)}) AND ${allows(sql`a`)}`);
  const may = new Set(rows.map((row) => row.id));
  return profileIds.filter((id) => may.has(id));
}

/**
 * Whether a job stands waiting for its person's yes; null while the switch is off, so the
 * queue's questions stay as they were. What asks no AI goes on: the title of a saved link, a
 * deletion being carried through, and a kind that only settles itself.
 */
export function waitsForTheirYes(alias: string): SQL<boolean> | null {
  if (aiSwitch() === 'off') return null;
  const job = sql.identifier(alias);
  return sql<boolean>`(EXISTS (SELECT 1 FROM profiles whose JOIN accounts asked ON asked.id = whose.account_id
      WHERE whose.id = ${job}.profile_id AND NOT ${allows(sql`asked`)})
    AND NOT (${job}.type::text = 'draw_save'
      OR (${job}.type::text = 'refresh_principles' AND ${job}.payload->>'reconcile' IS NOT DISTINCT FROM 'true')
      OR (${job}.type::text = 'enrich_attachment' AND EXISTS (SELECT 1 FROM attachments link
        WHERE link.id::text = ${job}.payload->>'attachmentId' AND link.type::text = 'link'))))`;
}

export interface AiStanding { /** Whether they are to be asked, wherever they are. */ asks: boolean; answer: AiAnswer | null; at: string | null; /** Our clock as this was read: a device tells by it when an answer it still holds was given. */ now?: string }

/** What is known of this person's answer; null while the switch is off, and nothing is read then. `here`: they are in an app that asks. */
export async function readAiStanding(db: Pick<Db, 'select' | 'update'>, accountId: string, here = false): Promise<AiStanding | null> {
  if (aiSwitch() === 'off') return null;
  const [row] = await db.select({ answer: accounts.aiAnswer, at: accounts.aiAnsweredAt, since: accounts.aiAskedSince }).from(accounts).where(eq(accounts.id, accountId)).limit(1);
  if (!row) return null;
  /* Before anything they do in it can be read by AI, so before the app is told who they are. */
  if (here && !row.since) await db.update(accounts).set({ aiAskedSince: new Date() }).where(eq(accounts.id, accountId));
  return { asks: here || row.since !== null || row.answer !== null || aiSwitch() === 'all', answer: row.answer as AiAnswer | null, at: row.at?.toISOString() ?? null, now: new Date().toISOString() };
}

/** How many of what waited are let go at once after a yes, and how long until the next. */
const LET_GO = { jobs: 3, everySeconds: 60 } as const;

/**
 * Their answer. The same again keeps its time. After a yes, what waited goes a few at a time,
 * oldest first, inside the limits everybody has (`model-budget.ts`). Not given a new time: a chat's answer,
 * which they are waiting for, and the line after a save, which says nothing when it is late.
 */
export async function answerAboutAi(db: Db, accountId: string, answer: AiAnswer): Promise<{ standing: AiStanding; letGo: boolean }> {
  return db.transaction(async (tx) => {
    const [before] = await tx.select({ answer: accounts.aiAnswer, at: accounts.aiAnsweredAt }).from(accounts).where(eq(accounts.id, accountId)).for('update');
    const same = before?.answer === answer, at = same && before?.at ? before.at : new Date();
    if (!same) await tx.update(accounts).set({ aiAnswer: answer, aiAnsweredAt: at }).where(eq(accounts.id, accountId));
    const letGo = !same && answer === 'yes';
    if (letGo) await tx.execute(sql`UPDATE background_jobs job SET run_after = now() + (turn.place / ${LET_GO.jobs}::int) * ${LET_GO.everySeconds}::int * interval '1 second'
      FROM (SELECT waiting.id, row_number() OVER (ORDER BY waiting.created_at, waiting.id) - 1 AS place FROM background_jobs waiting
        JOIN ${profiles} whose ON whose.id = waiting.profile_id
        WHERE whose.account_id = ${accountId}::uuid AND waiting.status = 'pending' AND waiting.run_after <= now()
          AND waiting.type::text NOT IN ('generate_conversation_reply', 'react_to_save')) turn
      WHERE job.id = turn.id AND job.status = 'pending'`);
    return { standing: { asks: true, answer, at: at.toISOString() }, letGo };
  });
}
