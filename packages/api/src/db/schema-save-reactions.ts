import { sql } from 'drizzle-orm';
import { foreignKey, index, pgTable, primaryKey, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { inspirations } from './schema-inspirations';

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
}, (table) => ({
  unseenIdx: index('save_reactions_unseen_idx').on(table.profileId, table.createdAt.desc()).where(sql`${table.shownAt} IS NULL`),
  pk: primaryKey({ columns: [table.profileId, table.inspirationId], name: 'save_reactions_pkey' }),
  inspirationFk: foreignKey({
    columns: [table.profileId, table.inspirationId],
    foreignColumns: [inspirations.profileId, inspirations.id],
    name: 'save_reactions_inspiration_fk',
  }).onDelete('cascade'),
}));
