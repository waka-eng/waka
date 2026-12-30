/**
 * WHAT THEY SAID NO TO, OR PUT RIGHT, WHEREVER THEY SAID IT (founder's boundary, 2026-12-29).
 *
 * A refused sentence must not come back as a line on home. It could: the early
 * guess, the thought after a save and "Is this you?" were only TOLD what had been
 * put right, a few at most, and could write the same words again; and an answer
 * to one kind of line was not known to the others. This is the one list all of
 * them ask: a line, a pattern, a guess, a thought about an inspiration, the
 * answer to an old question, a principle.
 *
 *   latest     the newest answer to a wording counts; a later yes, or a line kept, lifts it.
 *   wording    the words that were judged, whatever that row says now.
 *   how long   for ever. `ANSWER_WINDOW_DAYS` is how long an answer WEIGHS on what is chosen.
 *
 * WHAT IS NEW is refused for being nearly the same (`paraphrasesRefusedLine`);
 * WHAT ALREADY STANDS only for being the same sentence (`isTheSameSentence`), as
 * the reading's own gate decides it. COMPARED IN CODE ONLY, never sent to a
 * model or to a page: some of these words rest on inspirations since left out.
 */
import { sql } from 'drizzle-orm';

import { askedBeforeAvailable } from './asked-before-flag.js';
import type { getDb } from './db.js';
import { answerLineKey, isTheSameSentence, paraphrasesRefusedLine } from './person-answers.js';

type Db = Pick<ReturnType<typeof getDb>, 'execute'>;

export interface SaidNo { words: string;
  /** A line of the reading they put right: home still says it, crossed out, over their words. */
  crossedOut: boolean }

/** The newest answers looked at, and of those the refused sentences compared against. */
const ANSWERS_READ = 1_000, REFUSED_COMPARED = 200;

export async function saidNo(db: Db, profileId: string): Promise<SaidNo[]> {
  const me = sql`${profileId}::uuid`;
  const no = sql`(answer.value = 'not_true' OR answer.value = 'partly' AND btrim(coalesce(answer.correction_text, '')) <> '')`;
  const rows = await db.execute(sql`SELECT words, no, crossed FROM (
    SELECT line.body AS words, answer.created_at AS at, ${no} AS no, answer.value = 'partly' AS crossed
      FROM feedback answer JOIN top_of_mind_entries line ON line.id = answer.target_id JOIN top_of_minds held ON held.id = line.top_of_mind_id
      WHERE answer.profile_id = ${me} AND held.profile_id = ${me} AND answer.target_type = 'top_of_mind_entry' AND coalesce(answer.target_revision, 1) = line.body_revision
    UNION ALL SELECT line.body, coalesce(line.dismissed_at, line.locked_at, line.pinned_at), line.dismissed_at IS NOT NULL, false
      FROM top_of_mind_entries line JOIN top_of_minds held ON held.id = line.top_of_mind_id
      WHERE held.profile_id = ${me} AND (line.dismissed_at IS NOT NULL OR line.locked_at IS NOT NULL OR line.pinned_at IS NOT NULL)
        AND NOT EXISTS (SELECT 1 FROM top_of_mind_entries later JOIN top_of_minds next ON next.id = later.top_of_mind_id
          WHERE next.profile_id = ${me} AND next.version > held.version AND later.body = line.body)
    UNION ALL SELECT coalesce((SELECT said.statement FROM signal_statements said WHERE said.profile_id = ${me} AND said.signal_id = own.id AND said.created_at <= answer.created_at
        ORDER BY said.created_at DESC, said.id DESC LIMIT 1), own.statement), answer.created_at, ${no}, false
      FROM feedback answer JOIN signals own ON own.id = answer.target_id AND own.profile_id = ${me}
      WHERE answer.profile_id = ${me} AND answer.target_type = 'signal'
    UNION ALL SELECT own.statement, own.dismissed_at, true, false FROM signals own WHERE own.profile_id = ${me} AND own.dismissed_at IS NOT NULL
    UNION ALL SELECT coalesce((SELECT said.statement FROM principle_statements said WHERE said.profile_id = ${me} AND said.principle_id = own.id AND said.created_at <= answer.created_at
        ORDER BY said.created_at DESC, said.id DESC LIMIT 1), own.statement), answer.created_at, ${no}, false
      FROM feedback answer JOIN principles own ON own.id = answer.target_id AND own.profile_id = ${me}
      WHERE answer.profile_id = ${me} AND answer.target_type = 'principle'
    UNION ALL SELECT guess.body, guess.updated_at, guess.status = 'declined', false FROM hunches guess WHERE guess.profile_id = ${me} AND guess.status IN ('declined', 'affirmed')
    UNION ALL SELECT guess.body, felt.created_at, felt.kind = 'no', false FROM line_reactions felt JOIN hunches guess ON guess.id = felt.hunch_id WHERE felt.profile_id = ${me} AND felt.kind IN ('no', 'me')
    UNION ALL SELECT coalesce(thought.line, ${askedBeforeAvailable() ? sql`told.sentence` : sql`NULL`}, night.body), felt.created_at, felt.kind = 'no', false FROM line_reactions felt
      LEFT JOIN save_reactions thought ON thought.profile_id = felt.profile_id AND thought.inspiration_id = felt.thought_id
      ${askedBeforeAvailable() ? sql`LEFT JOIN asked_before told ON told.profile_id = felt.profile_id AND told.entry_id = felt.asked_entry_id` : sql``}
      LEFT JOIN tonight_lines night ON night.profile_id = felt.profile_id AND night.id = felt.night_id
      WHERE felt.profile_id = ${me} AND felt.kind IN ('no', 'me') AND num_nonnulls(felt.thought_id, felt.asked_entry_id, felt.night_id) = 1
    UNION ALL SELECT thought.closer_to, thought.closer_at, true, false FROM save_reactions thought WHERE thought.profile_id = ${me} AND thought.closer IS NOT NULL AND thought.closer_to IS NOT NULL
    ${askedBeforeAvailable() ? sql`UNION ALL SELECT back.sentence, back.closer_at, true, false FROM asked_before back WHERE back.profile_id = ${me} AND back.closer IS NOT NULL` : sql``}
  ) answers WHERE btrim(words) <> '' ORDER BY at DESC, no LIMIT ${ANSWERS_READ}`) as unknown as Array<{ words: string; no: boolean; crossed: boolean }>;
  const latest = new Map<string, (typeof rows)[number]>();
  for (const row of rows) { const key = answerLineKey(row.words); if (!latest.has(key)) latest.set(key, row); }
  return [...latest.values()].filter(row => row.no).slice(0, REFUSED_COMPARED).map(row => ({ words: row.words, crossedOut: row.crossed }));
}

/** Newly written: the sentence they refused, or nearly it. */
export const saysItAgain = (text: string, refused: readonly SaidNo[]): boolean => paraphrasesRefusedLine(text, refused.map(row => row.words));
/** Already standing: that very sentence. */
export const isRefused = (text: string, refused: readonly SaidNo[]): boolean => isTheSameSentence(text, refused.map(row => row.words));
