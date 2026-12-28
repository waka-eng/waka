/**
 * A NO TO A PATTERN IS NOT A STONE TO BUILD ON (first-week audit, 2026-12-28).
 * They pressed No to a pattern, and days later their first principle was
 * written from that same pattern.
 *
 * One predicate, read by everything that says something about the person from
 * a signal, or lets one stand under what is said: `signalRefused`. True when
 * the owner's LATEST answer to the wording that stands now is `not_true`.
 *
 *   latest     a later yes (or "not quite") lifts it.
 *   wording    an answer given to other words does not count, so a sentence
 *              that really changed may be used and asked about again. One
 *              that differs only in spaces, case or punctuation is the same
 *              sentence, and the no still stands on it.
 *   owner      only the profile's own feedback on its own signal is read.
 *
 * HOME'S READING lowers a refused signal and does not remove it, on purpose:
 * the inspirations under it may still say something else
 * (`SELECTION_DISPUTED_MULTIPLIER`). What it may not do is say the refused
 * sentence (decided 2026-12-28): a new line that is one, or a paraphrase of
 * one, is refused in code, and a standing line that IS one is no longer said
 * (`hidden-lines.ts`). Both read `refusedStatements`, and a yes lifts both.
 *
 * WHAT HAPPENS TO A PRINCIPLE ALREADY STANDING ON ONE: it loses its support
 * (`personalPrincipleSupportCurrent`), as for any support that goes. The
 * person's own words stay, marked; a sentence WAKA wrote leaves view and
 * the row is kept, so a yes brings it back.
 */
import { and, eq, sql, type SQL } from 'drizzle-orm';

import { signals } from '../db/index.js';
import type { getDb } from './db.js';

/** Letters and digits only: what is left when spacing, case and punctuation do not count. */
const plainWords = (text: SQL) => sql`regexp_replace(lower(normalize(${text}, NFKC)), '[[:space:][:punct:]]', '', 'g')`;

/** `signalName` is the alias of the signals row in the surrounding query, never a caller's text. */
export function signalRefused(signalName = 'signals') {
  const signal = (name: string) => sql`${sql.identifier(signalName)}.${sql.identifier(name)}`;
  return sql<boolean>`coalesce((SELECT verdict.value = 'not_true' FROM feedback verdict
    WHERE verdict.profile_id = ${signal('profile_id')} AND verdict.target_type = 'signal' AND verdict.target_id = ${signal('id')}
      AND (coalesce(verdict.target_revision, 1) = ${signal('statement_revision')}
        OR ${plainWords(signal('statement'))} = (SELECT ${plainWords(sql`said.statement`)} FROM signal_statements said
          WHERE said.profile_id = verdict.profile_id AND said.signal_id = verdict.target_id AND said.created_at <= verdict.created_at
          ORDER BY said.created_at DESC, said.id DESC LIMIT 1))
    ORDER BY verdict.created_at DESC, verdict.id DESC LIMIT 1), false)`;
}

/** The sentences of this profile's own patterns they said no to, as they stand. Compared in code only, never sent. */
export async function refusedStatements(db: Pick<ReturnType<typeof getDb>, 'select'>, profileId: string): Promise<string[]> {
  return (await db.select({ statement: signals.statement }).from(signals).where(and(eq(signals.profileId, profileId), signalRefused()))).map(row => row.statement);
}

/** Whether a principle row cites a pattern its owner said no to. */
export function principleOnRefusedSignal(principleName = 'principles') {
  const principle = (name: string) => sql`${sql.identifier(principleName)}.${sql.identifier(name)}`;
  return sql<boolean>`EXISTS (SELECT 1 FROM principle_signals cited JOIN signals ON signals.id = cited.signal_id AND signals.profile_id = cited.profile_id
    WHERE cited.principle_id = ${principle('id')} AND cited.profile_id = ${principle('profile_id')} AND ${signalRefused()})`;
}
