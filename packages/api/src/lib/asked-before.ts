/**
 * ═══ ASKED IN JUNE (2026-12-29) ═══════════════════════════════════════════
 *
 * WAKA asked something months ago. Something they saved since, for its own
 * sake, answers it. Home says so once, on a dot behind the first, with the
 * month it was asked over one sentence, and the page behind it shows the
 * question, the inspiration and nothing else to believe.
 *
 * TRUE, OR NOTHING. A question counts only if it was really on their screen
 * (a mark home makes, the same mark `home_line_choices` keeps, or a yes they
 * said to it), was not refused, taken away or already talked about, still has
 * what it was written from, and is not about anything tender. An inspiration
 * counts only if it was saved after, and holds words the person can see.
 *
 * WHAT IT COSTS. Which pair to look at is arithmetic on vectors already
 * stored. Only a pair that is really close is read, by one call that checks
 * and writes at once, once a day at most, on the queue every other call waits
 * in and under the same ceilings. A pair is never read twice.
 *
 * OFF UNLESS `WAKA_ASKED_BEFORE=1`. Off, nothing is marked, asked or served.
 *
 * ONLY THIS PERSON'S. Every read below names their profile. The route serves
 * it to their own session alone; no other reader of a reading knows of it.
 */
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';

import { answerLineKey, loadPersonAnswers, paraphrasesRefusedLine } from './person-answers.js';
import { askedBeforeAvailable } from './asked-before-flag.js';
import { answeringText, judgeAskedAnswer, reallyAsks, saysEnough, tooTender } from './asked-before-gates.js';
import { askedBefore, attachments, conversations, inspirations, profiles, reflections, topOfMindEntries, topOfMinds } from '../db/index.js';
import { openingSubjectHash } from './chat-openings.js';
import type { getDb } from './db.js';
import { readEmbeddingIndexPolicy } from './embedding-index-coordination.js';
import { embeddingRetrievalMinimum } from './embedding-policy.js';
import { readableEmbeddingSpace } from './embedding-provider.js';
import { loadCollisionVectors } from './lead-collision.js';
import { leavesForeignWord, pointsAtNothing } from './line-bar.js';
import { isSupportedLocale } from './locales.js';
import type { ModelProvider } from './model-provider.js';
import { personalEntrySupportCurrent } from './personal-output.js';
import { besideAddress } from './quoted-save.js';
import { lineIsKorean } from './save-reaction-gates.js';
import { firstPhotos } from './save-close.js';
import { loadSaveMaterials } from './save-material.js';
import { BackgroundJobHeldError } from './background-job-hold.js';
import { beingRead, notForNow, noneTender, notTender } from './tender.js';
import { saysTender } from './tender-words.js';
import { RELATED_INSPIRATION_MIN_COSINE } from './signal-derivation-thresholds.js';
import { isRefused, saidNo, saysItAgain } from './said-no.js';
import { loadSignalVectors } from './signal-vectors.js';
import { cosineSimilarity } from '../scoring/vector.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Reader = Pick<Db, 'select' | 'execute'>;

/** Off unless it is turned on: the privacy policy must first say WAKA keeps which questions a person was shown. */
export { askedBeforeAvailable };

/** Days since it was on their screen before a question may come back: always another month. */
export const ASKED_MIN_DAYS = 31;
/** And after which it may not: a month's name then means last year's too. */
export const ASKED_MAX_DAYS = 330;
/** How far above "related" the nearest thing a question stands on must be to a new inspiration before anything is read. A first choice, not measured on real people. */
export const ASKED_CLOSER_THAN_RELATED = 0.05;
/** Calls one person may cause in a day. */
export const ASKED_CALLS_PER_DAY = 1;
/** Questions looked at for one new inspiration, newest first. */
export const ASKED_QUESTIONS_READ = 120;
/** How much of the inspiration the one call reads. */
export const ASKED_SAVED_CHARS = 1_200;
/** Inspirations one question is ever checked against. */
export const ASKED_TRIES = 24;
/** How long it stands on home once it has been seen. After that it is never said again. */
export const ASKED_STANDS_HOURS = 20;

const DAY = 86_400_000;

/**
 * The question was in front of them. By its words, because a line gets a new
 * entry with every version of the reading: the first time is the one kept.
 * False when there is nothing to mark: not theirs, not a question, or marked.
 */
export async function markQuestionShown(db: Pick<Db, 'select' | 'insert'>, profileId: string, entryId: string): Promise<boolean> {
  const [line] = await db.select({ id: topOfMindEntries.id, topOfMindId: topOfMindEntries.topOfMindId, body: topOfMindEntries.body, revision: topOfMindEntries.bodyRevision })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMindEntries.id, entryId))).limit(1);
  if (!line || !reallyAsks(line.body)) return false;
  const [marked] = await db.select({ id: askedBefore.entryId }).from(askedBefore).innerJoin(topOfMindEntries, eq(topOfMindEntries.id, askedBefore.entryId))
    .where(and(eq(askedBefore.profileId, profileId), eq(topOfMindEntries.body, line.body))).limit(1);
  if (marked) return false;
  return (await db.insert(askedBefore).values({ profileId, entryId: line.id, topOfMindId: line.topOfMindId, bodyRevision: line.revision }).onConflictDoNothing().returning({ id: askedBefore.entryId })).length > 0;
}

/** Nothing they did to these words was a no: never taken away, never answered with anything but a plain yes, never edited by them. */
const neverRefused = (profileId: string) => sql`NOT EXISTS (SELECT 1 FROM top_of_mind_entries same JOIN top_of_minds held ON held.id = same.top_of_mind_id
    WHERE held.profile_id = ${profileId}::uuid AND same.body = "top_of_mind_entries"."body" AND (same.dismissed_at IS NOT NULL
      OR EXISTS (SELECT 1 FROM feedback answer WHERE answer.profile_id = ${profileId}::uuid AND answer.target_type = 'top_of_mind_entry' AND answer.target_id = same.id
        AND (answer.value <> 'true' OR coalesce(btrim(answer.correction_text), '') <> ''))))`;
/** Everything the question was written from is still theirs, in memory, and nothing WAKA leaves alone. */
const groundStands = (profileId: string) => sql`NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof("top_of_mind_entries"."ground_save_ids") = 'array'
    THEN "top_of_mind_entries"."ground_save_ids" ELSE '[]'::jsonb END) AS ground(save_id)
  WHERE NOT EXISTS (SELECT 1 FROM inspirations own WHERE own.profile_id = ${profileId}::uuid AND own.id::text = ground.save_id AND own.memory_excluded_at IS NULL AND ${notTender('own')}))`;

export interface AskedQuestion { entryId: string; topOfMindId: string; bodyRevision: bigint; body: string; shownAt: Date; signals: Array<{ id: string; statement: string }>; groundSaveIds: string[]; tried: string[] }

/**
 * The questions of their earlier readings that may still come back, newest
 * first. `only`: one of them, asked again before anything is written or said.
 */
export async function oldQuestions(db: Reader, profileId: string, now = new Date(), only?: string): Promise<AskedQuestion[]> {
  const seen = sql<string | null>`least(
    (SELECT min(mark.shown_at) FROM asked_before mark JOIN top_of_mind_entries said ON said.id = mark.entry_id WHERE mark.profile_id = ${profileId}::uuid AND said.body = "top_of_mind_entries"."body"),
    (SELECT min(coalesce(choice.seen_at, choice.opened_at)) FROM home_line_choices choice JOIN top_of_mind_entries said ON said.id = choice.entry_id WHERE choice.profile_id = ${profileId}::uuid AND said.body = "top_of_mind_entries"."body"),
    (SELECT min(yes.created_at) FROM feedback yes JOIN top_of_mind_entries said ON said.id = yes.target_id JOIN top_of_minds held ON held.id = said.top_of_mind_id
      WHERE yes.profile_id = ${profileId}::uuid AND held.profile_id = ${profileId}::uuid AND yes.target_type = 'top_of_mind_entry' AND yes.value = 'true' AND said.body = "top_of_mind_entries"."body"))`;
  const rows = await db.select({ id: topOfMindEntries.id, topOfMindId: topOfMindEntries.topOfMindId, bodyRevision: topOfMindEntries.bodyRevision, body: topOfMindEntries.body, groundSaveIds: topOfMindEntries.groundSaveIds,
    lockedAt: topOfMindEntries.lockedAt, pinnedAt: topOfMindEntries.pinnedAt, dismissedAt: topOfMindEntries.dismissedAt, shownAt: seen,
    signals: sql<Array<{ id: string; statement: string }>>`coalesce((SELECT jsonb_agg(jsonb_build_object('id', own.id, 'statement', own.statement)) FROM top_of_mind_entry_signals cited
      JOIN signals own ON own.id = cited.signal_id AND own.profile_id = ${profileId}::uuid WHERE cited.entry_id = "top_of_mind_entries"."id"), '[]'::jsonb)`,
    tried: sql<string[]>`ARRAY(SELECT DISTINCT unnest(mark.tried)::text FROM asked_before mark JOIN top_of_mind_entries said ON said.id = mark.entry_id WHERE mark.profile_id = ${profileId}::uuid AND said.body = "top_of_mind_entries"."body")` })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), only ? eq(topOfMindEntries.id, only) : undefined,
      sql`${topOfMindEntries.body} ~ '[?？]["”’'')」』[:space:]]*$'`, sql`${topOfMindEntries.lockedAt} IS NULL`, neverRefused(profileId), groundStands(profileId), personalEntrySupportCurrent(profileId),
      sql`${seen} BETWEEN ${new Date(now.getTime() - ASKED_MAX_DAYS * DAY).toISOString()}::timestamptz AND ${new Date(now.getTime() - ASKED_MIN_DAYS * DAY).toISOString()}::timestamptz`,
      /* Not a question that is on home now. */
      sql`NOT EXISTS (SELECT 1 FROM top_of_mind_entries live JOIN top_of_minds held ON held.id = live.top_of_mind_id WHERE held.profile_id = ${profileId}::uuid AND held.status = 'live' AND live.body = "top_of_mind_entries"."body")`))
    .orderBy(desc(topOfMinds.version), desc(topOfMinds.createdAt)).limit(ASKED_QUESTIONS_READ * 4);
  const once = new Map<string, (typeof rows)[number]>();
  for (const row of rows) if (!once.has(answerLineKey(row.body)) && reallyAsks(row.body) && !tooTender(row.body) && !saysTender(row.body)) once.set(answerLineKey(row.body), row);
  const kept = [...once.values()].slice(0, ASKED_QUESTIONS_READ);
  if (!kept.length) return [];
  const hashes = new Map(kept.map(row => [openingSubjectHash('top_of_mind_entry', row.id, row.body), row.id]));
  /* The tests of `hidden-lines.ts` that are about the words. Its date is not asked: what was on screen was on screen. */
  const [takenBack, answers, talked] = [await saidNo(db, profileId), await loadPersonAnswers(db, profileId, now, new Date(0)),
    /* They said something to it in a chat, deleted since or not: it was answered there. */
    await db.select({ hash: conversations.subjectHash }).from(conversations).where(and(eq(conversations.profileId, profileId), inArray(conversations.subjectHash, [...hashes.keys()]),
      sql`(${conversations.deletedAt} IS NOT NULL OR EXISTS (SELECT 1 FROM conversation_messages m WHERE m.profile_id = ${profileId}::uuid AND m.conversation_id = ${conversations.id} AND m.role = 'user'))`))];
  const answered = new Set(talked.map(row => hashes.get(row.hash ?? '')));
  return kept.filter(row => !leavesForeignWord(row.body) && !pointsAtNothing(row.body) && !isRefused(row.body, takenBack) && !answered.has(row.id) && !paraphrasesRefusedLine(row.body, answers.refused)).map(row => ({ entryId: row.id, topOfMindId: row.topOfMindId, bodyRevision: row.bodyRevision,
    body: row.body, shownAt: new Date(row.shownAt!), signals: row.signals, tried: row.tried,
    groundSaveIds: Array.isArray(row.groundSaveIds) ? row.groundSaveIds.filter((id): id is string => typeof id === 'string') : [] }));
}

/** An inspiration that may answer: theirs, in memory, saved by hand, read to the end, with words of its own the person can see. */
async function mayAnswer(db: Reader, profileId: string, inspirationId: string): Promise<{ text: string; savedAt: Date } | null> {
  const [own] = await db.select({ at: inspirations.createdAt }).from(inspirations).where(and(eq(inspirations.profileId, profileId), eq(inspirations.id, inspirationId), eq(inspirations.source, 'app'), isNull(inspirations.memoryExcludedAt), notTender(),
    sql`NOT EXISTS (SELECT 1 FROM ${attachments} WHERE ${attachments.profileId} = ${profileId}::uuid AND ${attachments.inspirationId} = ${inspirationId}::uuid AND ${attachments.enrichmentStatus} = 'pending')`)).limit(1);
  const save = own && (await loadSaveMaterials(db, profileId, [inspirationId])).get(inspirationId);
  const text = save ? answeringText(save) : '';
  return own && text && saysEnough(text) && !tooTender(text) && !saysTender(text) ? { text, savedAt: own.at } : null;
}

/** Calls begun for this person in the last day, from the job ledger, and whether one said something they have not seen yet. */
async function restedToday(db: Reader, profileId: string, allowed: number): Promise<boolean> {
  const [row] = await db.execute<{ begun: number; waiting: boolean }>(sql`SELECT (SELECT count(*)::int FROM background_job_runs run JOIN background_jobs job ON job.id = run.job_id
      WHERE job.profile_id = ${profileId}::uuid AND job.type = 'answer_asked'::background_job_type AND run.started_at > now() - interval '1 day') AS begun,
    EXISTS (SELECT 1 FROM asked_before told WHERE told.profile_id = ${profileId}::uuid AND told.sentence IS NOT NULL AND told.said_at IS NULL) AS waiting`);
  return Boolean(row) && row!.begun <= allowed && !row!.waiting;
}

/**
 * The one question a new inspiration is really close to, or null. Arithmetic
 * on stored vectors. A question's own words have none, so it is measured by
 * what it was written from: the signals it cites and its own inspirations.
 */
export async function nearestQuestion(db: Db, profileId: string, inspirationId: string, now = new Date()): Promise<AskedQuestion | null> {
  const policy = await readEmbeddingIndexPolicy(db, profileId), space = readableEmbeddingSpace(policy);
  if (!space) return null;
  const save = await mayAnswer(db, profileId, inspirationId);
  if (!save) return null;
  const questions = (await oldQuestions(db, profileId, now)).filter(row => save.savedAt > row.shownAt && row.tried.length < ASKED_TRIES && !row.tried.includes(inspirationId) && !row.groundSaveIds.includes(inspirationId));
  const fresh = await notYetTold(db, profileId, questions);
  if (!fresh.length) return null;
  const signalRows = [...new Map(fresh.flatMap(row => row.signals).map(row => [row.id, row])).values()];
  const [saves, signals] = [await loadCollisionVectors(db, profileId, policy, [...new Set([inspirationId, ...fresh.flatMap(row => row.groundSaveIds)])]), await loadSignalVectors(db, profileId, signalRows, space)];
  const own = saves.get(inspirationId);
  if (!own) return null;
  const least = embeddingRetrievalMinimum(policy, 'related', RELATED_INSPIRATION_MIN_COSINE) + ASKED_CLOSER_THAN_RELATED;
  const near = fresh.map(row => ({ row, close: Math.max(-1, ...[...row.signals.map(each => signals.get(each.id)), ...row.groundSaveIds.map(id => saves.get(id))].flatMap(vector => vector ? [cosineSimilarity(own, vector) ?? -1] : [])) }))
    .filter(each => each.close >= least).sort((a, b) => b.close - a.close)[0];
  return near?.row ?? null;
}
/** Those whose answer was never written, or was written, never seen, and has since lost its inspiration. */
async function notYetTold(db: Reader, profileId: string, questions: AskedQuestion[]): Promise<AskedQuestion[]> {
  if (!questions.length) return [];
  const told = new Set((await db.select({ body: topOfMindEntries.body }).from(askedBefore).innerJoin(topOfMindEntries, eq(topOfMindEntries.id, askedBefore.entryId))
    .where(and(eq(askedBefore.profileId, profileId), sql`(${askedBefore.saidAt} IS NOT NULL OR ${askedBefore.sentence} IS NOT NULL)`))).map(row => answerLineKey(row.body)));
  return questions.filter(row => !told.has(answerLineKey(row.body)));
}

/** Called when a new inspiration has its vector. Asks for the one call when a pair is really close, else does nothing. No call here. */
export async function lookForAskedAnswer(db: Db, profileId: string, inspirationId: string, enqueue: (entryId: string) => Promise<unknown>): Promise<boolean> {
  if (!askedBeforeAvailable()) return false;
  const [person] = await db.select({ id: profiles.id }).from(profiles).where(and(eq(profiles.id, profileId), eq(profiles.type, 'human'))).limit(1);
  if (!person || !await restedToday(db, profileId, ASKED_CALLS_PER_DAY - 1)) return false;
  const question = await nearestQuestion(db, profileId, inspirationId);
  if (!question) return false;
  await enqueue(question.entryId);
  return true;
}

export type AskedOutcome = 'answered' | 'no' | 'refused' | 'skipped' | 'failed';

/** Locks these inspirations, and what is read off them, until the answer is stored. False: one is gone or left memory. */
async function holdStill(tx: Tx, profileId: string, ids: readonly string[]): Promise<boolean> {
  if (!ids.length) return true;
  const held = await tx.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, [...ids]), isNull(inspirations.memoryExcludedAt), notTender(), sql`NOT ${beingRead()}`)).for('share');
  if (held.length !== ids.length) return false;
  await tx.select({ id: attachments.id }).from(attachments).where(and(eq(attachments.profileId, profileId), inArray(attachments.inspirationId, [...ids]))).for('share');
  await tx.select({ id: reflections.id }).from(reflections).where(and(eq(reflections.profileId, profileId), inArray(reflections.inspirationId, [...ids]))).for('share');
  return true;
}

/** The one call, and what code makes of it. Asked once: a refusal, a fault or a no is the end of this pair. */
export async function writeAskedAnswer(db: Db, provider: Pick<ModelProvider, 'answerAsked'>, input: { profileId: string; inspirationId: string; entryId: string; beforeCommit?: (tx: Tx) => Promise<void> }): Promise<AskedOutcome> {
  const { profileId, inspirationId, entryId } = input;
  /* This run is already in the ledger, so the day's own one is allowed for. */
  if (!provider.answerAsked || !askedBeforeAvailable() || !await restedToday(db, profileId, ASKED_CALLS_PER_DAY)) return 'skipped';
  const read = async (from: Reader) => {
    const [question] = await notYetTold(from, profileId, await oldQuestions(from, profileId, new Date(), entryId)), save = question && await mayAnswer(from, profileId, inspirationId);
    return question && save && save.savedAt > question.shownAt && !question.tried.includes(inspirationId) && !question.groundSaveIds.includes(inspirationId) ? { question, text: save.text } : null;
  };
  const [[profile], before] = [await db.select({ locale: profiles.preferredLocale }).from(profiles).where(eq(profiles.id, profileId)).limit(1), await read(db)];
  if (!before) return 'skipped';
  /* Nobody waits for this one, so it waits for whoever still reads the inspiration. After a reading that failed there may be
     nobody (one refused for good is not asked for again): it ends, and the next reading that lands looks once more. */
  const reads = async () => (await db.execute(sql`SELECT 1 FROM background_jobs WHERE profile_id = ${profileId}::uuid AND payload->>'inspirationId' = ${inspirationId}
    AND status IN ('pending'::background_job_status, 'running'::background_job_status)
    AND type IN ('react_to_save'::background_job_type, 'derive_signals'::background_job_type, 'enrich_attachment'::background_job_type) LIMIT 1`)).length > 0;
  if ((await notForNow(db, profileId, [inspirationId])).size) if (!await reads()) return 'skipped'; else throw new BackgroundJobHeldError(new Date(Date.now() + 5 * 60_000), 'The inspiration is being read');
  const locale = isSupportedLocale(profile?.locale) ? profile.locale : 'en-US', saved = before.text.slice(0, ASKED_SAVED_CHARS);
  /* Written down before the money is spent: whatever comes of it, this pair is not paid for again. */
  const mark = { profileId, entryId, topOfMindId: before.question.topOfMindId, bodyRevision: before.question.bodyRevision, shownAt: before.question.shownAt };
  await db.insert(askedBefore).values({ ...mark, tried: [inspirationId] }).onConflictDoUpdate({ target: [askedBefore.profileId, askedBefore.entryId], set: { tried: sql`array_append(${askedBefore.tried}, ${inspirationId}::uuid)` } });
  let judged: ReturnType<typeof judgeAskedAnswer>;
  try {
    const { answer } = await provider.answerAsked({ preferredLocale: locale, question: before.question.body, saved });
    if (!answer) return 'no';
    judged = judgeAskedAnswer(answer, { question: before.question.body, text: saved, locale });
  } catch (error) {
    console.warn('[asked-before] nothing said', { reason: error instanceof Error ? error.name : 'unknown' });
    return 'failed';
  }
  /* The reason only, never the words. */
  if ('refused' in judged) { console.info('[asked-before] refused; nothing said', { reason: judged.refused }); return 'refused'; }
  const told = judged;
  if (saysItAgain(told.sentence, await saidNo(db, profileId))) return 'refused';
  return db.transaction(async tx => {
    /* Both still say what was read, under locks an edit waits for. */
    if (!await holdStill(tx, profileId, [inspirationId])) return 'skipped';
    const material = (await loadSaveMaterials(tx, profileId, [inspirationId])).get(inspirationId), [question] = await oldQuestions(tx, profileId, new Date(), entryId);
    if (!material || answeringText(material) !== before.text || question?.body !== before.question.body) return 'skipped';
    const written = await tx.update(askedBefore).set({ inspirationId, span: told.span, sentence: told.sentence, nextQuestion: told.next, answeredAt: sql`now()` })
      .where(and(eq(askedBefore.profileId, profileId), eq(askedBefore.entryId, entryId), isNull(askedBefore.sentence), isNull(askedBefore.saidAt))).returning({ id: askedBefore.entryId });
    await input.beforeCommit?.(tx); // last: an edit that holds one of these waits for what this holds (`holdSaves`)
    return written.length ? 'answered' : 'skipped';
  });
}

/** Longer than this, its page shows the words that answer and not the whole inspiration. */
const SHOWN_WHOLE = 160;
export interface ServedAsked { id: string; askedAt: string; question: string; sentence: string;
  /** The inspiration that answers, in words that hold the span (all of its own, when they are short), or its picture when the words are in that. */
  save: { id: string; words: string; photoId: string | null; savedAt: string }; span: string; next: string | null; closer?: string }
/**
 * What home may say now, or null. Asked of the question again each time, so one
 * they refused, talked about or whose ground is gone is not said, and of the
 * inspiration by the database, which empties the answer the moment it changes.
 */
export async function readAsked(db: Reader, profileId: string, now = new Date()): Promise<ServedAsked | null> {
  const [row] = await db.select({ told: askedBefore, body: topOfMindEntries.body, revision: topOfMindEntries.bodyRevision, locale: profiles.preferredLocale }).from(askedBefore)
    .innerJoin(profiles, eq(profiles.id, askedBefore.profileId))
    .innerJoin(topOfMindEntries, eq(topOfMindEntries.id, askedBefore.entryId)).innerJoin(topOfMinds, and(eq(topOfMinds.id, topOfMindEntries.topOfMindId), eq(topOfMinds.profileId, askedBefore.profileId)))
    .innerJoin(inspirations, and(eq(inspirations.profileId, askedBefore.profileId), eq(inspirations.id, askedBefore.inspirationId), isNull(inspirations.memoryExcludedAt), notTender()))
    .where(and(eq(askedBefore.profileId, profileId), isNotNull(askedBefore.sentence), sql`(${askedBefore.saidAt} IS NULL OR ${askedBefore.saidAt} > ${new Date(now.getTime() - ASKED_STANDS_HOURS * 3_600_000).toISOString()}::timestamptz)`))
    .orderBy(desc(askedBefore.answeredAt)).limit(1);
  if (!row || row.told.bodyRevision !== row.revision || !(await oldQuestions(db, profileId, now, row.told.entryId)).length) return null;
  /* Written in the language their app was in; if they have changed it since, it waits for the one it was written in. */
  if (lineIsKorean(row.told.sentence!) !== (row.locale === 'ko-KR')) return null;
  const { told } = row, id = told.inspirationId!, span = told.span!, save = (await loadSaveMaterials(db as Db, profileId, [id])).get(id);
  if (!save) return null;
  const own = besideAddress(save.text).normalize('NFC').replace(/\s+/gu, ' ').trim(), pictured = !answeringText({ ...save, attachments: save.attachments.filter(row => row.type !== 'image') }).includes(span);
  const photoId = pictured ? (await firstPhotos(db as Db, profileId, [id])).get(id) ?? null : null;
  return { id: told.entryId, askedAt: told.shownAt.toISOString(), question: row.body, sentence: told.sentence!, save: { id, words: own.includes(span) && own.length <= SHOWN_WHOLE ? own : span, photoId, savedAt: save.createdAt.toISOString() }, span, next: told.nextQuestion, ...(told.closer ? { closer: told.closer } : {}) };
}

/** The sentence said of this inspiration, for a chat begun from its page (`conversation-opening.ts`). */
export async function storedAskedLine(db: Pick<Db, 'select'>, profileId: string, inspirationId: string): Promise<string[]> {
  if (!askedBeforeAvailable()) return [];
  const rows = await db.select({ line: askedBefore.sentence }).from(askedBefore).where(and(eq(askedBefore.profileId, profileId), eq(askedBefore.inspirationId, inspirationId), isNotNull(askedBefore.sentence), noneTender(profileId, sql`ARRAY[${inspirationId}::uuid]`)));
  return rows.map(row => row.line!);
}

/** Home said it: it stands for the rest of that day and is never said again. */
export async function markAskedSaid(db: Pick<Db, 'update'>, profileId: string, entryId: string): Promise<boolean> {
  return (await db.update(askedBefore).set({ saidAt: sql`now()` }).where(and(eq(askedBefore.profileId, profileId), eq(askedBefore.entryId, entryId), isNotNull(askedBefore.sentence), isNull(askedBefore.saidAt)))
    .returning({ id: askedBefore.entryId })).length > 0;
}
/** "Not quite": what they say is closer stands over the sentence, and the next reading is told (`withSaveCorrections`). */
export async function correctAsked(db: Pick<Db, 'update'>, profileId: string, entryId: string, input: { sentence: string; closer: string }): Promise<boolean> {
  return (await db.update(askedBefore).set({ closer: input.closer, closerAt: sql`clock_timestamp()`, saidAt: sql`coalesce(${askedBefore.saidAt}, now())` })
    .where(and(eq(askedBefore.profileId, profileId), eq(askedBefore.entryId, entryId), eq(askedBefore.sentence, input.sentence))).returning({ id: askedBefore.entryId })).length > 0;
}
