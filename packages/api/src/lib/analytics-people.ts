/**
 * WHO THE CONSOLE COUNTS, AND WHAT THEY DID (goal `admin-console`): written once,
 * so that two cards cannot mean two things by the same word.
 *
 * WHAT AN ANSWER IS. Five faces under a line, and before them (29 December 2026) a
 * yes, a partly and a no, are kept in different tables, and one press can leave
 * more than one row: a yes to a guess is filed on every pattern under it, and
 * "That is me" files a `feedback` besides its own row. A NO TO A THOUGHT OR A GUESS
 * FILES NONE, so counting `feedback` alone made WAKA look truer than people said it
 * was. Here every press is one answer, whichever way it was kept.
 */
import { sql, type SQL } from 'drizzle-orm';

export const rowsOf = <T>(result: unknown): T[] => (Array.isArray(result) ? result : (result as { rows?: T[] }).rows ?? []) as T[];

/** What a line was, and what they said of it. `picked`: they chose an answer to WAKA's question, which judges nothing. */
export const answerAbout = ['save', 'guess', 'home', 'week'] as const;
export const answerSaid = ['me', 'moved', 'think', 'try', 'partly', 'no'] as const;
export type AnswerAbout = (typeof answerAbout)[number];
export type AnswerSaid = (typeof answerSaid)[number];

/** People with an account: no guest, no agent, no WAKA admin, nobody who runs a program. */
export function eligibleAccountsCte(adminEmails: readonly string[]): SQL {
  const emailExclude =
    adminEmails.length > 0
      ? sql`AND lower(btrim(coalesce(a.email, ''))) NOT IN (${sql.join(
          adminEmails.map((email) => sql`${email}`),
          sql`, `,
        )})`
      : sql``;
  return sql`
    SELECT a.id AS account_id, p.id AS profile_id, a.created_at
    FROM accounts a
    JOIN profiles p ON p.account_id = a.id AND p.type = 'human'
    WHERE a.guest_expires_at IS NULL
      ${emailExclude}
      AND NOT EXISTS (
        SELECT 1
        FROM group_members gm
        JOIN groups g ON g.id = gm.group_id
        WHERE gm.profile_id = p.id AND gm.role = 'owner' AND g.kind = 'cohort'
      )
  `;
}

/** Every answer somebody gave to something WAKA said, once each: whose, when, to what, and which. */
export const whatTheyAnswered = sql`
        -- a face under a line; one on a memo of their own is no answer to WAKA
        SELECT l.profile_id, l.created_at AS at, l.kind AS said,
          CASE WHEN l.thought_id IS NOT NULL THEN 'save' WHEN l.hunch_id IS NOT NULL THEN 'guess' ELSE 'home' END AS about
        FROM line_reactions l WHERE l.save_id IS NULL
        UNION ALL
        -- yes, or what is closer, under a guess
        SELECT h.profile_id, h.updated_at, CASE h.status WHEN 'affirmed' THEN 'me' ELSE 'no' END, 'guess'
        FROM hunches h WHERE h.status IN ('affirmed', 'declined')
          AND NOT EXISTS (SELECT 1 FROM line_reactions l WHERE l.hunch_id = h.id)
          -- the guess was one save's own thought, and was put right there
          AND NOT EXISTS (SELECT 1 FROM save_reactions s WHERE s.profile_id = h.profile_id AND h.status = 'declined'
            AND s.closer_at BETWEEN h.updated_at - interval '1 minute' AND h.updated_at + interval '1 minute')
        UNION ALL
        -- what is closer, under the thought after a save
        SELECT s.profile_id, s.closer_at, 'no', 'save'
        FROM save_reactions s WHERE s.closer_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM line_reactions l WHERE l.profile_id = s.profile_id AND l.thought_id = s.inspiration_id)
        UNION ALL
        SELECT s.profile_id, s.answered_at, 'picked', 'save' FROM save_reactions s WHERE s.answered_at IS NOT NULL
        UNION ALL
        SELECT f.profile_id, f.created_at, CASE f.value::text WHEN 'true' THEN 'me' WHEN 'partly' THEN 'partly' ELSE 'no' END, 'home'
        FROM feedback f
        -- a face filed this one, and is counted above
        WHERE NOT EXISTS (SELECT 1 FROM line_reactions l WHERE l.feedback_id = f.id)
          -- so did a yes to a guess, on each thing under it
          AND NOT (f.target_type = 'signal' AND f.value = 'true' AND EXISTS (SELECT 1 FROM hunches h
            WHERE h.profile_id = f.profile_id AND h.status = 'affirmed' AND f.created_at BETWEEN h.updated_at AND h.updated_at + interval '1 minute'))
        UNION ALL
        SELECT b.profile_id, b.closer_at, 'no', 'home' FROM asked_before b WHERE b.closer_at IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM line_reactions l WHERE l.asked_entry_id = b.entry_id)
        UNION ALL
        SELECT t.profile_id, t.answered_at, CASE t.verdict WHEN 'true' THEN 'me' WHEN 'partly' THEN 'partly' ELSE 'no' END, 'home'
        FROM tonight_lines t WHERE t.verdict IS NOT NULL
        UNION ALL
        SELECT w.profile_id, w.answered_at, CASE w.verdict WHEN 'true' THEN 'me' WHEN 'partly' THEN 'partly' ELSE 'no' END, 'week'
        FROM week_readings w WHERE w.verdict IS NOT NULL`;

/** What somebody leaves behind by using WAKA: whose, and when. Opening it is not here, and neither is what they
 *  said of an old save of theirs that came back: only the files `brought-back.db.test.ts` names read those answers. */
export const whatTheyDid = sql`
        SELECT i.profile_id, i.created_at AS at FROM inspirations i
        WHERE i.source = 'app' AND (i.arrived_via IS NULL OR i.arrived_via <> 'import')
        UNION ALL
        SELECT m.profile_id, m.created_at FROM conversation_messages m WHERE m.role = 'user'
        UNION ALL
        SELECT r.profile_id, r.created_at FROM reflections r WHERE NOT r.skipped AND btrim(coalesce(r.answer, '')) <> ''
        UNION ALL
        SELECT l.profile_id, l.created_at FROM line_reactions l WHERE l.save_id IS NOT NULL
        UNION ALL
        SELECT answered.profile_id, answered.at FROM (${whatTheyAnswered}
        ) AS answered`;
