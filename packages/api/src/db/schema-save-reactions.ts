import { sql } from 'drizzle-orm';
import { boolean, check, foreignKey, index, integer, jsonb, pgTable, primaryKey, real, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { inspirations } from './schema-inspirations';

/** `none`: neither an earlier save nor the first-of-its-kind line was what
    the moment came to (the one question stood, or nothing was known). */
export type StoredSaveMomentOutcome = 'link_with_why' | 'link_only' | 'first_of_kind' | 'none';
export interface StoredSaveMoment {
  outcome: StoredSaveMomentOutcome;
  /** The person's own earlier save the moment showed. */
  linkedId?: string;
  /** That earlier save had been the first of its kind, and this moment was
      the one shown as its promise kept. */
  kept?: true;
  shownAt?: string;
  openedAt?: string;
}

/**
 * WHAT THE CREATURE SAID BACK TO A SAVE (founder, 2026-11-28: "when I save
 * something this is so generic I think it should have like a reaction to what
 * I saved and prompt me to chat about it"). One short line per save, in the
 * creature's voice, about that save's own things, and optionally the recent
 * saves it noticed a connection with (`connectsTo`). Kept on the save so a
 * chat can open on it and a reopened chat still shows it.
 *
 * Rows go with the save (cascade), and a trigger deletes a line when its
 * save's words change or it leaves memory, or when a save it connected to is
 * deleted, edited or excluded: a reaction quotes what it rests on.
 */
export const saveReactions = pgTable('save_reactions', {
  profileId: uuid('profile_id').notNull(),
  inspirationId: uuid('inspiration_id').notNull(),
  line: text('line').notNull(),
  /** What the sentence does, in its writer's own word (`web/src/lib/line-answers.ts`): about them, an idea, something
      to do, a question. Null: not said, or written before it was asked. It never decides what may be said. */
  does: text('does'),
  connectsTo: uuid('connects_to').array().notNull().default([]),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /** When the creature said it. A line that landed after the person moved
      on is said once on their next visit home, then never again (founder,
      2026-11-28). Null: not said yet. */
  shownAt: timestamp('shown_at', { withTimezone: true }),
  /* ═══ ONE QUESTION, OR NONE (founder, 2026-12-06: "once saved, that should
     end experience, but agent can after saving not just say 'saved' and a
     generic 'chat about it' but ask a follow up related to what i save") ═══
     Asked only when the model saw readings of the save that genuinely
     diverge, and only when the question passed `gateSaveReactionAsk`. The
     options are those readings, answerable with one press; null and empty
     mean nothing was asked. `answeredAt`: one was picked, so it is not
     offered again. */
  question: text('question'),
  options: text('options').array().notNull().default([]),
  answeredAt: timestamp('answered_at', { withTimezone: true }),
  /* ═══ THE READINGS, KEPT EVERY TIME (journeys audit M3q, 2026-12-06) ═══
     The model's grounded guesses at WHY this save moved them, stored whether
     or not a question was asked: they are the save's why hypotheses, and
     were thrown away whenever it stayed silent. Never shown as such.
     `askWithheld`: a question passed its gate but code held it back
     (`save-ask-budget.ts`: holdout, budget, spacing or burst), so how often
     a question helps can be measured against the saves that were not asked. */
  readings: text('readings').array().notNull().default([]),
  askWithheld: text('ask_withheld'),
  /* ═══ THE WHY, WITH THE DOMAIN TAKEN OUT (research report, design 2, "the
     hidden twin", 2026-12-06) ═══
     One reason this kind of thing could matter, in English whatever the
     save's language, with every profession, place, material, product and
     name removed, so a cabin and a bakery can meet on "someone living inside
     the thing they made by hand". Its vector is kept beside it; both go when
     the row goes (the save's words changed, or it left memory). Never shown:
     evidence for `save-twins.ts`, in shadow. */
  why: text('why'),
  whyEmbedding: jsonb('why_embedding').$type<number[]>(),
  whyEmbeddingModel: text('why_embedding_model'),
  /* ═══ LIVED OR REACHED FOR (`lib/save-stance.ts`, 2026-12-09) ═══
     What the save is to them by their own words: 'did' (a choice, act or
     cost of theirs), 'means' (what they intend to do) or 'admires'. Null for
     saves reacted to before stances were named. Never shown: it types the
     principles it is evidence for, in shadow. */
  stance: text('stance'),
  /* ═══ WHAT THEY SAID IS CLOSER (first-week audit, 2026-12-28) ═══
     A thought about a save could not be called wrong. `closer` is the
     person's own words, `closerTo` the sentence they were answering (this
     line, or the one under its drawing). Their words are shown where the
     line was; the next reading is told of both (`loadSaveCorrections`). They
     go with the row, as the line does: the save changed or left. */
  closer: text('closer'),
  closerTo: text('closer_to'),
  closerAt: timestamp('closer_at', { withTimezone: true }),
  /* SUPERSEDED (migration 0130): what the moment came to is kept in
     `save_moments` below, which does not need a line to exist. This column
     stopped being written and read there; its rows were copied across.
     Since 2026-12-29 it holds, only behind `WAKA_LINE_WORDS`, the words the
     line stands on in each of its two (`lib/line-words.ts`), under a key of
     their own, so no migration was needed. */
  moment: jsonb('moment').$type<StoredSaveMoment | { standsOn: { own: string; other: string } }>(),
}, (table) => ({
  closerShape: check('save_reactions_closer_check', sql`num_nulls(${table.closer}, ${table.closerTo}, ${table.closerAt}) IN (0, 3)
    AND (${table.closer} IS NULL OR (char_length(${table.closer}) BETWEEN 1 AND 2000 AND char_length(${table.closerTo}) BETWEEN 1 AND 160))`),
  whyShape: check('save_reactions_why_check', sql`(${table.why} IS NULL OR char_length(${table.why}) BETWEEN 8 AND 200)
    AND (${table.whyEmbedding} IS NULL OR (${table.why} IS NOT NULL AND ${table.whyEmbeddingModel} IS NOT NULL))`),
  stanceValue: check('save_reactions_stance_check', sql`${table.stance} IS NULL OR ${table.stance} IN ('did', 'means', 'admires')`),
  unseenIdx: index('save_reactions_unseen_idx').on(table.profileId, table.createdAt.desc()).where(sql`${table.shownAt} IS NULL`),
  pk: primaryKey({ columns: [table.profileId, table.inspirationId], name: 'save_reactions_pkey' }),
  inspirationFk: foreignKey({
    columns: [table.profileId, table.inspirationId],
    foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'save_reactions_inspiration_fk',
  }).onDelete('cascade'),
}));

/**
 * ═══ WHAT THE MOMENT AFTER A SAVE CAME TO (migration 0130, 2026-12-26;
 * `lib/save-moment.ts`) ═══
 * One row per save, whether or not a line was ever written for it: a save
 * told "Nothing like this yet. I'll keep it close." was promised that by the
 * cheap check, with no model, so the promise cannot depend on the model's
 * line (`save_reactions.line` is required there).
 *
 * Which outcome the save ended in, the person's own earlier save it showed
 * when there was one, whether it was the moment shown as that save's promise
 * kept (once), and when the screen said it was shown and pressed. The only
 * text column is the closed outcome word: there is nowhere to put a line.
 *
 * Both ids are held to the same profile by foreign keys, so another
 * person's save cannot be stored. The row goes with its save (cascade) and
 * when its save leaves memory; `linked_id` and `kept` are taken out when
 * the earlier save is deleted or leaves memory (triggers, migration 0130).
 */
export const saveMoments = pgTable('save_moments', {
  profileId: uuid('profile_id').notNull(),
  inspirationId: uuid('inspiration_id').notNull(),
  outcome: text('outcome').$type<StoredSaveMomentOutcome>().notNull(),
  linkedId: uuid('linked_id'),
  kept: boolean('kept').notNull().default(false),
  shownAt: timestamp('shown_at', { withTimezone: true }),
  openedAt: timestamp('opened_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => ({
  pk: primaryKey({ columns: [table.profileId, table.inspirationId], name: 'save_moments_pkey' }),
  outcomeValue: check('save_moments_outcome_check', sql`${table.outcome} IN ('link_with_why', 'link_only', 'first_of_kind', 'none')`),
  linkShape: check('save_moments_link_check', sql`(${table.linkedId} IS NULL OR ${table.linkedId} <> ${table.inspirationId}) AND (NOT ${table.kept} OR ${table.linkedId} IS NOT NULL)`),
  linkedIdx: index('save_moments_linked_idx').on(table.profileId, table.linkedId).where(sql`${table.linkedId} IS NOT NULL`),
  inspirationFk: foreignKey({ columns: [table.profileId, table.inspirationId], foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'save_moments_inspiration_fk' }).onDelete('cascade'),
  /* No action on delete: a trigger clears `linked_id` before the earlier
     save goes, so the moment itself stays (its outcome and its times). */
  linkedFk: foreignKey({ columns: [table.profileId, table.linkedId], foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'save_moments_linked_fk' }),
}));

/**
 * A HIDDEN TWIN, FOUND AND HELD IN SHADOW (research report, design 2). An
 * older save near this one in why (at or above the person's own 90th
 * percentile among the saves read) and far from it in topic (in the lower
 * half), at least TWIN.minGapDays apart. Recorded so the founder can label
 * pairs before any is said; nothing on a page reads it. Goes with either save.
 */
export const saveTwins = pgTable('save_twins', {
  profileId: uuid('profile_id').notNull(),
  inspirationId: uuid('inspiration_id').notNull(),
  twinId: uuid('twin_id').notNull(),
  whySimilarity: real('why_similarity').notNull(),
  topicSimilarity: real('topic_similarity').notNull(),
  whyRank: real('why_rank').notNull(),
  topicRank: real('topic_rank').notNull(),
  candidates: integer('candidates').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  /* THE RELATION AND ITS RANDOM-PAIR TEST (gate G3, 2026-12-07), in shadow:
     the reason both saves share, a detail copied from each, how well the
     reason fits this pair beside how many of `random_pairs` random pairs of
     the person's own saves it fits better, and what that decided. */
  relation: text('relation'),
  detailSave: text('detail_save'),
  detailTwin: text('detail_twin'),
  relationFit: real('relation_fit'),
  randomBeaten: integer('random_beaten'),
  randomPairs: integer('random_pairs'),
  relationOutcome: text('relation_outcome'),
  relationCheckedAt: timestamp('relation_checked_at', { withTimezone: true }),
}, (table) => ({
  pk: primaryKey({ columns: [table.profileId, table.inspirationId], name: 'save_twins_pkey' }),
  relationOutcomeShape: check('save_twins_relation_outcome_check', sql`${table.relationOutcome} IS NULL OR ${table.relationOutcome} IN ('specific', 'fits_anything', 'not_held', 'no_reason')`),
  createdIdx: index('save_twins_created_idx').on(table.createdAt),
  inspirationFk: foreignKey({ columns: [table.profileId, table.inspirationId], foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'save_twins_inspiration_fk' }).onDelete('cascade'),
  twinFk: foreignKey({ columns: [table.profileId, table.twinId], foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'save_twins_twin_fk' }).onDelete('cascade'),
  notSelf: check('save_twins_not_self', sql`${table.inspirationId} <> ${table.twinId}`),
}));
