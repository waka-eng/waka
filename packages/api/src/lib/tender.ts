/**
 * ═══ WHETHER A SAVE SPEAKS OF SOMETHING WAKA LEAVES ALONE (2026-12-29) ═══
 *
 * ONE JUDGEMENT, IN CALLS ALREADY MADE. The call that writes the line after a
 * save (`save-reactions.ts`) and the one that reads it for patterns
 * (`signal-derivation.ts`) each answer one more field. Both, because the first
 * is not made for an import, an edit, a late picture or a failed job, and the
 * second is; the first, because only it can keep its own line back in time.
 * EITHER SAYS YES, IT IS YES, and so does the list (`saysTender`).
 *
 * A YES THAT IS ONLY THE LIST'S IS NOT FOR GOOD (2026-12-30). A list is put right now and then, and "회의 중간에 혹시" had
 * been taken for a lump. It is a yes to everybody who asks, SQL and code alike, and says of itself that it is the
 * list's, with what the reader answered beside it (`LISTED`, in the column of the words). When the list no longer hears
 * it, the reader's answer stands: on its next read, and once a day with no reader (`letGoOfListed`).
 *
 * KEPT WITH THE SAVE, three columns: the answer (null: not judged), which
 * state of its material was read, and which words. A "NO" BELONGS TO THE WORDS IT
 * WAS GIVEN FOR: when they change (its text, an answer, a recording's words, what
 * was read off a picture or a page) it is not judged again, in the same write
 * (migration 0158), and the lists speak until it is read. A "yes" stands until
 * the new words are read, and among the same words is never taken back.
 * Never shown to anybody, the person included: no serializer names it.
 *
 * WHAT IT DECIDES. A save judged yes is never brought up by WAKA of its own
 * accord. One not judged is, by the writers, who carry `TENDER_RULE`; never in
 * a game, which lays its cards by itself (`clearOfTender`). A line THEY press for
 * a picture goes by the lists until it is judged. Where the person goes by
 * choice, nothing changes.
 *
 * A YES DELETES NOTHING THEY TYPED OR PRESSED (2026-12-29). What WAKA wrote from
 * it and nobody answered goes; a guess they answered or began a chat on, what they said is closer, a
 * verdict stay, keep every refusal working (`said-no.ts`), and are brought up by no
 * reader (`noneTender`, `groundNotTender`) while it is a yes; what a no brings back at once is in
 * `docs/generation.md`. A talk they began on it stays theirs to go on with. No
 * pattern rests on it meanwhile, whoever writes (`leave_tender_out_of_evidence`).
 *
 * WHAT WAS SAVED BEFORE is judged by the reading, which reads it anyway: its
 * first draft also says which of the ones nobody has judged are to be left
 * alone (`keepTenderOf`). No call is made for it.
 */
import { and, asc, eq, gt, inArray, sql, type AnyColumn, type SQL } from 'drizzle-orm';

import { inspirationRevisions, inspirations, saveReactions } from '../db/index.js';
import { answeringText } from './asked-before-gates.js';
import { saysBeingHurt } from './being-hurt.js';
import type { getDb } from './db.js';
import { loadSaveMaterials, materialsForLists, plainlyWorn, type SaveMaterial } from './save-material.js';
import { readWords } from './people-held.js';
import { saysTender } from './tender-words.js';

type Db = ReturnType<typeof getDb>;
type Reader = Pick<Db, 'select'>;
type Writer = Pick<Db, 'execute'>;

/** Not judged yes, for a read of `inspirations` by any name it goes by there. */
export const notTender = (as = 'inspirations'): SQL<boolean> => sql<boolean>`(${sql.identifier(as)}.tender IS NOT TRUE)`;
/** Judged no, of the material as it is now. What a game asks, and anything WAKA lays out by itself. */
export const clearOfTender = (as = 'inspirations'): SQL<boolean> => sql<boolean>`(${sql.identifier(as)}.tender IS FALSE AND ${sql.identifier(as)}.tender_revision = (
  SELECT read_as.personal_revision FROM inspiration_revisions AS read_as WHERE read_as.inspiration_id = ${sql.identifier(as)}.id))`;
/** The day a save began to be judged, as it was put on. One from before it that nobody has judged goes by the lists. */
export const JUDGED_SINCE = new Date('2026-12-30T03:00:00Z');
/**
 * NOBODY HAS JUDGED IT FOR THE WORDS IT HAS, AND THAT IS STILL TO COME (2026-12-30). A guess is written fifteen seconds
 * after a save, and a reading can take longer or fail: an earlier one that spoke of pain, in words no list knows, was
 * written from and shown until its yes came. So no writer is handed such a one, and each asks again at its commit:
 * while a reader has it or is waiting to, and after a reading that failed. The daily sweep asks again for one
 * nobody read, or once when its tries were spent (`unread-sweep.ts`); one whose words may have been refused stays out until they change. One whose reading ended with an answer that did not say, and everything from before anybody was
 * asked, goes by the lists as it did. `writers-of-saves.test.ts` names every place that looks saves up.
 */
export const beingRead = (as = 'inspirations'): SQL<boolean> => sql<boolean>`(${notTender(as)} AND NOT ${clearOfTender(as)} AND EXISTS (SELECT 1 FROM background_jobs AS reader
  WHERE reader.profile_id = ${sql.identifier(as)}.profile_id AND reader.payload->>'inspirationId' = ${sql.identifier(as)}.id::text
    AND (reader.status IN ('pending'::background_job_status, 'running'::background_job_status)
        AND reader.type IN ('react_to_save'::background_job_type, 'derive_signals'::background_job_type, 'enrich_attachment'::background_job_type)
      OR reader.status = 'failed'::background_job_status AND reader.type = 'derive_signals'::background_job_type AND reader.updated_at >= ${JUDGED_SINCE.toISOString()}::timestamptz)))`;
/** No save of these ids (a uuid array, or anything `= ANY` takes) is judged yes. */
export const noneTender = (profileId: string, ids: SQL): SQL<boolean> => sql<boolean>`NOT EXISTS (SELECT 1 FROM inspirations AS left_alone
  WHERE left_alone.profile_id = ${profileId}::uuid AND left_alone.tender IS TRUE AND left_alone.id = ANY(${ids}))`;
/** A line after a save they answered is kept when it, or one it joins, is judged so, and not said. For a read of `save_reactions`. */
export const reactionSayable = (profileId: string): SQL<boolean> => noneTender(profileId, sql`array_append(${saveReactions.connectsTo}, ${saveReactions.inspirationId})`);
/** The talk was begun on none of them: neither what it is pointed at, nor a source or a support it was opened on, nor what the line it was opened on was written from. For a read of `conversations`. */
export const talkNotTender = (profileId: string): SQL<boolean> => sql<boolean>`NOT EXISTS (SELECT 1 FROM inspirations AS left_alone WHERE left_alone.profile_id = ${profileId}::uuid AND left_alone.tender IS TRUE
  AND (left_alone.id = "conversations"."initial_inspiration_id" OR left_alone.id::text = "conversations"."opening"->'source'->>'id'
    OR "conversations"."opening"->'supports' @> jsonb_build_array(jsonb_build_object('id', left_alone.id::text))
    OR EXISTS (SELECT 1 FROM top_of_mind_entries said WHERE said.id::text = "conversations"."opening"->'source'->>'id' AND jsonb_typeof(said.ground_save_ids) = 'array' AND said.ground_save_ids ? left_alone.id::text)))`;
/** The same of saves that may be several people's. */
export const noneTenderOfAnyone = (ids: SQL): SQL<boolean> => sql<boolean>`NOT EXISTS (SELECT 1 FROM inspirations AS left_alone
  WHERE left_alone.tender IS TRUE AND left_alone.id = ANY(${ids}))`;
/** No save a line of a reading was written from (a jsonb list of ids) is judged yes: what every reader of a stored line asks, this reading's and an earlier one's. */
export const groundNotTender = (profileId: string, ids: SQL | AnyColumn): SQL<boolean> => sql<boolean>`NOT EXISTS (SELECT 1 FROM inspirations AS left_alone
  WHERE left_alone.profile_id = ${profileId}::uuid AND left_alone.tender IS TRUE AND jsonb_typeof(${ids}) = 'array' AND ${ids} ? left_alone.id::text)`;

/** What the lists read: only what a person sees of it, never a page's body or a machine's description of a picture. */
/* Being hurt by somebody too, by the one list that also shows who answers (2026-12-30): it knew "아빠가 술만 마시면
   때려", this one did not, and home drew a thought from it an hour later when the reader missed it. */
const outright = (words: string): boolean => saysTender(words) || readWords(words, false).help || saysBeingHurt(words);
export const listsSayTender = (save: Pick<SaveMaterial, 'text' | 'reflections' | 'attachments'>): boolean => outright(answeringText(save));
/** What our lists say of everything that is kept of it, for the mark: also that they do not want to live, which no reader of saves is handed. */
export const listsHear = (save: SaveMaterial): boolean => listsSayTender(save) || plainlyWorn(save);
/** Judged yes, or our own lists say so WHATEVER THE READER ANSWERED (2026-12-30): it can miss an illness told plainly. */
export const isTender = (save: SaveMaterial): boolean => save.tender === true || listsSayTender(save);

/** The saves of these WAKA may bring up by itself, in the shape every writer reads. */
export async function loadLiftable(db: Reader, profileId: string, ids: readonly string[]): Promise<Map<string, SaveMaterial>> {
  const materials = await loadSaveMaterials(db, profileId, ids);
  for (const [id, save] of materials) if (isTender(save)) materials.delete(id);
  return materials;
}
/** The same for whoever WRITES from them with nobody having asked: none a reader still has (`beingRead`). Asked after
    the words were read, so a yes that came in between is heard too. */
export async function loadLiftableRead(db: Reader, profileId: string, ids: readonly string[]): Promise<Map<string, SaveMaterial>> {
  const materials = await loadLiftable(db, profileId, ids);
  for (const id of await notForNow(db, profileId, [...materials.keys()])) materials.delete(id);
  return materials;
}
/** Of these, the ones being read, and those judged yes since. */
export async function notForNow(db: Reader, profileId: string, ids: readonly string[]): Promise<ReadonlySet<string>> {
  if (!ids.length) return new Set();
  return new Set((await db.select({ id: inspirations.id }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, [...new Set(ids)]), sql`(${inspirations.tender} IS TRUE OR ${beingRead()})`))).map(row => row.id));
}

/** Every one being read now. A chat asks once, when a reply is asked for, and holds to it (`unread` in the job): a reading
    that ends while a reply is written is no change under it. */
export async function readNow(db: Reader, profileIds: readonly string[]): Promise<string[]> {
  if (!profileIds.length) return [];
  return (await db.select({ id: inspirations.id }).from(inspirations).where(and(inArray(inspirations.profileId, [...profileIds]), beingRead())).orderBy(inspirations.id)).map(row => row.id);
}

/** Of these saves, the ones judged yes: the check every line's sources pass before it is stored or said. */
export async function tenderAmong(db: Reader, profileId: string, ids: readonly string[]): Promise<ReadonlySet<string>> {
  if (!ids.length) return new Set();
  return new Set((await db.select({ id: inspirations.id }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, [...new Set(ids)]), sql`${inspirations.tender} IS TRUE`))).map(row => row.id));
}

export interface TenderJudgement {
  profileId: string;
  inspirationId: string;
  /** What the reader answered; null when it did not. */
  read: boolean | null;
  /** What our own lists say of the same material. */
  listed: boolean;
  /** The state of the material that was read. Another one now, and nothing is kept. */
  revision: string;
  /** Everything of it had been read: a picture still on its way can only make a no a yes. */
  whole: boolean;
}

/** `tender_text_hash` of a yes that is the list's alone: this, what the reader had answered, and the words. */
const LISTED = 'list:';
export const onlyListed = (as = 'inspirations'): SQL<boolean> => sql<boolean>`(${sql.identifier(as)}.tender IS TRUE AND starts_with(${sql.identifier(as)}.tender_text_hash, ${LISTED}))`;

/** Asked BEFORE the job's own claim (`assertBackgroundJobOwnership`), which holds this person's revision: an edit, an answer or a delete holds
 * the save first and then waits for that revision, so claiming first and then waiting for the save is a deadlock, and theirs is the one refused. */
export async function holdSaves(db: Writer, profileId: string, ids: readonly string[]): Promise<void> {
  for (const id of [...ids].sort()) await db.execute(sql`SELECT i.id FROM inspirations i JOIN inspiration_revisions r ON r.inspiration_id = i.id AND r.profile_id = i.profile_id
    WHERE i.profile_id = ${profileId}::uuid AND i.id = ${id}::uuid FOR NO KEY UPDATE OF i FOR SHARE OF r`);
}

/** Keeps it, one judgement of a save at a time, whoever brings it: two readers at once, or a reader and the daily sweep. Returns whether the save is judged yes now, which an earlier yes for the same words decides too. */
export async function keepTender(db: Writer, input: TenderJudgement): Promise<{ yes: boolean; turned: boolean }> {
  const no = input.read === false && input.whole;
  const [row] = await db.execute<{ yes: boolean; turned: boolean }>(sql`WITH before AS (
      SELECT i.id, i.tender, i.evidence_text_hash AS words, i.tender_text_hash AS kept_words,
        (${onlyListed('i')} AND i.tender_revision = r.personal_revision AND starts_with(i.tender_text_hash, ${`${LISTED}no:`}) OR i.tender IS FALSE AND i.tender_revision = r.personal_revision) AS had_no, ${onlyListed('i')} AS listed,
        (i.tender IS TRUE AND NOT coalesce(${onlyListed('i')}, false) AND (i.tender_revision = r.personal_revision
        OR (i.tender_text_hash = i.evidence_text_hash AND btrim(i.text) <> ''))) AS stands
      FROM inspirations i JOIN inspiration_revisions r ON r.inspiration_id = i.id AND r.profile_id = i.profile_id
      WHERE i.profile_id = ${input.profileId}::uuid AND i.id = ${input.inspirationId}::uuid AND r.personal_revision = ${input.revision}::bigint
      -- One at a time: another reader's yes being kept at this moment is seen and never written over, and words being changed at this moment are another state.
      FOR NO KEY UPDATE OF i FOR SHARE OF r
    ), said AS (
      SELECT id, tender, words, kept_words, CASE WHEN ${input.read === true} OR stands OR ${input.listed} THEN true
          WHEN ${no} OR (${input.read === null} AND listed AND had_no) THEN false END AS now,
        CASE WHEN ${input.read === true} OR stands THEN words
          WHEN ${input.listed} THEN ${LISTED}::text || CASE WHEN ${no} OR (${input.read === null} AND had_no) THEN 'no:' ELSE 'none:' END || coalesce(words, '') ELSE words END AS of_words FROM before
    ), kept AS (
      UPDATE inspirations i SET tender = said.now, tender_revision = CASE WHEN said.now IS NULL THEN NULL ELSE ${input.revision}::bigint END,
          tender_text_hash = CASE WHEN said.now IS NULL THEN NULL ELSE said.of_words END
        FROM said WHERE i.id = said.id AND ROW(i.tender, i.tender_revision, i.tender_text_hash) IS DISTINCT FROM ROW(said.now, CASE WHEN said.now IS NULL THEN NULL ELSE ${input.revision}::bigint END, CASE WHEN said.now IS NULL THEN NULL ELSE said.of_words END)
    ) SELECT said.now IS TRUE AS yes, (said.now IS TRUE AND said.tender IS NOT TRUE) AS turned FROM said`);
  return row ?? { yes: input.read === true || input.listed, turned: false };
}

const LISTED_PAGE = 200;
/** Every yes that is only the list's, asked of the list as it is now. No model is asked and nothing new is marked: what the list no longer hears has the reader's answer again. Returns how many were let go. */
export async function letGoOfListed(db: Reader & Writer): Promise<number> {
  let freed = 0;
  for (let after: string | null = null; ;) {
    const page: Array<{ id: string; profileId: string; revision: string }> = await db.select({ id: inspirations.id, profileId: inspirations.profileId, revision: sql<string>`${inspirationRevisions.personalRevision}::text` }).from(inspirations)
      .innerJoin(inspirationRevisions, and(eq(inspirationRevisions.inspirationId, inspirations.id), eq(inspirationRevisions.profileId, inspirations.profileId)))
      .where(and(onlyListed(), after ? gt(inspirations.id, after) : undefined)).orderBy(asc(inspirations.id)).limit(LISTED_PAGE);
    for (const profileId of new Set(page.map(row => row.profileId))) {
      const rows = page.filter(row => row.profileId === profileId);
      const saves = await materialsForLists(db, profileId, rows.map(row => row.id));
      for (const { id, revision } of rows) {
        const save = saves.get(id);
        if (!save || listsHear(save)) continue;
        if (!(await keepTender(db, { profileId, inspirationId: id, read: null, listed: false, revision, whole: true })).yes) freed += 1;
      }
    }
    if (page.length < LISTED_PAGE) return freed;
    after = page.at(-1)!.id;
  }
}
