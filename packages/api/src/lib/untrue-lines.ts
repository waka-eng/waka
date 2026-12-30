/**
 * ═══ A STORED LINE THAT GIVES AN INSPIRATION A FEELING IT DOES NOT SHOW ═══
 * (2026-12-30; `borrowed-feeling.ts`.) Judged as it is read, by every reader
 * of a stored line, with NO TRIP OF ITS OWN: the words a line rests on ride
 * on a question its reader already asks, and only for a line that has the
 * wording, which hardly any has. Nothing is marked and nothing is deleted.
 *
 * THEIRS STAYS THEIRS. A line whose newest answer is yes, or that they felt
 * anything at but "no" (`line_reactions`), is said whatever it claims, and by
 * its words, since a line carried into a newer reading is a new row.
 *
 * A DOUBT IS LEFT TO THE LINE: one over things none of which names the feeling, one resting on nothing that can be read, on a
 * save since deleted, or on more than a few is not judged.
 */
import { sql, type SQL } from 'drizzle-orm';

import { lendsFeeling } from './borrowed-feeling.js';

/** More than this many, and two of them will show nearly any feeling. */
const JUDGED_OVER = 12;

/** All that each of these holds (`uuid[]`), one text each: typed, answered, read off a picture, a page or a
    recording, the machine's words and theirs both, since more words only ever let a line stand. Null: too many, or one is gone. */
export const wordsOf = (profileId: string, ids: SQL): SQL<string[] | null> => sql<string[] | null>`(SELECT CASE WHEN count(*) BETWEEN 1 AND ${sql.raw(String(JUDGED_OVER))} AND count(own.id) = count(*) THEN jsonb_agg(concat_ws(E'\n', own.text,
    (SELECT string_agg(said.answer, E'\n') FROM reflections said WHERE said.inspiration_id = own.id AND said.profile_id = own.profile_id),
    (SELECT string_agg(concat_ws(E'\n', held.title, held.name, held.transcript_correction, held.enrichment_text), E'\n') FROM attachments held WHERE held.inspiration_id = own.id AND held.profile_id = own.profile_id))) END
  FROM (SELECT DISTINCT one FROM unnest(${ids}) AS each_one(one)) wanted LEFT JOIN inspirations own ON own.id = wanted.one AND own.profile_id = ${profileId}::uuid AND own.memory_excluded_at IS NULL)`;

/* The row of the question it rides on, named in full: inside another table's rows a bare column is that table's. */
const LINE = { id: sql.raw('"top_of_mind_entries"."id"'), body: sql.raw('"top_of_mind_entries"."body"'), ground: sql.raw('"top_of_mind_entries"."ground_save_ids"') };
/** What a line of a reading rests on: the saves it was written from, else those under the patterns it cites. */
export const lineRestsOn = (profileId: string): SQL => sql`(CASE WHEN jsonb_typeof(${LINE.ground}) = 'array' AND jsonb_array_length(${LINE.ground}) > 0
    THEN ARRAY(SELECT jsonb_array_elements_text(${LINE.ground})::uuid)
    ELSE ARRAY(SELECT proof.inspiration_id FROM top_of_mind_entry_signals cited JOIN signal_evidence proof ON proof.signal_id = cited.signal_id
      WHERE cited.entry_id = ${LINE.id} AND proof.profile_id = ${profileId}::uuid AND proof.owner_profile_id = ${profileId}::uuid AND proof.inspiration_id IS NOT NULL) END)`;

/** They said yes to these words, or felt something at them. */
export const lineIsTheirs = (profileId: string): SQL<boolean> => sql<boolean>`(coalesce((SELECT answer.value = 'true' FROM feedback answer
    JOIN top_of_mind_entries judged ON judged.id = answer.target_id JOIN top_of_minds of_theirs ON of_theirs.id = judged.top_of_mind_id
    WHERE answer.profile_id = ${profileId}::uuid AND of_theirs.profile_id = ${profileId}::uuid AND answer.target_type = 'top_of_mind_entry'
      AND coalesce(answer.target_revision, 1) = judged.body_revision AND judged.body = ${LINE.body} ORDER BY answer.created_at DESC, answer.id DESC LIMIT 1), false)
  OR EXISTS (SELECT 1 FROM line_reactions felt LEFT JOIN top_of_mind_entries felt_at ON felt_at.id = felt.entry_id LEFT JOIN signals seen ON seen.id = felt.signal_id LEFT JOIN hunches guessed ON guessed.id = felt.hunch_id
    WHERE felt.profile_id = ${profileId}::uuid AND felt.kind <> 'no' AND felt.body_revision = coalesce(felt_at.body_revision, seen.statement_revision, 1) AND coalesce(felt_at.body, seen.statement, guessed.body) = ${LINE.body}))`;

export const isUntrue = (line: string, words: readonly string[] | null | undefined): boolean => Array.isArray(words) && lendsFeeling(line, words);
